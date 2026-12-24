async function readBookingSettingsDoc() {
    try {
        const snap = await window.db.collection("bookingSettings").doc("primary").get();
        return snap.exists ? (snap.data() || {}) : {};
    } catch {
        return {};
    }
}

async function readTeacherAppsScriptSettings() {
    try {
        const user = window.firebase?.auth()?.currentUser;
        if (!user) return {};
        const snap = await window.db.collection("teachers").doc(user.uid).get();
        const data = snap.exists ? (snap.data() || {}) : {};
        return data.appsScript || {};
    } catch {
        return {};
    }
}

const appsScriptUrlCache = {
    value: "",
    expiresAt: 0,
};

const FIRESTORE_QUOTA_COOLDOWN_MS = 5 * 60 * 1000;

function getFirestoreQuotaCooldownUntil() {
    return Number(sessionStorage.getItem("farouq_firestore_quota_cooldown_until") || 0);
}

function rememberFirestoreQuotaFailure(message) {
    if (/HTTP 429|quota exceeded|resource_exhausted|resource-exhausted/i.test(String(message || ""))) {
        sessionStorage.setItem("farouq_firestore_quota_cooldown_until", String(Date.now() + FIRESTORE_QUOTA_COOLDOWN_MS));
    }
}

function normalizeWebAppUrl(url) {
    return (url || "").trim();
}

function toQueryString(payload) {
    return new URLSearchParams(
        Object.entries(payload).map(([key, value]) => [key, String(value)])
    ).toString();
}

async function fetchWithTimeout(url, options = {}, timeoutMs = 30000) {
    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => {
        controller.abort(new DOMException("Apps Script request timed out", "TimeoutError"));
    }, timeoutMs);
    try {
        return await fetch(url, {
            ...options,
            signal: controller.signal,
        });
    } finally {
        window.clearTimeout(timeoutId);
    }
}

async function parseAppsScriptResponse(response) {
    const text = await response.text();
    if (!response.ok) {
        let parsedError = null;
        try {
            parsedError = text ? JSON.parse(text) : null;
        } catch {}
        return {
            success: false,
            message: parsedError?.message || `Apps Script request failed (${response.status}).`,
        };
    }
    try {
        return text ? JSON.parse(text) : {};
    } catch (err) {
        return {
            success: false,
            message: err?.message || "Apps Script returned invalid JSON.",
        };
    }
}

async function getAppsScriptWebAppUrl() {
    if (appsScriptUrlCache.value && Date.now() < appsScriptUrlCache.expiresAt) {
        return appsScriptUrlCache.value;
    }
    const teacherSettings = await readTeacherAppsScriptSettings();
    if (teacherSettings.webAppUrl) {
        appsScriptUrlCache.value = normalizeWebAppUrl(teacherSettings.webAppUrl);
        appsScriptUrlCache.expiresAt = Date.now() + 60000;
        return appsScriptUrlCache.value;
    }
    const bookingData = await readBookingSettingsDoc();
    appsScriptUrlCache.value = normalizeWebAppUrl(bookingData.appsScript?.webAppUrl || "");
    appsScriptUrlCache.expiresAt = Date.now() + 60000;
    return appsScriptUrlCache.value;
}

async function callAppsScript(action, payload = {}, { allowGet = false } = {}) {
    const firestoreDependent = !["test", "getBusy", "getTeacherBusy", "getEmailQuota", "notifyNewStudentSignup"].includes(action);
    if (firestoreDependent && Date.now() < getFirestoreQuotaCooldownUntil()) {
        return { success: false, quotaLimited: true, message: "Firestore quota is temporarily exhausted. Automatic retries are paused for five minutes." };
    }
    const webAppUrl = await getAppsScriptWebAppUrl();
    if (!webAppUrl) {
        return { success: false, message: "Apps Script Web App URL is not configured." };
    }

    try {
        const currentUser = window.firebase?.auth()?.currentUser;
        const authToken = allowGet || !currentUser ? "" : await currentUser.getIdToken();
        const body = { action, ...payload, ...(authToken ? { authToken } : {}) };
        const requestUrl = allowGet ? `${webAppUrl}?${toQueryString(body)}` : webAppUrl;
        const res = await fetchWithTimeout(
            requestUrl,
            allowGet
                ? { method: "GET" }
                : {
                    method: "POST",
                    headers: { "Content-Type": "text/plain;charset=utf-8" },
                    body: JSON.stringify(body),
                },
            allowGet ? 30000 : 60000
        );
        const result = await parseAppsScriptResponse(res);
        rememberFirestoreQuotaFailure(result?.message);
        return result;
    } catch (err) {
        const isTimeout = err?.name === "AbortError" || err?.name === "TimeoutError";
        const rawMsg = err?.message || String(err);
        const isCorsOrNetwork = /failed to fetch|networkerror|load failed/i.test(rawMsg);
        const message = isTimeout
            ? "Apps Script request timed out. Please try again."
            : isCorsOrNetwork
                ? "Apps Script blocked the connection (CORS / Authorization). In Google Apps Script, run authorizeAppsScript() to approve permissions, then Deploy > Manage deployments > Edit > New version with 'Who has access: Anyone'."
                : rawMsg;
        return { success: false, aborted: isTimeout, corsBlocked: isCorsOrNetwork, message };
    }
}

async function saveAppsScriptSettings({ webAppUrl }) {
    const user = window.firebase?.auth()?.currentUser;
    if (!user) return { success: false, message: "Teacher is not logged in." };
    const normalizedUrl = normalizeWebAppUrl(webAppUrl);
    let teacherWriteOk = false;
    let bookingWriteOk = false;
    let lastError = null;

    try {
        await window.db.collection("teachers").doc(user.uid).set({
            appsScript: {
                webAppUrl: normalizedUrl,
                updatedAt: window.firebase.firestore.FieldValue.serverTimestamp(),
            }
        }, { merge: true });
        teacherWriteOk = true;
    } catch (err) {
        lastError = err;
    }

    try {
        await window.db.collection("bookingSettings").doc("primary").set({
            appsScript: {
                webAppUrl: normalizedUrl,
                enabled: !!normalizedUrl,
                updatedAt: Date.now(),
            }
        }, { merge: true });
        bookingWriteOk = true;
    } catch (err) {
        lastError = err;
    }

    if (teacherWriteOk && bookingWriteOk) {
        appsScriptUrlCache.value = normalizedUrl;
        appsScriptUrlCache.expiresAt = Date.now() + 60000;
        return { success: true, message: normalizedUrl ? "Apps Script URL saved." : "Apps Script URL cleared." };
    }

    if (teacherWriteOk || bookingWriteOk) {
        return { success: true, message: "Apps Script URL saved partially. Recheck teacher settings after publishing rules." };
    }

    return { success: false, message: lastError?.message || String(lastError) };
}

async function testAppsScriptConnection() {
    return callAppsScript("test", {}, { allowGet: true });
}

function resolveFallbackTimeZone(preferred = "") {
    if (typeof preferred === "string" && preferred.trim()) return preferred.trim();
    if (typeof window !== "undefined" && typeof window.bookingSettings?.timezone === "string" && window.bookingSettings.timezone.trim()) {
        return window.bookingSettings.timezone.trim();
    }
    try {
        return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
    } catch {
        return "UTC";
    }
}

async function fetchBusyBlocksFromAppsScript({ days = 30, timeZone = "", includeTeacherDetails = false, force = false } = {}) {
    const resolvedTimeZone = resolveFallbackTimeZone(timeZone);
    return callAppsScript(
        includeTeacherDetails ? "getTeacherBusy" : "getBusy",
        { days, timeZone: resolvedTimeZone, fresh: force === true },
        { allowGet: !includeTeacherDetails }
    );
}

async function createBusyBlockViaAppsScript({ slot, durationMinutes = 60, title = "Busy" } = {}) {
    return callAppsScript("createBusyBlock", { slot, durationMinutes, title });
}

async function sendReviewRequestViaAppsScript({ studentId, siteUrl } = {}) {
    return callAppsScript("sendReviewRequest", { studentId, siteUrl });
}

async function notifyNewStudentSignupViaAppsScript({ studentId, name = "", email = "", phone = "" } = {}) {
    return callAppsScript("notifyNewStudentSignup", { studentId, name, email, phone });
}

async function sendStudentBookingInvitationViaAppsScript({ studentId, template = "book-more" } = {}) {
    return callAppsScript("sendStudentBookingInvitation", { studentId, template });
}

async function getPreplyStatisticsViaAppsScript({ days = 730 } = {}) {
    return callAppsScript("getPreplyStatistics", { days });
}

async function getPreplyReviewsViaAppsScript() {
    return callAppsScript("getPreplyReviews");
}

async function getAppsScriptEmailQuota() {
    return callAppsScript("getEmailQuota");
}

async function installLessonReminderTrigger() {
    return callAppsScript("installReminderTrigger");
}

async function sendLessonReminderCheck() {
    return callAppsScript("sendReminderCheck");
}

async function createBookingViaAppsScript(payload) {
    return callAppsScript("createBooking", payload);
}

async function deleteBookingViaAppsScript(payload) {
    return callAppsScript("deleteBooking", payload);
}

async function rescheduleBookingViaAppsScript(payload) {
    return callAppsScript("rescheduleBooking", payload);
}

async function syncPendingBookingsViaAppsScript({ limit = 10 } = {}) {
    try {
        const bookingData = await readBookingSettingsDoc();
        const snap = await window.db
            .collection("bookings")
            .where("calendarSynced", "==", false)
            .limit(limit)
            .get();
        const pendingDocs = snap.docs.sort((a, b) => {
            const aTs = a.data()?.createdAt || 0;
            const bTs = b.data()?.createdAt || 0;
            return aTs - bTs;
        });
        let syncedCount = 0;
        let failedCount = 0;
        const failedDetails = [];
        for (const doc of pendingDocs) {
            const booking = doc.data();
            if (!booking || !booking.slot) continue;
            if (booking.status === "canceled") {
                if (!booking.calendarDeletePending) continue;
                const deleteResult = await deleteBookingViaAppsScript({
                    bookingId: doc.id,
                    eventId: booking.googleCalendarEventId || "",
                    slot: booking.slot,
                    canceledBy: booking.canceledBy || "Teacher",
                });
                if (deleteResult?.success) {
                    await window.db.collection("bookings").doc(doc.id).set({
                        calendarDeletePending: false,
                        calendarSyncState: "synced",
                        calendarLastSyncedAt: Date.now(),
                        calendarLastCheckedAt: Date.now(),
                        calendarSyncLastError: "",
                        updatedAt: Date.now(),
                        history: window.firebase.firestore.FieldValue.arrayUnion({
                            at: Date.now(),
                            action: "calendar-deletion-synced",
                            by: "system",
                        }),
                    }, { merge: true });
                    syncedCount += 1;
                } else {
                    failedCount += 1;
                    failedDetails.push(`${booking.name || booking.email || "Canceled booking"}: ${deleteResult?.message || "Calendar deletion failed"}`);
                }
                continue;
            }
            const result = await createBookingViaAppsScript({
                bookingId: doc.id,
                slot: booking.slot,
                durationMinutes: booking.slotMinutes || window.bookingSettings?.slotMinutes || 50,
                timeZone: resolveFallbackTimeZone(booking.timezone || ""),
                name: booking.name || "",
                email: booking.email || "",
                phone: booking.phone || "",
                notes: booking.notes || "",
                teacherEmail: bookingData.contactEmail || "",
            });
            if (result?.success) {
                await window.db.collection("bookings").doc(doc.id).set({
                    calendarSynced: true,
                    calendarSyncState: "synced",
                    calendarLastSyncedAt: Date.now(),
                    calendarLastCheckedAt: Date.now(),
                    calendarSyncLastError: "",
                    googleCalendarEventId: result.eventId || null,
                    meetingUrl: result.meetingUrl || "",
                    history: window.firebase.firestore.FieldValue.arrayUnion({
                        at: Date.now(),
                        action: "apps_script_synced",
                        by: "system"
                    })
                }, { merge: true });
                await window.db.collection("publicBookings").doc(doc.id).set({
                    calendarSynced: true,
                    updatedAt: Date.now(),
                }, { merge: true });
                syncedCount += 1;
            } else {
                await window.db.collection("bookings").doc(doc.id).set({
                    calendarSyncState: "failed",
                    calendarSyncAttempts: Number(booking.calendarSyncAttempts || 0) + 1,
                    calendarLastCheckedAt: Date.now(),
                    calendarSyncLastError: result?.message || "Unknown Apps Script error",
                    calendarNextRetryAt: Date.now() + 5 * 60 * 1000,
                }, { merge: true });
                failedCount += 1;
                const slotLabel = booking.slot
                    ? new Date(Number(booking.slot)).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })
                    : doc.id;
                failedDetails.push(`${booking.name || booking.email || "Booking"} (${slotLabel}): ${result?.message || "Unknown Apps Script error"}`);
            }
        }
        const details = failedDetails.length ? ` Details: ${failedDetails.slice(0, 3).join(" | ")}` : "";
        return {
            success: failedCount === 0,
            syncedCount,
            failedCount,
            failedDetails,
            message: failedCount ? `Synced ${syncedCount} bookings. ${failedCount} failed.${details}` : `Synced ${syncedCount} bookings.`,
        };
    } catch (err) {
        return { success: false, message: err?.message || String(err), syncedCount: 0, failedCount: 0 };
    }
}

async function installAutomaticCalendarSync() {
    return callAppsScript("installCalendarSync");
}

async function runAutomaticCalendarSyncNow() {
    return callAppsScript("runCalendarSync");
}

async function runLessonConsumptionNow() {
    return callAppsScript("runLessonConsumption");
}

async function retryFailedNotifications() {
    return callAppsScript("retryFailedNotifications");
}

window.saveAppsScriptSettings = saveAppsScriptSettings;
window.testAppsScriptConnection = testAppsScriptConnection;
window.fetchBusyBlocksFromAppsScript = fetchBusyBlocksFromAppsScript;
window.createBusyBlockViaAppsScript = createBusyBlockViaAppsScript;
window.sendReviewRequestViaAppsScript = sendReviewRequestViaAppsScript;
window.notifyNewStudentSignupViaAppsScript = notifyNewStudentSignupViaAppsScript;
window.sendStudentBookingInvitationViaAppsScript = sendStudentBookingInvitationViaAppsScript;
window.getPreplyStatisticsViaAppsScript = getPreplyStatisticsViaAppsScript;
window.getPreplyReviewsViaAppsScript = getPreplyReviewsViaAppsScript;
window.getAppsScriptEmailQuota = getAppsScriptEmailQuota;
window.installLessonReminderTrigger = installLessonReminderTrigger;
window.sendLessonReminderCheck = sendLessonReminderCheck;
window.createBookingViaAppsScript = createBookingViaAppsScript;
window.deleteBookingViaAppsScript = deleteBookingViaAppsScript;
window.rescheduleBookingViaAppsScript = rescheduleBookingViaAppsScript;
window.syncPendingBookingsViaAppsScript = syncPendingBookingsViaAppsScript;
window.installAutomaticCalendarSync = installAutomaticCalendarSync;
window.runAutomaticCalendarSyncNow = runAutomaticCalendarSyncNow;
window.runLessonConsumptionNow = runLessonConsumptionNow;
window.retryFailedNotifications = retryFailedNotifications;
