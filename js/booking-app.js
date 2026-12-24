import { showAppToast, showAppConfirm, showAppPrompt } from "./ui-dialogs.js?v=20261224-ux-phase2";
import {
    isValidTimezone,
    getLocalTimezone,
    formatTimezoneGmt,
    getSupportedTimezones,
    populateTimezoneSelect,
    formatCurrentClockInTimezone,
} from "./modules/timezones.js?v=20261224-modular";
import {
    escapeHtml,
    toMoneyValue,
    formatMoney,
    normalizePayPalLink,
    normalizeMeetingUrl,
    resizeImageToDataUrl,
    buildProfileVideoHtml,
    getReviewTimestamp,
    getStudentRegisteredAtMs,
    formatStudentRegistrationDate,
} from "./modules/formatters.js?v=20261224-modular";
import {
    setStatus,
    setAppLoading,
    withAppLoading,
    setButtonLoading,
    withButtonLoading,
    normalizeAppsScriptStudentError,
    isAlreadyDeletedCalendarEvent,
} from "./modules/uiFeedback.js?v=20261224-modular";
import {
    sortReviews,
    buildPublicReviewCardHtml,
    buildAdminReviewCardHtml,
} from "./modules/reviewsRenderer.js?v=20261224-modular";
import { buildTeacherStudentCardHtml } from "./modules/studentCardRenderer.js?v=20261224-modular";
import { cacheDomElements } from "./modules/domRegistry.js?v=20261225-split";
import { createStudentActionsModule } from "./modules/student/studentActions.js?v=20261225-split";
import { createStudentBookingsUiModule } from "./modules/student/studentBookingsUi.js?v=20261225-split";
import { initVisitorAnalytics } from "./modules/visitorAnalytics.js?v=20261225-analytics";
import {
    createInitialBookingSettings,
    ensureBookingSettingsShape,
    getDefaultBookingSettings,
    saveBookingSettingsToCloud,
} from "./logic/bookingSettingsStore.js?v=20261224-phase4-tz";
import {
    createInitialContactSettings,
    saveContactSettingsToCloud,
    buildWhatsAppUrl,
} from "./logic/contactSettingsStore.js";
import {
    submitGuestBooking,
} from "./logic/guestBookingFlow.js?v=20261224-phase4-tz";
import {
    getAvailableLessonCredits,
    getBookingSlotClaimIds,
    getLegacyLessonCredits,
    getLessonConsumeAfter,
    isConsumptionEligible,
    isFreeTrialEligible,
    isLessonHistorical,
    makeBookingOperationId,
} from "./logic/bookingBalance.js?v=20260808-phase1-balance-v1";
import { dedupeCalendarBusyBlocks } from "./logic/calendarSyncState.js?v=20260808-phase2-sync-v1";
import { createNotificationJob } from "./logic/notificationJobs.js?v=20260808-phase3-notifications-v1";
import { resolvePriceSnapshot, pricingDifference, historicalPriceLabel, validPrice } from "./logic/lessonPricing.js?v=20260808-phase45-pricing-v1";
import { packageCreditValue, refundedLessonCount } from "./logic/financeAccounting.js?v=20260809-finance-integrity-v1";
import {
    renderTeacherBookings,
    cancelBooking,
    rescheduleBooking,
    resizeBookingDuration,
    clearAllBookings,
} from "./logic/teacherBookingAdmin.js?v=20260811-snapshot-reuse-v4";
import {
    bootstrapTeacherAccess,
    resolveUserRole,
} from "./logic/authFlows.js";
import {
    MIN_BOOKING_LEAD_MINUTES,
    getSchedulableSlots,
    getAvailableSlots,
    getBookedSlotsMap,
    findBookingConflict,
    addDaysToDateKey,
    getZonedParts,
    zonedDateTimeToUtcMs,
} from "./logic/bookingAvailability.js";
import {
    getLessonAccessState,
} from "./logic/lessonAccess.js";
import {
    createInitialProfileSettings,
    createInitialReviews,
    loadLocalProfileSettings,
    saveLocalProfileSettings,
    loadCloudProfileSettings,
    saveCloudProfileSettings,
    loadLocalReviews,
    saveLocalReviews,
    loadCloudReviews,
    addReviewToCloud,
    deleteReviewFromCloud,
} from "./logic/profileAndReviewsStore.js?v=20260726-review-order-v1";

const DAY_KEYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const GOOGLE_BUSY_REFRESH_MS = 15 * 60 * 1000;
const STUDENT_CHANGE_CUTOFF_MS = 12 * 60 * 60 * 1000;
const BUSY_BLOCKS_CACHE_MS = 60000;
const LESSON_FEEDBACK_BASELINE = {
    studentCount: 12,
    averages: {
        reassurance: 4.9,
        clarity: 4.9,
        progress: 4.8,
        preparation: 5.0,
    },
};

const state = {
    bookingSettings: ensureBookingSettingsShape(createInitialBookingSettings()),
    contactSettings: createInitialContactSettings(),
    profileSettings: loadLocalProfileSettings("teacher_profile_v1", createInitialProfileSettings()),
    reviews: loadLocalReviews("teacher_reviews_v1", createInitialReviews()),
    reviewsSortMode: "newest",
    reviewsExpanded: false,
    selectedPackage: null,
    reservedPaidLessons: 0,
    runtimeBusyBlocks: [],
    selectedSlotMs: null,
    selectedDateKey: "",
    visibleDateKey: "",
    bookingWeekOffset: 0,
    currentUser: null,
    currentRole: "",
    studentProfile: null,
    studentEntitlement: null,
    defaultLessonPrice: 0,
    studentAuthMode: "login",
    teacherUser: null,
    teacherRole: "",
    bookingCache: new Map(),
    teacherCalendarWeekOffset: 0,
    teacherCalendarView: "week",
    teacherCalendarDrag: null,
    teacherCalendarResize: null,
    teacherCalendarTouch: null,
    studentBookingsUnsubscribe: null,
    studentBookingsFingerprint: "",
    teacherRevenueTotal: 210,
    teacherCalendarStatistics: {},
    studentCache: new Map(),
    googleCalendarMessage: "",
    busyRefreshTimer: null,
    teacherBusyRefreshTimer: null,
    teacherBookingsUnsubscribe: null,
    teacherBookingsFingerprint: "",
    teacherBookingsRefreshTimer: null,
    teacherStudentsLastRefreshAt: 0,
    studentBookingsRefreshTimer: null,
    balanceReconcileTimer: null,
    studentProfileUnsubscribe: null,
    studentEntitlementUnsubscribe: null,
    lessonFeedbackRatings: {
        preparation: 0,
        clarity: 0,
        reassurance: 0,
        progress: 0,
    },
    lessonFeedbackDismissedBookingId: "",
    pendingLessonFeedbackBooking: null,
    lessonFeedbackSummaryUnsubscribe: null,
    teacherLessonFeedbackUnsubscribe: null,
    teacherLessonFeedbackRefreshTimer: null,
    preplyStatisticsSyncTimer: null,
    busyRefreshInFlight: null,
    googleCalendarModuleLoading: null,
    pageHiddenAt: null,
    publicSettingsLoaded: false,
    bookingCalendarLoaded: false,
    publicSettingsInFlight: null,
    bookingCalendarInFlight: null,
    busyBlocksFetchedAt: 0,
    busyBlocksRangeDays: 0,
    busySyncReady: false,
    busySyncMessage: "",
    rescheduleModal: {
        role: "",
        bookingId: "",
        booking: null,
        weekOffset: 0,
        selectedSlot: 0,
        allowCustom: false,
    },
};

const els = {};

function qs(id) {
    return document.getElementById(id);
}

function cacheDom() {
    cacheDomElements(els);
}

function isLocalDevHost() {
    const host = window.location.hostname || "";
    return host === "localhost" || host === "127.0.0.1" || host === "";
}

function loadScriptOnce(src) {
    const existing = document.querySelector(`script[src="${src}"]`);
    if (existing?.dataset.loaded === "true") return Promise.resolve();
    if (existing) {
        return new Promise((resolve, reject) => {
            existing.addEventListener("load", () => resolve(), { once: true });
            existing.addEventListener("error", () => reject(new Error(`Could not load ${src}`)), { once: true });
        });
    }
    return new Promise((resolve, reject) => {
        const script = document.createElement("script");
        script.src = src;
        script.defer = true;
        script.addEventListener("load", () => {
            script.dataset.loaded = "true";
            resolve();
        }, { once: true });
        script.addEventListener("error", () => reject(new Error(`Could not load ${src}`)), { once: true });
        document.head.appendChild(script);
    });
}

async function ensureGoogleCalendarModuleLoaded() {
    if (window.connectToGoogleCalendar && window.importGoogleCalendarEventsToBusyBlocks) return;
    if (!state.googleCalendarModuleLoading) {
        state.googleCalendarModuleLoading = loadScriptOnce("./js/google-calendar.js?v=20260729-busy-reconcile-v5").finally(() => {
            state.googleCalendarModuleLoading = null;
        });
    }
    await state.googleCalendarModuleLoading;
}

function getTeacherTimezoneMode() {
    return state.bookingSettings?.timezoneMode === "manual" ? "manual" : "auto";
}

function getTeacherTimezone() {
    const saved = typeof state.bookingSettings?.timezone === "string"
        ? state.bookingSettings.timezone.trim()
        : "";
    if (isValidTimezone(saved)) return saved;
    return getLocalTimezone();
}

function getDisplayTimezone() {
    return state.studentTimezone || getLocalTimezone();
}

function syncTeacherTimezoneUi({ mode = getTeacherTimezoneMode(), timezone } = {}) {
    const resolvedMode = mode === "manual" ? "manual" : "auto";
    const isAuto = resolvedMode === "auto";
    const detectedTz = getLocalTimezone();
    const resolvedTz = isAuto
        ? detectedTz
        : (isValidTimezone(timezone) ? timezone.trim() : getTeacherTimezone());

    [els.teacherTimezone, els.teacherTimezoneSettingsSelect].forEach((selectEl) => {
        if (!selectEl) return;
        const hasOption = Array.from(selectEl.options || []).some((opt) => opt.value === resolvedTz);
        if (!hasOption) populateTimezoneSelect(selectEl, resolvedTz);
        selectEl.value = resolvedTz;
        selectEl.disabled = isAuto;
    });

    if (els.teacherTimezoneAutoInline) els.teacherTimezoneAutoInline.checked = isAuto;
    if (els.teacherTzModeAutoBtn) {
        els.teacherTzModeAutoBtn.classList.toggle("is-active", isAuto);
        els.teacherTzModeAutoBtn.setAttribute("aria-pressed", String(isAuto));
    }
    if (els.teacherTzModeManualBtn) {
        els.teacherTzModeManualBtn.classList.toggle("is-active", !isAuto);
        els.teacherTzModeManualBtn.setAttribute("aria-pressed", String(!isAuto));
    }
    if (els.teacherTimezoneSummary) {
        const displayName = resolvedTz.replace(/_/g, " ");
        const gmt = formatTimezoneGmt(resolvedTz);
        const clock = formatCurrentClockInTimezone(resolvedTz);
        const badgeClass = isAuto ? "teacher-tz-summary__badge" : "teacher-tz-summary__badge teacher-tz-summary__badge--manual";
        const badgeLabel = isAuto ? "Automatic" : "Manual";
        const detail = isAuto
            ? "Synced automatically with this device."
            : `Pinned manually (this device: ${detectedTz.replace(/_/g, " ")}).`;
        els.teacherTimezoneSummary.innerHTML = `
            <span class="${badgeClass}">${badgeLabel}</span>
            <strong>${escapeHtml(displayName)}</strong>
            <span>(${escapeHtml(gmt)})${clock ? ` · ${escapeHtml(clock)}` : ""}</span>
            <span class="small-note" style="margin: 0;">${escapeHtml(detail)}</span>
        `;
    }
}

function initializeTeacherTimezoneSelectors() {
    const initialTz = getTeacherTimezone();
    populateTimezoneSelect(els.teacherTimezone, initialTz);
    populateTimezoneSelect(els.teacherTimezoneSettingsSelect, initialTz);
    syncTeacherTimezoneUi();
}

async function syncAutoTeacherTimezoneIfNeeded({ persist = true } = {}) {
    if (state.teacherRole !== "teacher") return false;
    if (getTeacherTimezoneMode() !== "auto") return false;
    const detectedTz = getLocalTimezone();
    if (!isValidTimezone(detectedTz)) return false;
    const currentTz = typeof state.bookingSettings?.timezone === "string"
        ? state.bookingSettings.timezone.trim()
        : "";
    if (currentTz === detectedTz && state.bookingSettings?.timezoneMode === "auto") {
        return false;
    }
    state.bookingSettings.timezone = detectedTz;
    state.bookingSettings.timezoneMode = "auto";
    if (persist) {
        await saveTeacherSettings();
    }
    return true;
}

function initializeStudentTimezoneSelector() {
    if (!els.studentTimezoneSelect) return;
    
    const localTz = getLocalTimezone();
    let allTimezones = [];
    
    try {
        if (typeof Intl !== "undefined" && typeof Intl.supportedValuesOf === "function") {
            allTimezones = Intl.supportedValuesOf("timeZone");
        }
    } catch (e) {
        console.warn("Intl.supportedValuesOf is not supported, using fallback.", e);
    }
    
    if (!allTimezones || allTimezones.length === 0) {
        // High-quality, robust fallback list of major world timezones across all regions
        allTimezones = [
            "Africa/Algiers", "Africa/Cairo", "Africa/Casablanca", "Africa/Harare", "Africa/Johannesburg", "Africa/Nairobi",
            "America/Anchorage", "America/Argentina/Buenos_Aires", "America/Bogota", "America/Caracas", "America/Chicago", 
            "America/Denver", "America/Halifax", "America/Los_Angeles", "America/Mexico_City", "America/New_York", 
            "America/Phoenix", "America/Santiago", "America/Sao_Paulo", "America/St_Johns", "America/Toronto", "America/Vancouver",
            "Asia/Almaty", "Asia/Amman", "Asia/Baghdad", "Asia/Baku", "Asia/Bangkok", "Asia/Beirut", "Asia/Cairo", 
            "Asia/Colombo", "Asia/Damascus", "Asia/Dhaka", "Asia/Dubai", "Asia/Gaza", "Asia/Hong_Kong", "Asia/Jakarta", 
            "Asia/Jerusalem", "Asia/Kabul", "Asia/Karachi", "Asia/Kolkata", "Asia/Kuwait", "Asia/Manila", "Asia/Nicosia", 
            "Asia/Qatar", "Asia/Riyadh", "Asia/Seoul", "Asia/Shanghai", "Asia/Singapore", "Asia/Taipei", "Asia/Tashkent", 
            "Asia/Tbilisi", "Asia/Tehran", "Asia/Tokyo", "Asia/Yerevan",
            "Atlantic/Azores", "Atlantic/Canary",
            "Australia/Adelaide", "Australia/Brisbane", "Australia/Darwin", "Australia/Melbourne", "Australia/Perth", "Australia/Sydney",
            "Europe/Amsterdam", "Europe/Athens", "Europe/Belgrade", "Europe/Berlin", "Europe/Brussels", "Europe/Bucharest", 
            "Europe/Budapest", "Europe/Copenhagen", "Europe/Dublin", "Europe/Helsinki", "Europe/Istanbul", "Europe/Kiev", 
            "Europe/Lisbon", "Europe/London", "Europe/Madrid", "Europe/Moscow", "Europe/Oslo", "Europe/Paris", "Europe/Prague", 
            "Europe/Rome", "Europe/Stockholm", "Europe/Vienna", "Europe/Warsaw", "Europe/Zurich",
            "Pacific/Auckland", "Pacific/Chatham", "Pacific/Fiji", "Pacific/Honolulu", "Pacific/Kiritimati", "Pacific/Pago_Pago"
        ];
    }
    
    // De-duplicate just in case, and ensure the local timezone is present
    const uniqueTzSet = new Set(allTimezones);
    if (localTz) {
        uniqueTzSet.add(localTz);
    }
    
    const sortedTimezones = Array.from(uniqueTzSet).sort((a, b) => a.localeCompare(b));
    
    els.studentTimezoneSelect.innerHTML = "";
    
    sortedTimezones.forEach((tz) => {
        const option = document.createElement("option");
        option.value = tz;
        
        // Human-friendly representation of the timezone name
        const displayTzName = tz.replace(/_/g, " ");
        option.textContent = `${displayTzName} (${formatTimezoneGmt(tz)})`;
        if (tz === (state.studentTimezone || localTz)) {
            option.selected = true;
        }
        els.studentTimezoneSelect.appendChild(option);
    });
    
    const activeTz = state.studentTimezone || localTz;
    if (els.selectedTimezoneName) {
        els.selectedTimezoneName.textContent = activeTz.replace(/_/g, " ");
    }
    if (els.selectedTimezoneOffset) {
        els.selectedTimezoneOffset.textContent = formatTimezoneGmt(activeTz);
    }
    
    // Update auto-detection visual state badge
    const badgeEl = document.getElementById("timezoneAutoBadge");
    const labelEl = document.getElementById("timezoneAutoLabel");
    const isLocal = activeTz === localTz;
    
    if (badgeEl) {
        badgeEl.style.backgroundColor = isLocal ? "#10b981" : "#f59e0b"; // green for auto-detected, amber for custom override
    }
    if (labelEl) {
        labelEl.textContent = isLocal ? "Device Timezone" : "Custom Timezone";
        labelEl.style.color = isLocal ? "#059669" : "#d97706";
    }
}

function formatSlotTime(ts) {
    const timezone = getDisplayTimezone();
    return new Date(ts).toLocaleString([], {
        dateStyle: "medium",
        timeStyle: "short",
        timeZone: timezone,
    });
}

function getDateKey(date, timeZone = getDisplayTimezone()) {
    const parts = getZonedParts(date, timeZone);
    const year = parts.year;
    const month = String(parts.month).padStart(2, "0");
    const day = String(parts.day).padStart(2, "0");
    return `${year}-${month}-${day}`;
}

function getTimeKey(date, timeZone = getDisplayTimezone()) {
    const parts = getZonedParts(date, timeZone);
    return `${String(parts.hour).padStart(2, "0")}:${String(parts.minute).padStart(2, "0")}`;
}

function getScheduleStartDateKey(offset = 0, timeZone = getDisplayTimezone()) {
    const nowParts = getZonedParts(new Date(), timeZone);
    const todayKey = `${nowParts.year}-${String(nowParts.month).padStart(2, "0")}-${String(nowParts.day).padStart(2, "0")}`;
    return addDaysToDateKey(todayKey, offset * 7);
}

function formatDateKey(dateKey, options = {}) {
    const [year, month, day] = String(dateKey || "").split("-").map(Number);
    if (!year || !month || !day) return dateKey || "";
    return new Date(Date.UTC(year, month - 1, day, 12, 0, 0)).toLocaleDateString([], {
        ...options,
        timeZone: getDisplayTimezone(),
    });
}

function formatWeekRangeLabel(offset, startKey, endKey) {
    const label = offset === 0 ? "This week" : offset === 1 ? "Next week" : `In ${offset} weeks`;
    return `${label} · ${formatDateKey(startKey, { month: "short", day: "numeric" })} - ${formatDateKey(endKey, { month: "short", day: "numeric" })}`;
}

function getCustomTeacherSlotMs(item) {
    const date = item.querySelector(".booking-resched-date")?.value || "";
    const time = item.querySelector(".booking-resched-time")?.value || "";
    if (!date || !time) return 0;
    const [year, month, day] = date.split("-").map(Number);
    const [hour, minute] = time.split(":").map(Number);
    if (!year || !month || !day || !Number.isFinite(hour) || !Number.isFinite(minute)) return 0;
    return zonedDateTimeToUtcMs(getTeacherTimezone(), year, month, day, hour, minute);
}

function getModalCustomSlotMs() {
    const date = els.rescheduleCustomDate?.value || "";
    const time = els.rescheduleCustomTime?.value || "";
    if (!date || !time) return 0;
    const [year, month, day] = date.split("-").map(Number);
    const [hour, minute] = time.split(":").map(Number);
    if (!year || !month || !day || !Number.isFinite(hour) || !Number.isFinite(minute)) return 0;
    return zonedDateTimeToUtcMs(getTeacherTimezone(), year, month, day, hour, minute);
}

function normalizePhoneNumber() {
    const prefix = (els.studentPhoneCountry?.value || "").trim();
    const raw = (els.studentPhone?.value || "").replace(/[^0-9]/g, "");
    if (!raw) return "";
    const local = raw.replace(/^0+/, "");
    return `${prefix}${local}`;
}

function isStudentSignedIn() {
    return Boolean(state.currentUser && state.currentRole === "student");
}

function getStudentName() {
    return (state.studentProfile?.name || state.currentUser?.displayName || "Student").trim();
}

function getStudentPhone() {
    return (state.studentProfile?.phone || "").trim();
}

function getConfiguredLessonPrice() {
    const rateMatch = String(state.profileSettings?.rateText || "").replace(/,/g, "").match(/\d+(?:\.\d+)?/);
    return validPrice(rateMatch?.[0]) || validPrice(state.defaultLessonPrice) || validPrice(state.bookingSettings?.sitePrice) || 0;
}

function getStudentTotalLessonCredits(profile = state.studentEntitlement || state.studentProfile || {}) {
    return Math.max(0, Number(profile.lessonCredits || 0));
}

function isUnchargedPaidBooking(booking) {
    const status = String(booking?.status || "booked").toLowerCase();
    return booking?.isFreeTrial !== true && !booking?.balanceChargedAt && booking?.balanceCharged !== true && status !== "canceled" && status !== "completed";
}

async function countReservedPaidLessons(studentUid) {
    if (!studentUid) return 0;
    if (studentUid === state.currentUser?.uid && state.studentEntitlement) {
        return Math.max(0, Number(state.studentEntitlement.reservedLessonCredits || 0));
    }
    const snap = await window.db.collection("studentEntitlements").doc(studentUid).get();
    return snap.exists ? Math.max(0, Number(snap.data()?.reservedLessonCredits || 0)) : 0;
}

async function getStudentBillingForBooking(studentUid) {
    const userRef = window.db.collection("users").doc(studentUid);
    const entitlementRef = window.db.collection("studentEntitlements").doc(studentUid);
    const [userSnap, entitlementSnap] = await Promise.all([userRef.get(), entitlementRef.get()]);
    if (!userSnap.exists) throw new Error("Student account was not found.");
    if (!entitlementSnap.exists) {
        const legacy = userSnap.data() || {};
        const lessonCredits = Math.max(0, Number(legacy.lessonCredits || 0));
        const reservedLessonCredits = Math.max(0, Number(legacy.reservedLessonCredits || 0));
        await entitlementRef.set({
            studentUid,
            lessonCredits,
            reservedLessonCredits,
            allowOverdraft: legacy.allowOverdraft === true,
            pricingVersion: String(legacy.pricingVersion || "unconfigured"),
            entitlementUpdatedAt: Date.now(),
        });
        state.studentEntitlement = {
            studentUid, lessonCredits, reservedLessonCredits,
            allowOverdraft: legacy.allowOverdraft === true,
            pricingVersion: String(legacy.pricingVersion || "unconfigured"),
        };
    }
    return {
        legacyReserved: entitlementSnap.exists
            ? Math.max(0, Number(entitlementSnap.data()?.reservedLessonCredits || 0))
            : Math.max(0, Number(userSnap.data()?.reservedLessonCredits || 0)),
    };
}

async function commitBookingWithBilling({ bookingRef, bookingData, publicBookingData, billing }) {
    const userRef = window.db.collection("users").doc(bookingData.studentUid);
    const entitlementRef = window.db.collection("studentEntitlements").doc(bookingData.studentUid);
    const publicRef = window.db.collection("publicBookings").doc(bookingRef.id);
    const trialRef = window.db.collection("trialClaims").doc(bookingData.studentUid);
    await window.db.runTransaction(async (transaction) => {
        const claimRefs = getBookingSlotClaimIds(bookingData.slot, bookingData.durationMinutes)
            .map((id) => window.db.collection("bookingSlotClaims").doc(id));
        const [existingBooking, userSnap, entitlementSnap, claimSnaps] = await Promise.all([
            transaction.get(bookingRef),
            transaction.get(userRef),
            transaction.get(entitlementRef),
            Promise.all(claimRefs.map((ref) => transaction.get(ref))),
        ]);
        if (existingBooking.exists) return;
        if (!userSnap.exists) throw new Error("Student account was not found.");
        if (claimSnaps.some((snap) => snap.exists && snap.data()?.bookingId !== bookingRef.id)) {
            throw new Error("That time was just taken. Please choose another lesson time.");
        }
        const profile = entitlementSnap.exists ? (entitlementSnap.data() || {}) : (userSnap.data() || {});
        if (bookingData.isFreeTrial !== true && profile.allowOverdraft !== true) {
            const available = Math.max(0, Number(profile.lessonCredits || 0) - Number(profile.reservedLessonCredits || billing?.legacyReserved || 0));
            if (available < 1) throw new Error("You have no unreserved lesson credit left.");
        }
        transaction.set(bookingRef, bookingData);
        transaction.set(publicRef, publicBookingData);
        const bookingJobs = [
            createNotificationJob({ bookingId: bookingRef.id, notificationType: "booking-created", recipientType: "teacher", recipientEmail: state.contactSettings?.email || "", version: 0, createdAt: bookingData.createdAt, createdBy: "student", deferInvalid: true }),
            createNotificationJob({ bookingId: bookingRef.id, notificationType: "booking-created", recipientType: "student", recipientEmail: bookingData.email, version: 0, createdAt: bookingData.createdAt, createdBy: "student" }),
        ];
        bookingJobs.forEach((job) => transaction.set(window.db.collection("notificationJobs").doc(job.id), job));
        transaction.set(bookingRef, {
            teacherNotificationStatus: bookingJobs[0].state,
            teacherNotificationLastError: bookingJobs[0].lastError,
            studentNotificationStatus: bookingJobs[1].state,
            studentNotificationLastError: bookingJobs[1].lastError,
        }, { merge: true });
        claimRefs.forEach((ref) => transaction.set(ref, {
            bookingId: bookingRef.id, studentUid: bookingData.studentUid,
            slot: bookingData.slot, durationMinutes: bookingData.durationMinutes,
            status: "active", updatedAt: Date.now(),
        }));
        if (bookingData.isFreeTrial === true) {
            transaction.set(trialRef, {
                studentUid: bookingData.studentUid,
                bookingId: bookingRef.id,
                createdAt: Date.now(),
            });
            transaction.set(userRef, {
                trialUsed: true,
                trialUsedAt: bookingData.createdAt,
                updatedAt: window.firebase.firestore.FieldValue.serverTimestamp(),
            }, { merge: true });
        } else {
            const currentReserved = Number.isFinite(Number(profile.reservedLessonCredits))
                ? Math.max(0, Number(profile.reservedLessonCredits))
                : Math.max(0, Number(billing?.legacyReserved || 0));
            transaction.set(entitlementRef, {
                studentUid: bookingData.studentUid,
                lessonCredits: Math.max(0, Number(profile.lessonCredits || 0)),
                reservedLessonCredits: currentReserved + 1,
                entitlementUpdatedAt: Date.now(),
            }, { merge: true });
        }
    });
}

function updateStudentBalanceUi(...args) { return studentBookingsUiMod?.updateStudentBalanceUi(...args); }

function updateCourseAccessRequestUi() {
    const signedIn = isStudentSignedIn();
    const studentProfile = state.studentProfile || {};
    const availableLessons = Math.max(0, Number(state.studentEntitlement?.lessonCredits || 0) - Number(state.studentEntitlement?.reservedLessonCredits || 0));
    const requested = (studentProfile.courseAccessRequested === true || studentProfile.paymentStatus === "pending")
        && Number(studentProfile.requestedAmount || 0) > 0
        && Number(studentProfile.requestedLessons || 0) > 0;
    const requestedPkg = studentProfile.requestedPackage || "Lesson Package";

    const requestBtn = document.getElementById("requestCourseAccessBtn");
    const msgEl = document.getElementById("courseAccessRequestMsg");

    if (requestBtn) {
        requestBtn.disabled = !signedIn;
        requestBtn.textContent = requested
            ? "Request Pending Approval (choose another package to replace)"
            : "Notify Teacher (Request Credit Addition)";
    }

    if (msgEl) {
        if (!signedIn) {
            msgEl.textContent = "Sign in first to choose a package and request account credit.";
            msgEl.className = "status-line";
        } else if (studentProfile.paymentStatus === "canceled") {
            msgEl.textContent = "The teacher canceled or rejected this payment request. Choose another package and send a new request.";
            msgEl.className = "status-line status-line--error";
        } else if (availableLessons > 0) {
            msgEl.textContent = `${availableLessons} lesson${availableLessons === 1 ? "" : "s"} available to book.`;
            msgEl.className = "status-line status-line--success";
        } else if (requested) {
            msgEl.textContent = `⏳ Payment notification sent for ${requestedPkg}. Waiting for teacher verification.`;
            msgEl.className = "status-line status-line--warning";
        } else {
            msgEl.textContent = "Select a package above and click notify once you send payment.";
            msgEl.className = "status-line";
        }
    }
}

async function requestFullCourseAccess() {
    if (!isStudentSignedIn()) {
        els.studentAuthModal?.classList.add("modal--open");
        const msgEl = document.getElementById("courseAccessRequestMsg");
        if (msgEl) setStatus(msgEl, "Please sign in or create an account first to request a package.", "error");
        return;
    }
    const pkg = state.selectedPackage;
    if (!pkg) throw new Error("Choose a lesson package first.");
    const msgEl = document.getElementById("courseAccessRequestMsg");

    await window.db.collection("users").doc(state.currentUser.uid).set({
        email: state.currentUser.email || "",
        name: getStudentName(),
        role: "student",
        courseAccessRequested: true,
        courseAccessRequestedAt: Date.now(),
        requestedPackage: pkg.label,
        requestedAmount: pkg.price,
        requestedLessons: pkg.lessons,
        paymentStatus: "pending",
        paymentNote: `Student notified payment for ${pkg.label}.`,
        updatedAt: window.firebase.firestore.FieldValue.serverTimestamp(),
    }, { merge: true });

    if (msgEl) {
        setStatus(msgEl, `✅ Notification sent to teacher for ${pkg.label}! Once verified, your account balance will be credited.`, "success");
    }
}

async function sendPasswordResetLink({ emailInput, statusElement, button }) {
    if (!window.auth || typeof window.auth.sendPasswordResetEmail !== "function") {
        setStatus(statusElement, "Firebase password reset is not available.", "error");
        return;
    }
    const email = (emailInput?.value || "").trim().toLowerCase();
    if (!email) {
        setStatus(statusElement, "Please enter your email address first.", "error");
        emailInput?.focus();
        return;
    }
    await withButtonLoading(button, "Sending...", async () => {
        setStatus(statusElement, "Sending password reset email...");
        await window.auth.sendPasswordResetEmail(email);
        setStatus(statusElement, "Password reset email sent. Check your inbox and spam/junk folder.", "success");
    });
}

function updateBookingSubmitState() {
    if (!els.bookingSubmit) return;
    els.bookingSubmit.disabled = !state.selectedSlotMs || !isStudentSignedIn();
}

function setStudentAuthMode(mode) {
    state.studentAuthMode = mode === "signup" ? "signup" : "login";
    if (els.studentAuthForm) {
        els.studentAuthForm.classList.toggle("is-signup-mode", state.studentAuthMode === "signup");
        els.studentAuthForm.classList.toggle("is-login-mode", state.studentAuthMode !== "signup");
    }
    if (els.studentNameField) {
        els.studentNameField.hidden = state.studentAuthMode !== "signup";
    }
    if (els.studentPhoneField) {
        els.studentPhoneField.hidden = state.studentAuthMode !== "signup";
    }
    if (els.studentAuthSubmit) {
        const label = els.studentAuthSubmit.querySelector(".btn__label");
        if (label) {
            label.textContent = state.studentAuthMode === "signup" ? "Create Account" : "Sign In";
        } else {
            els.studentAuthSubmit.textContent = state.studentAuthMode === "signup" ? "Create Account" : "Sign In";
        }
    }
    if (els.studentForgotPasswordBtn) {
        els.studentForgotPasswordBtn.hidden = state.studentAuthMode === "signup";
    }
    els.studentLoginModeBtn?.classList.toggle("btn--primary", state.studentAuthMode === "login");
    els.studentLoginModeBtn?.classList.toggle("btn--outline", state.studentAuthMode !== "login");
    els.studentSignupModeBtn?.classList.toggle("btn--primary", state.studentAuthMode === "signup");
    els.studentSignupModeBtn?.classList.toggle("btn--outline", state.studentAuthMode !== "signup");
    setStatus(els.studentAuthMsg, "");
}

function updateStudentAuthUi() {
    const signedIn = isStudentSignedIn();
    if (els.studentAuthBadge) {
        els.studentAuthBadge.textContent = signedIn ? (state.currentUser.email || "Student") : "Signed out";
    }
    if (els.studentAuthHint) {
        els.studentAuthHint.textContent = signedIn
            ? `Ready to book as ${getStudentName()}.`
            : "Create an account or sign in before booking.";
    }
    if (els.bookingAccountSummary) {
        els.bookingAccountSummary.textContent = signedIn
            ? `Booking as ${getStudentName()} (${state.currentUser.email || ""}).`
            : "Sign in, choose a time, then confirm your lesson.";
    }
    if (els.studentLogoutBtn) {
        els.studentLogoutBtn.hidden = !signedIn;
    }
    if (els.studentDeleteAccountBtn) {
        els.studentDeleteAccountBtn.hidden = !signedIn;
    }
    updateStudentBalanceUi();
    updateCourseAccessRequestUi();
    updateBookingSubmitState();
    updateStudentOfferUi();
}

function stopStudentProfileListener() {
    if (typeof state.studentProfileUnsubscribe === "function") {
        state.studentProfileUnsubscribe();
    }
    state.studentProfileUnsubscribe = null;
    if (typeof state.studentEntitlementUnsubscribe === "function") state.studentEntitlementUnsubscribe();
    state.studentEntitlementUnsubscribe = null;
}

function maybeNotifyPendingStudentSignup(uid, userData = {}) {
    if (!uid || state.signupNotificationAttemptedUid === uid) return;
    if ((userData.role || "student") !== "student") return;
    if (Number(userData.teacherSignupNotificationSentAt || 0) > 0) return;
    const rawCreatedAt = userData.createdAt;
    const createdAtMs = typeof rawCreatedAt?.toMillis === "function"
        ? rawCreatedAt.toMillis()
        : Number(rawCreatedAt || 0);
    if (!createdAtMs || (Date.now() - createdAtMs) > 24 * 60 * 60 * 1000) return;
    state.signupNotificationAttemptedUid = uid;
    window.notifyNewStudentSignupViaAppsScript?.({
        studentId: uid,
        name: String(userData.name || "").trim(),
        email: String(userData.email || state.currentUser?.email || "").trim(),
        phone: String(userData.phone || "").trim(),
    }).then((result) => {
        if (result && result.success === false) {
            console.warn("Teacher signup notification retry was not sent:", result.message);
        }
    }).catch((error) => {
        console.warn("Teacher signup notification retry failed:", error);
    });
}

function startStudentProfileListener() {
    stopStudentProfileListener();
    if (!window.db || !state.currentUser || state.currentRole !== "student") return;
    state.studentProfileUnsubscribe = window.db
        .collection("users")
        .doc(state.currentUser.uid)
        .onSnapshot((snap) => {
            if (!snap.exists) return;
            state.studentProfile = snap.data() || {};
            updateStudentAuthUi();
            maybeNotifyPendingStudentSignup(state.currentUser?.uid, state.studentProfile);
        }, (error) => {
            console.warn("Could not watch student profile.", error);
        });
    state.studentEntitlementUnsubscribe = window.db.collection("studentEntitlements").doc(state.currentUser.uid)
        .onSnapshot((snap) => {
            state.studentEntitlement = snap.exists ? (snap.data() || {}) : null;
            updateStudentAuthUi();
        }, (error) => console.warn("Could not watch student entitlement.", error));
}

function setSelectedSlot(slotMs) {
    state.selectedSlotMs = slotMs;
    const slotDate = slotMs ? new Date(slotMs) : null;
    state.selectedDateKey = slotDate ? getDateKey(slotDate) : "";
    state.visibleDateKey = state.selectedDateKey || state.visibleDateKey;
    window.selectedDate = slotDate ? getDateKey(slotDate) : "";
    window.selectedTime = slotDate ? getTimeKey(slotDate) : "";

    if (slotDate && els.bookingInfo && els.selectedTimeDisplay) {
        els.bookingInfo.hidden = false;
        els.selectedTimeDisplay.textContent = slotDate.toLocaleString([], {
            dateStyle: "full",
            timeStyle: "short",
            timeZone: getDisplayTimezone(),
        });
        updateBookingSubmitState();
    } else if (els.bookingInfo) {
        els.bookingInfo.hidden = true;
        updateBookingSubmitState();
    }
}

function syncBookingGridSelection() {
    document.querySelectorAll(".slot-btn").forEach((button) => {
        button.classList.toggle("is-selected", Number(button.dataset.slotStart || 0) === Number(state.selectedSlotMs || 0));
    });
    document.querySelectorAll(".booking-day-column").forEach((column) => {
        column.classList.toggle("is-focused", column.dataset.dateKey === state.visibleDateKey);
    });
    updateBookingDayControls();
}

function updateBookingDayControls() {
    if (!state.visibleDateKey) return;
    const timezone = getDisplayTimezone();
    const weekStartDateKey = getScheduleStartDateKey(state.bookingWeekOffset, timezone);
    if (els.bookingDayLabel) {
        els.bookingDayLabel.textContent = formatDateKey(state.visibleDateKey, {
            weekday: "long",
            month: "short",
            day: "numeric",
        });
    }
    if (els.bookingDayPrev) {
        els.bookingDayPrev.disabled = state.bookingWeekOffset === 0 && state.visibleDateKey === weekStartDateKey;
    }
}

function setVisibleBookingDate(dateKey) {
    if (!dateKey) return;
    state.visibleDateKey = dateKey;
    const timezone = getDisplayTimezone();
    const weekStartDateKey = getScheduleStartDateKey(state.bookingWeekOffset, timezone);
    for (let i = 0; i < 7; i += 1) {
        if (addDaysToDateKey(weekStartDateKey, i) === dateKey) {
            syncBookingGridSelection();
            return;
        }
    }
}

async function moveVisibleBookingDay(direction) {
    const timezone = getDisplayTimezone();
    const currentWeekStartKey = getScheduleStartDateKey(state.bookingWeekOffset, timezone);
    const currentKey = state.visibleDateKey || currentWeekStartKey;
    let nextKey = addDaysToDateKey(currentKey, direction);
    const currentWeekEndKey = addDaysToDateKey(currentWeekStartKey, 6);

    if (direction < 0 && nextKey < currentWeekStartKey) {
        if (state.bookingWeekOffset === 0) return;
        state.bookingWeekOffset = Math.max(0, state.bookingWeekOffset - 1);
        const newWeekStartKey = getScheduleStartDateKey(state.bookingWeekOffset, timezone);
        nextKey = addDaysToDateKey(newWeekStartKey, 6);
        state.visibleDateKey = nextKey;
        showBookingCalendarLoading();
        await refreshRuntimeBusyBlocks();
        await renderBookingCalendar();
        return;
    }

    if (direction > 0 && nextKey > currentWeekEndKey) {
        state.bookingWeekOffset += 1;
        const newWeekStartKey = getScheduleStartDateKey(state.bookingWeekOffset, timezone);
        state.visibleDateKey = newWeekStartKey;
        showBookingCalendarLoading();
        await refreshRuntimeBusyBlocks();
        await renderBookingCalendar();
        return;
    }

    setVisibleBookingDate(nextKey);
}

function bookingDeps() {
    return {
        db: window.db,
        bookingSettings: state.bookingSettings,
        runtimeBusyBlocks: state.runtimeBusyBlocks,
        getLocalTimezone,
        getDateKey,
    };
}

async function refreshRuntimeBusyBlocks({ force = false, minDays = 0 } = {}) {
    const daysToFetch = Math.max(8, Number(minDays || 0), (state.bookingWeekOffset + 1) * 7 + 1);
    const requestedDays = Math.min(daysToFetch, 90);
    if (
        !force
        && state.busySyncReady
        && Date.now() - state.busyBlocksFetchedAt < BUSY_BLOCKS_CACHE_MS
        && state.busyBlocksRangeDays >= requestedDays
    ) {
        return state.runtimeBusyBlocks;
    }
    if (state.busyRefreshInFlight) {
        return state.busyRefreshInFlight;
    }
    state.busyRefreshInFlight = refreshRuntimeBusyBlocksNow({ force, minDays }).finally(() => {
        state.busyRefreshInFlight = null;
    });
    return state.busyRefreshInFlight;
}

async function refreshRuntimeBusyBlocksNow({ force = false, minDays = 0 } = {}) {
    const daysToFetch = Math.max(8, Number(minDays || 0), (state.bookingWeekOffset + 1) * 7 + 1);
    const requestedDays = Math.min(daysToFetch, 90);
    if (
        !force
        && state.busySyncReady
        && Date.now() - state.busyBlocksFetchedAt < BUSY_BLOCKS_CACHE_MS
        && state.busyBlocksRangeDays >= requestedDays
    ) {
        return state.runtimeBusyBlocks;
    }
    if (typeof window.fetchBusyBlocksFromAppsScript !== "function") {
        state.runtimeBusyBlocks = [];
        state.busyBlocksRangeDays = 0;
        state.busySyncReady = false;
        state.busySyncMessage = "Calendar sync is not available right now.";
        updateSystemSyncStatusIndicator();
        return;
    }
    try {
        const result = await window.fetchBusyBlocksFromAppsScript({
            days: requestedDays,
            timeZone: getTeacherTimezone(),
            includeTeacherDetails: state.teacherRole === "teacher",
            force,
        });
        state.busySyncReady = !!(result?.success && Array.isArray(result.busyBlocks));
        state.busySyncMessage = state.busySyncReady ? "" : (result?.message || "Could not reach Google Calendar sync.");
        state.runtimeBusyBlocks = state.busySyncReady
            ? dedupeCalendarBusyBlocks([...result.busyBlocks], new Set(Array.from(state.bookingCache?.keys?.() || [])))
                .sort((a, b) => Number(a.startMs || 0) - Number(b.startMs || 0))
            : [];
        state.busyBlocksRangeDays = state.busySyncReady ? requestedDays : 0;
        state.busyBlocksFetchedAt = Date.now();
    } catch (err) {
        state.busySyncReady = false;
        state.busySyncMessage = err?.message || "Could not connect to Google Calendar sync.";
        state.runtimeBusyBlocks = [];
        state.busyBlocksRangeDays = 0;
        state.busyBlocksFetchedAt = Date.now();
    }
    updateSystemSyncStatusIndicator();
}

function startGoogleBusyAutoRefresh() {
    if (state.busyRefreshTimer) return;
    state.busyRefreshTimer = window.setInterval(() => {
        if (document.hidden) {
            if (!state.pageHiddenAt) state.pageHiddenAt = Date.now();
            // Stop refreshing if page has been hidden for more than 10 minutes
            if (Date.now() - state.pageHiddenAt > 10 * 60 * 1000) {
                stopGoogleBusyAutoRefresh();
            }
            return;
        }
        state.pageHiddenAt = null;
        const studentScreen = document.getElementById("student-screen");
        if (!studentScreen?.classList.contains("app-screen--active")) return;
        ensureBookingCalendarLoaded({ force: true }).catch(console.error);
    }, GOOGLE_BUSY_REFRESH_MS);
}

function stopGoogleBusyAutoRefresh() {
    if (state.busyRefreshTimer) window.clearInterval(state.busyRefreshTimer);
    state.busyRefreshTimer = null;
}

async function refreshTeacherCalendarAutomatically({ force = false } = {}) {
    if (!state.teacherUser || state.teacherRole !== "teacher") return;
    await refreshRuntimeBusyBlocks({ force, minDays: 31 });
    renderTeacherWeekCalendar();
}

function stopTeacherCalendarAutoRefresh() {
    if (state.teacherBusyRefreshTimer) window.clearInterval(state.teacherBusyRefreshTimer);
    state.teacherBusyRefreshTimer = null;
}

function startTeacherCalendarAutoRefresh() {
    stopTeacherCalendarAutoRefresh();
    if (!state.teacherUser || state.teacherRole !== "teacher") return;
    state.teacherBusyRefreshTimer = window.setInterval(() => {
        const teacherScreen = document.getElementById("teacher-screen");
        if (document.hidden || !teacherScreen?.classList.contains("app-screen--active")) return;
        refreshTeacherCalendarAutomatically({ force: true }).catch(console.error);
    }, GOOGLE_BUSY_REFRESH_MS);
}

function stopTeacherBookingsListener() {
    if (typeof state.teacherBookingsUnsubscribe === "function") state.teacherBookingsUnsubscribe();
    state.teacherBookingsUnsubscribe = null;
    state.teacherBookingsFingerprint = "";
    if (state.teacherBookingsRefreshTimer) window.clearTimeout(state.teacherBookingsRefreshTimer);
    state.teacherBookingsRefreshTimer = null;
}

function startTeacherBookingsListener() {
    stopTeacherBookingsListener();
    if (!window.db || !state.teacherUser || state.teacherRole !== "teacher") return;
    const historyStart = Date.now() - 60 * 24 * 60 * 60 * 1000;
    state.teacherBookingsUnsubscribe = window.db.collection("bookings").where("slot", ">=", historyStart)
        .orderBy("slot")
        .limit(150)
        .onSnapshot((snapshot) => {
            const fingerprint = snapshot.docs.map((doc) => {
                const booking = doc.data() || {};
                return [doc.id, booking.status, booking.slot, booking.durationMinutes, booking.meetingUrl,
                    booking.studentNotice, booking.reservationStatus, booking.consumptionState].join("|");
            }).sort().join("::");
            if (fingerprint === state.teacherBookingsFingerprint) return;
            state.teacherBookingsFingerprint = fingerprint;
            if (state.teacherBookingsRefreshTimer) window.clearTimeout(state.teacherBookingsRefreshTimer);
            state.teacherBookingsRefreshTimer = window.setTimeout(() => {
                state.teacherBookingsRefreshTimer = null;
                refreshTeacherBookings({ reconcileBalances: false, bookingSnapshot: snapshot }).catch(console.error);
            }, 300);
        }, (error) => console.warn("Teacher booking live refresh failed.", error));
}

if (typeof window !== "undefined") {
    window.addEventListener("focus", () => {
        if (state.teacherRole === "teacher") {
            refreshTeacherCalendarAutomatically({ force: true }).catch(console.error);
            if (state.activeTeacherTab === "tab-students" && Date.now() - state.teacherStudentsLastRefreshAt >= 30000) {
                refreshTeacherStudents().catch((error) => console.warn("Could not refresh newly registered students.", error));
            }
        }
    });
    document.addEventListener("visibilitychange", () => {
        if (!document.hidden) {
            state.pageHiddenAt = null;
            if (state.teacherRole === "teacher") {
                refreshTeacherCalendarAutomatically({ force: true }).catch(console.error);
            } else if (!state.busyRefreshTimer) {
                startGoogleBusyAutoRefresh();
            }
        }
    });
}

async function loadPublicSettings({ force = false } = {}) {
    if (state.publicSettingsLoaded && !force) return;
    if (state.publicSettingsInFlight && !force) {
        await state.publicSettingsInFlight;
        return;
    }
    state.publicSettingsInFlight = (async () => {
        const publicSnap = await window.db.collection("bookingSettings").doc("primary").get();
        const publicData = publicSnap.exists ? (publicSnap.data() || {}) : {};
        state.bookingSettings = ensureBookingSettingsShape({
            ...getDefaultBookingSettings(""),
            ...publicData,
        });
        state.contactSettings = {
            ...createInitialContactSettings(),
            whatsapp: typeof publicData.whatsapp === "string" ? publicData.whatsapp : "",
            email: typeof publicData.contactEmail === "string" ? publicData.contactEmail : "",
            sitePrice: typeof publicData.sitePrice === "string" ? publicData.sitePrice : "",
            classroomMeetingUrl: typeof publicData.classroomMeetingUrl === "string" ? publicData.classroomMeetingUrl : "",
        };
        updateStudentOfferUi();
        window.bookingSettings = state.bookingSettings;
        state.publicSettingsLoaded = true;
    })();
    try {
        await state.publicSettingsInFlight;
    } finally {
        state.publicSettingsInFlight = null;
    }
}

function startPublicProfileListener() {
    if (!window.db || typeof state.publicProfileUnsubscribe === "function") return;
    state.publicProfileUnsubscribe = window.db.collection("teacherProfile").doc("primary").onSnapshot((snap) => {
        if (!snap.exists) return;
        state.profileSettings = { ...createInitialProfileSettings(), ...(snap.data() || {}) };
        renderProfileUi();
        updateStudentOfferUi();
    }, (error) => console.warn("Could not live-update the public lesson rate.", error));
}

function updateStudentOfferUi(...args) { return studentBookingsUiMod?.updateStudentOfferUi(...args); }


function syncResponsiveWelcomeLayout() {
    const container = document.querySelector(".preply-container");
    const main = document.querySelector(".preply-main");
    const sidebar = document.querySelector(".preply-sidebar");
    const reviews = document.getElementById("studentReviewsSection");
    if (!container || !main || !sidebar || !reviews) return;

    const isMobile = window.matchMedia("(max-width: 960px)").matches;
    if (isMobile) {
        if (sidebar.parentElement !== main || sidebar.nextElementSibling !== reviews) {
            main.insertBefore(sidebar, reviews);
        }
        return;
    }

    if (sidebar.parentElement !== container || sidebar.previousElementSibling !== main) {
        container.insertBefore(sidebar, main.nextSibling);
    }
}

function buildPayPalPackageUrl(baseValue, amount) {
    const normalized = normalizePayPalLink(baseValue);
    if (!normalized || !(Number(amount) > 0)) return "";
    const url = new URL(normalized);
    if (url.hostname.toLowerCase() === "paypal.me" || url.hostname.toLowerCase().endsWith(".paypal.me")) {
        url.pathname = `${url.pathname.replace(/\/$/, "")}/${Number(amount).toFixed(2).replace(/\.00$/, "")}`;
    }
    return url.href;
}

async function ensureBookingCalendarLoaded({ force = false } = {}) {
    if (state.bookingCalendarLoaded && !force) return;
    if (state.bookingCalendarInFlight && !force) {
        await state.bookingCalendarInFlight;
        return;
    }
    showBookingCalendarLoading();
    state.bookingCalendarInFlight = (async () => {
        await Promise.all([
            loadPublicSettings({ force }),
            refreshRuntimeBusyBlocks({ force }),
        ]);
        await renderBookingCalendar();
        state.bookingCalendarLoaded = true;
    })();
    try {
        await state.bookingCalendarInFlight;
    } finally {
        state.bookingCalendarInFlight = null;
    }
}

async function renderBookingCalendar(...args) { return studentBookingsUiMod?.renderBookingCalendar(...args); }

function showBookingCalendarLoading(message = "Loading available times...") {
    if (els.bookingWeeklyGrid) {
        els.bookingWeeklyGrid.innerHTML = `<div class="booking-calendar-loading">${escapeHtml(message)}</div>`;
    }
    if (els.bookingEmptyState) {
        els.bookingEmptyState.hidden = true;
    }
}

async function loadBookingStatus(email) {
    if (state.currentUser) {
        await loadStudentBookings();
        return;
    }
    if (els.bookingStatusList) {
        els.bookingStatusList.innerHTML = "<div class=\"small-note\">Sign in to view your private bookings.</div>";
    }
    setStatus(els.bookingStatusMsg, email ? "Sign in with this email to view your bookings." : "");
}


function getUpcomingRelativeTime(slotStart) {
    const diff = slotStart - Date.now();
    if (diff <= 0) return "Live now!";
    const mins = Math.ceil(diff / 60000);
    if (mins < 60) {
        return `In ${mins} minute${mins === 1 ? "" : "s"}`;
    }
    const hours = Math.floor(mins / 60);
    const remainingMins = mins % 60;
    if (hours < 24) {
        if (remainingMins === 0) {
            return `In ${hours} hour${hours === 1 ? "" : "s"}`;
        }
        return `In ${hours} hour${hours === 1 ? "" : "s"}, ${remainingMins} minute${remainingMins === 1 ? "" : "s"}`;
    }
    const days = Math.floor(hours / 24);
    const remainingHours = hours % 24;
    if (remainingHours === 0) {
        return `In ${days} day${days === 1 ? "" : "s"}`;
    }
    return `In ${days} day${days === 1 ? "" : "s"}, ${remainingHours} hour${remainingHours === 1 ? "" : "s"}`;
}

function getLessonEntryLabel(accessState) {
    if (accessState.canEnter) return "Enter classroom";
    if (accessState.reason === "ended") return "Lesson ended";
    const minutes = Math.max(1, Math.ceil(accessState.msUntilOpen / 60000));
    if (minutes < 60) return `Opens in ${minutes} min`;
    const hours = Math.floor(minutes / 60);
    const remainingMinutes = minutes % 60;
    return remainingMinutes ? `Opens in ${hours}h ${remainingMinutes}m` : `Opens in ${hours}h`;
}

function renderUpcomingLessonBanner(...args) { return studentBookingsUiMod?.renderUpcomingLessonBanner(...args); }

async function loadStudentBookings(...args) { return studentBookingsUiMod?.loadStudentBookings(...args); }

const LESSON_FEEDBACK_METRICS = [
    ["reassurance", "Reassurance", "&#9786;"],
    ["clarity", "Clarity"],
    ["progress", "Progress", "&#8635;"],
    ["preparation", "Preparation", "&#9998;"],
];

function getLessonEndMs(booking) {
    return Number(booking?.slot || 0) + Number(booking?.durationMinutes || 50) * 60 * 1000;
}

function renderLessonFeedbackStars() {
    document.querySelectorAll("[data-lesson-feedback-metric]").forEach((metricEl) => {
        const metric = metricEl.dataset.lessonFeedbackMetric;
        const starsEl = metricEl.querySelector(".lesson-feedback-stars");
        if (!metric || !starsEl) return;
        const selected = Number(state.lessonFeedbackRatings[metric] || 0);
        starsEl.innerHTML = Array.from({ length: 5 }, (_, index) => {
            const value = index + 1;
            const isSelected = value <= selected;
            return `<button type="button" class="lesson-feedback-star${isSelected ? " is-selected" : ""}" data-feedback-rating="${value}" data-feedback-metric="${escapeHtml(metric)}" aria-label="${value} out of 5" aria-pressed="${value === selected ? "true" : "false"}">${isSelected ? "&#9733;" : "&#9734;"}</button>`;
        }).join("");
    });
}

function hideLessonFeedbackCard() {
    if (!els.lessonFeedbackCard) return;
    els.lessonFeedbackCard.hidden = true;
    if (els.lessonFeedbackReminder && state.pendingLessonFeedbackBooking) {
        els.lessonFeedbackReminder.hidden = false;
    }
}

function openLessonFeedbackCard() {
    if (!els.lessonFeedbackCard || !state.pendingLessonFeedbackBooking) return;
    els.lessonFeedbackCard.hidden = false;
    if (els.lessonFeedbackReminder) els.lessonFeedbackReminder.hidden = true;
    window.setTimeout(() => {
        els.lessonFeedbackClose?.focus();
    }, 0);
}

async function syncLessonFeedbackPrompt(bookings) {
    if (!els.lessonFeedbackCard || !state.currentUser || state.currentRole !== "student" || !window.db) {
        hideLessonFeedbackCard();
        return;
    }
    const eligible = bookings
        .filter((booking) => {
            const status = String(booking.status || "booked").toLowerCase();
            return status !== "canceled" && getLessonEndMs(booking) <= Date.now();
        })
        .sort((a, b) => Number(b.slot || 0) - Number(a.slot || 0));

    for (const booking of eligible.slice(0, 12)) {
        const feedbackSnap = await window.db.collection("lessonFeedback").doc(booking.id).get();
        if (feedbackSnap.exists) continue;
        state.pendingLessonFeedbackBooking = booking;
        if (els.lessonFeedbackBookingId.value !== booking.id) {
            LESSON_FEEDBACK_METRICS.forEach(([key]) => {
                state.lessonFeedbackRatings[key] = 0;
            });
        }
        els.lessonFeedbackBookingId.value = booking.id;
        els.lessonFeedbackLessonLabel.textContent = `Rate your lesson from ${formatSlotTime(booking.slot)}. This does not publish a teacher review.`;
        renderLessonFeedbackStars();
        if (booking.id === state.lessonFeedbackDismissedBookingId) {
            els.lessonFeedbackCard.hidden = true;
            if (els.lessonFeedbackReminder) els.lessonFeedbackReminder.hidden = false;
        } else {
            openLessonFeedbackCard();
        }
        return;
    }
    state.pendingLessonFeedbackBooking = null;
    if (els.lessonFeedbackReminder) els.lessonFeedbackReminder.hidden = true;
    hideLessonFeedbackCard();
}

function buildLessonFeedbackSummary(feedbackRows) {
    const students = new Map();
    feedbackRows.forEach((row) => {
        const studentKey = String(row.studentUid || "").trim();
        if (!studentKey) return;
        if (!students.has(studentKey)) students.set(studentKey, []);
        students.get(studentKey).push(row);
    });
    const studentAverages = Array.from(students.values()).map((studentRows) => {
        const averages = {};
        LESSON_FEEDBACK_METRICS.forEach(([key]) => {
            averages[key] = studentRows.reduce(
                (sum, row) => sum + Number(row.ratings?.[key] || 0),
                0
            ) / studentRows.length;
        });
        return averages;
    });
    const realStudentCount = studentAverages.length;
    const studentCount = LESSON_FEEDBACK_BASELINE.studentCount + realStudentCount;
    const averages = {};
    LESSON_FEEDBACK_METRICS.forEach(([key]) => {
        const baselineTotal = Number(LESSON_FEEDBACK_BASELINE.averages[key] || 0)
            * LESSON_FEEDBACK_BASELINE.studentCount;
        const realStudentsTotal = studentAverages.reduce(
            (sum, studentAverage) => sum + Number(studentAverage[key] || 0),
            0
        );
        averages[key] = (baselineTotal + realStudentsTotal) / studentCount;
    });
    return {
        count: studentCount,
        studentCount,
        realStudentCount,
        lessonCount: feedbackRows.length,
        averages,
    };
}

function renderLessonFeedbackMetricCards(container, summary) {
    if (!container) return;
    const metricIcons = {
        reassurance: "&#9786;",
        clarity: "&#128172;",
        progress: "&#8635;",
        preparation: "&#9998;",
    };
    container.innerHTML = LESSON_FEEDBACK_METRICS.map(([key, label]) => `
        <div class="lesson-rating-metric">
            <div>
                <strong>${summary.count ? Number(summary.averages[key] || 0).toFixed(1) : "--"}</strong>
                <span>${escapeHtml(label)}</span>
            </div>
            <i aria-hidden="true">${metricIcons[key] || "&#9733;"}</i>
        </div>
    `).join("");
}

async function loadPublicLessonFeedbackSummary() {
    if (!window.db || !els.lessonRatingSummary) return;
    if (typeof state.lessonFeedbackSummaryUnsubscribe === "function") {
        state.lessonFeedbackSummaryUnsubscribe();
    }
    const renderSummary = (rawSummary = {}) => {
        const studentCount = Number(rawSummary.studentCount || rawSummary.count || LESSON_FEEDBACK_BASELINE.studentCount);
        const averages = {
            ...LESSON_FEEDBACK_BASELINE.averages,
            ...(rawSummary.averages || {}),
        };
        els.lessonRatingSummary.hidden = false;
        renderLessonFeedbackMetricCards(els.lessonRatingSummaryGrid, {
            count: studentCount,
            averages,
        });
        els.lessonRatingSummaryCount.textContent = `Based on ${studentCount} anonymous student review${studentCount === 1 ? "" : "s"}`;
    };
    renderSummary();
    state.lessonFeedbackSummaryUnsubscribe = window.db
        .collection("lessonFeedbackSummary")
        .doc("teacher")
        .onSnapshot(
            (snap) => renderSummary(snap.exists ? (snap.data() || {}) : {}),
            (error) => console.warn("Could not live-update lesson rating summary.", error)
        );
}

async function refreshTeacherLessonFeedback(snapshotRows = null) {
    if (!window.db || !state.teacherUser || state.teacherRole !== "teacher") return;
    let rows = Array.isArray(snapshotRows) ? snapshotRows : null;
    if (!rows) {
        const snap = await window.db.collection("lessonFeedback").orderBy("createdAt", "desc").limit(100).get();
        rows = snap.docs.map((doc) => ({ id: doc.id, ...(doc.data() || {}) }));
    }
    const summary = buildLessonFeedbackSummary(rows);
    if (els.teacherLessonFeedbackCount) {
        els.teacherLessonFeedbackCount.textContent = `${summary.studentCount} students · ${summary.lessonCount} new lesson rating${summary.lessonCount === 1 ? "" : "s"}`;
    }
    renderLessonFeedbackMetricCards(els.teacherLessonFeedbackMetrics, summary);
    if (els.teacherLessonFeedbackComments) {
        const comments = rows.filter((row) => String(row.comment || "").trim());
        els.teacherLessonFeedbackComments.innerHTML = comments.length
            ? comments.slice(0, 20).map((row) => `
                <article class="lesson-feedback-comment">
                    <strong>${escapeHtml(formatSlotTime(row.lessonSlot))}</strong>
                    <p>${escapeHtml(row.comment)}</p>
                </article>
            `).join("")
            : `<p class="small-note">No private lesson comments yet.</p>`;
    }
    await window.db.collection("lessonFeedbackSummary").doc("teacher").set({
        count: summary.count,
        studentCount: summary.studentCount,
        lessonCount: summary.lessonCount,
        baselineStudentCount: LESSON_FEEDBACK_BASELINE.studentCount,
        averages: summary.averages,
        updatedAt: Date.now(),
    }, { merge: true });
}

function stopTeacherLessonFeedbackListener() {
    if (typeof state.teacherLessonFeedbackUnsubscribe === "function") {
        state.teacherLessonFeedbackUnsubscribe();
    }
    state.teacherLessonFeedbackUnsubscribe = null;
    if (state.teacherLessonFeedbackRefreshTimer) {
        window.clearTimeout(state.teacherLessonFeedbackRefreshTimer);
        state.teacherLessonFeedbackRefreshTimer = null;
    }
}

function startTeacherLessonFeedbackListener() {
    stopTeacherLessonFeedbackListener();
    if (!window.db || !state.teacherUser || state.teacherRole !== "teacher") return;
    state.teacherLessonFeedbackUnsubscribe = window.db
        .collection("lessonFeedback")
        .orderBy("createdAt", "desc")
        .limit(100)
        .onSnapshot(
            (snapshot) => {
                const rows = snapshot.docs.map((doc) => ({ id: doc.id, ...(doc.data() || {}) }));
                if (state.teacherLessonFeedbackRefreshTimer) {
                    window.clearTimeout(state.teacherLessonFeedbackRefreshTimer);
                }
                state.teacherLessonFeedbackRefreshTimer = window.setTimeout(() => {
                    state.teacherLessonFeedbackRefreshTimer = null;
                    refreshTeacherLessonFeedback(rows).catch((error) => {
                        console.warn("Could not refresh lesson feedback statistics.", error);
                    });
                }, 250);
            },
            (error) => console.warn("Could not watch lesson feedback updates.", error)
        );
}

function stopStudentBookingsListener() {
    if (typeof state.studentBookingsUnsubscribe === "function") {
        state.studentBookingsUnsubscribe();
    }
    state.studentBookingsUnsubscribe = null;
    state.studentBookingsFingerprint = "";
    if (state.studentBookingsRefreshTimer) window.clearTimeout(state.studentBookingsRefreshTimer);
    state.studentBookingsRefreshTimer = null;
}

function startStudentBookingsListener() {
    stopStudentBookingsListener();
    if (!window.db || !state.currentUser || state.currentRole !== "student") return;
    state.studentBookingsUnsubscribe = window.db.collection("bookings")
        .where("studentUid", "==", state.currentUser.uid)
        .where("slot", ">=", Date.now() - 60 * 24 * 60 * 60 * 1000)
        .orderBy("slot", "desc")
        .limit(40)
        .onSnapshot((snapshot) => {
            const fingerprint = snapshot.docs.map((doc) => {
                const booking = doc.data() || {};
                return [doc.id, booking.status, booking.slot, booking.durationMinutes, booking.meetingUrl,
                    booking.studentNotice, booking.consumptionState, booking.reservationStatus].join("|");
            }).sort().join("::");
            if (fingerprint === state.studentBookingsFingerprint) return;
            state.studentBookingsFingerprint = fingerprint;
            if (state.studentBookingsRefreshTimer) window.clearTimeout(state.studentBookingsRefreshTimer);
            state.studentBookingsRefreshTimer = window.setTimeout(() => {
                state.studentBookingsRefreshTimer = null;
                loadStudentBookings().catch(console.error);
            }, 250);
        }, (error) => console.warn("Student booking live refresh failed.", error));
}

async function cancelStudentBooking(bookingId) {
    const bookingRef = window.db.collection("bookings").doc(bookingId);
    const entitlementRef = window.db.collection("studentEntitlements").doc(state.currentUser.uid);
    let booking = {};
    let alreadyCanceled = false;
    const canceledAt = Date.now();
    await window.db.runTransaction(async (transaction) => {
        const [snap, entitlementSnap] = await Promise.all([transaction.get(bookingRef), transaction.get(entitlementRef)]);
        if (!snap.exists) throw new Error("Booking was not found.");
        booking = snap.data() || {};
        if (booking.studentUid !== state.currentUser?.uid) throw new Error("This booking does not belong to your account.");
        if (String(booking.status || "").toLowerCase() === "canceled") {
            alreadyCanceled = true;
            return;
        }
        const isLateCancel = booking.isFreeTrial !== true && Number(booking.slot || 0) - canceledAt < STUDENT_CHANGE_CUTOFF_MS;
        const notificationVersion = Number(booking.notificationVersion || 0) + 1;
        transaction.set(bookingRef, {
            status: "canceled", updatedAt: canceledAt, calendarSynced: false,
            calendarDeletePending: true, canceledAt, canceledBy: "student",
            calendarSyncState: "pending-delete", calendarNextRetryAt: canceledAt,
            reservationStatus: isLateCancel ? "pending-late-consumption" : "released",
            consumptionDueAt: isLateCancel ? canceledAt : null,
            consumptionState: booking.isFreeTrial === true ? "not-required" : isLateCancel ? "pending" : "released",
            reservationReleasedAt: isLateCancel ? null : canceledAt,
            notificationVersion,
            teacherNotificationStatus: "pending",
            history: window.firebase.firestore.FieldValue.arrayUnion({
                at: canceledAt, action: "canceled", by: "student", lateChargeApplies: isLateCancel,
            }),
        }, { merge: true });
        const cancelJobs = [
            createNotificationJob({ bookingId, notificationType: "student-cancellation", recipientType: "teacher", recipientEmail: state.contactSettings?.email || "", version: notificationVersion, createdAt: canceledAt, createdBy: "student", deferInvalid: true }),
            createNotificationJob({ bookingId, notificationType: "student-cancellation", recipientType: "student", recipientEmail: booking.email || state.currentUser?.email || "", version: notificationVersion, createdAt: canceledAt, createdBy: "student" }),
        ];
        booking.cancellationNotificationJobs = cancelJobs;
        const releasablePaidReservation = booking.isFreeTrial !== true && !booking.balanceChargedAt && !booking.balanceCharged &&
            !["released", "consumed", "not-required"].includes(String(booking.reservationStatus || ""));
        if (!isLateCancel && releasablePaidReservation && entitlementSnap.exists) {
            const current = Math.max(0, Number(entitlementSnap.data()?.reservedLessonCredits || 0));
            transaction.set(entitlementRef, { reservedLessonCredits: Math.max(0, current - 1), entitlementUpdatedAt: canceledAt }, { merge: true });
        }
        // A free trial is a one-time entitlement. Canceling it must not make the
        // next booking look like a brand-new free-trial booking again.
    });
    if (alreadyCanceled) return { calendarDeletePending: booking.calendarDeletePending === true };

    // Old bookings may not have public mirrors or slot claims. Those secondary
    // records must never roll back the authoritative cancellation and credit
    // release transaction above.
    try {
        const publicRef = window.db.collection("publicBookings").doc(bookingId);
        const claimRefs = getBookingSlotClaimIds(booking.slot, booking.durationMinutes || booking.slotMinutes || 50)
            .map((id) => window.db.collection("bookingSlotClaims").doc(id));
        const [publicSnap, ...claimSnaps] = await Promise.all([
            publicRef.get(),
            ...claimRefs.map((ref) => ref.get()),
        ]);
        const cleanupBatch = window.db.batch();
        if (publicSnap.exists) {
            cleanupBatch.set(publicRef, { status: "canceled", updatedAt: canceledAt, calendarSynced: false }, { merge: true });
        }
        claimSnaps.forEach((snap) => { if (snap.exists) cleanupBatch.delete(snap.ref); });
        await cleanupBatch.commit();
    } catch (error) {
        console.warn("Cancellation saved; availability mirrors will be reconciled later.", error);
    }

    try {
        const cancelJobs = booking.cancellationNotificationJobs || [];
        if (cancelJobs.length) {
            const notificationBatch = window.db.batch();
            cancelJobs.forEach((job) => notificationBatch.set(window.db.collection("notificationJobs").doc(job.id), job));
            notificationBatch.set(bookingRef, {
                studentNotificationStatus: cancelJobs[1]?.state || "pending",
                studentNotificationAttempts: 0,
                studentNotificationLastError: cancelJobs[1]?.lastError || "",
            }, { merge: true });
            await notificationBatch.commit();
        }
    } catch (error) {
        console.warn("Cancellation saved, but its notification job could not be queued.", error);
    }

    let calendarDeletePending = true;
    if ((booking.googleCalendarEventId || bookingId) && typeof window.deleteBookingViaAppsScript === "function") {
        const result = await window.deleteBookingViaAppsScript({
            eventId: booking.googleCalendarEventId,
            bookingId,
            slot: booking.slot || 0,
            durationMinutes: booking.slotMinutes || state.bookingSettings.slotMinutes || 50,
            timeZone: booking.timezone || getTeacherTimezone(),
            teacherEmail: (state.contactSettings?.email || "").trim(),
            name: booking.name || getStudentName(),
            email: booking.email || state.currentUser?.email || "",
            phone: booking.phone || getStudentPhone(),
            notes: booking.notes || "",
            canceledBy: "Student",
        });
        if (result?.success !== false || isAlreadyDeletedCalendarEvent(result)) {
            calendarDeletePending = false;
        }
    }
    if (!calendarDeletePending) {
        await window.db.collection("bookings").doc(bookingId).set({
            calendarDeletePending: false,
            calendarSyncState: "synced",
            calendarLastSyncedAt: Date.now(),
            calendarSyncLastError: "",
            updatedAt: Date.now(),
        }, { merge: true }).catch((error) => {
            console.warn("Cancellation succeeded; Calendar metadata will be reconciled later.", error);
            calendarDeletePending = true;
        });
    }
    return { calendarDeletePending };
}

async function rescheduleStudentBooking(bookingId, newSlot) {
    const snap = await window.db.collection("bookings").doc(bookingId).get();
    const booking = snap.data() || {};
    if (booking.studentUid !== state.currentUser?.uid) throw new Error("This booking does not belong to your account.");
    if (Number(booking.slot || 0) - Date.now() < STUDENT_CHANGE_CUTOFF_MS) {
        throw new Error("You cannot reschedule less than 12 hours before the lesson.");
    }
    const conflict = await findBookingConflict(newSlot, bookingDeps(), { excludeBookingId: bookingId });
    if (conflict) throw new Error("That time is no longer available.");
    const moveResult = await moveCalendarBooking(bookingId, booking, newSlot);
    const changedAt = Date.now();
    try {
        const durationMinutes = Number(booking.durationMinutes || booking.slotMinutes || state.bookingSettings?.slotMinutes || 50);
        const notificationVersion = Number(booking.notificationVersion || 0) + 1;
        const oldClaimIds = getBookingSlotClaimIds(booking.slot, durationMinutes);
        const newClaimRefs = getBookingSlotClaimIds(newSlot, durationMinutes).map((id) => window.db.collection("bookingSlotClaims").doc(id));
        await window.db.runTransaction(async (transaction) => {
        const newClaimSnaps = await Promise.all(newClaimRefs.map((ref) => transaction.get(ref)));
        if (newClaimSnaps.some((claim) => claim.exists && claim.data()?.bookingId !== bookingId)) throw new Error("That time is no longer available.");
        transaction.set(window.db.collection("bookings").doc(bookingId), {
            slot: newSlot,
            consumeAfter: newSlot + durationMinutes * 60000,
            consumptionDueAt: booking.isFreeTrial === true ? null : newSlot + durationMinutes * 60000,
            consumptionState: booking.isFreeTrial === true ? "not-required" : "pending",
            status: "rescheduled",
            updatedAt: changedAt,
            calendarSynced: true,
            calendarSyncState: "synced",
            calendarLastSyncedAt: changedAt,
            googleCalendarEventId: moveResult.eventId || booking.googleCalendarEventId || null,
            meetingUrl: moveResult.meetingUrl || booking.meetingUrl || "",
            rescheduledFrom: booking.slot,
            rescheduledAt: changedAt,
            notificationVersion,
            teacherNotificationStatus: "pending",
            studentNotificationStatus: "pending",
            history: window.firebase.firestore.FieldValue.arrayUnion({
                at: changedAt,
                action: "rescheduled",
                by: "student",
                from: booking.slot,
                to: newSlot,
            }),
        }, { merge: true });
        transaction.set(window.db.collection("publicBookings").doc(bookingId), {
            slot: newSlot,
            status: "rescheduled",
            updatedAt: changedAt,
            calendarSynced: true,
            rescheduledFrom: booking.slot,
            rescheduledAt: changedAt,
        }, { merge: true });
        oldClaimIds.filter((id) => !newClaimRefs.some((ref) => ref.id === id)).forEach((id) => transaction.delete(window.db.collection("bookingSlotClaims").doc(id)));
        newClaimRefs.forEach((ref) => transaction.set(ref, { bookingId, studentUid: booking.studentUid || "", slot: newSlot, durationMinutes, status: "active", updatedAt: changedAt }));
        [
            createNotificationJob({ bookingId, notificationType: "reschedule", recipientType: "teacher", recipientEmail: state.contactSettings?.email || "", version: notificationVersion, createdAt: changedAt, createdBy: "student", deferInvalid: true }),
            createNotificationJob({ bookingId, notificationType: "reschedule", recipientType: "student", recipientEmail: booking.email || state.currentUser?.email || "", version: notificationVersion, createdAt: changedAt, createdBy: "student" }),
        ].forEach((job) => transaction.set(window.db.collection("notificationJobs").doc(job.id), job));
        });
    } catch (error) {
        await rollbackCalendarMove(bookingId, booking, newSlot, moveResult);
        throw error;
    }
    await refreshRuntimeBusyBlocks({ force: true });
}

async function deleteCalendarEventForBooking(bookingId, booking) {
    if (typeof window.deleteBookingViaAppsScript !== "function") {
        return { success: false, message: "Apps Script is not available." };
    }
    return window.deleteBookingViaAppsScript({
        eventId: booking.googleCalendarEventId || "",
        bookingId,
        slot: booking.slot || 0,
    });
}

async function moveCalendarBooking(bookingId, booking, newSlot, durationMinutes = 0) {
    if (typeof window.rescheduleBookingViaAppsScript !== "function") {
        throw new Error("Calendar rescheduling is not available.");
    }
    const result = await window.rescheduleBookingViaAppsScript({
        bookingId,
        eventId: booking.googleCalendarEventId || "",
        oldSlot: Number(booking.slot || 0),
        newSlot: Number(newSlot || 0),
        ...(durationMinutes ? { durationMinutes } : {}),
    });
    if (result?.success === false) {
        throw new Error(normalizeAppsScriptStudentError(result, "Could not reschedule the Google Calendar event."));
    }
    return result || { success: true };
}

async function resizeTeacherBooking(bookingId, booking, durationMinutes) {
    const oldDuration = Number(booking.durationMinutes || booking.slotMinutes || state.bookingSettings?.slotMinutes || 50);
    const moveResult = await moveCalendarBooking(bookingId, booking, Number(booking.slot || 0), durationMinutes);
    try {
        await resizeBookingDuration({
            db: window.db,
            firebase: window.firebase,
            bookingId,
            booking,
            durationMinutes,
        });
    } catch (error) {
        await moveCalendarBooking(
            bookingId,
            { ...booking, googleCalendarEventId: moveResult.eventId || booking.googleCalendarEventId },
            Number(booking.slot || 0),
            oldDuration
        ).catch(console.error);
        throw error;
    }
}

async function rollbackCalendarMove(bookingId, booking, movedSlot, moveResult) {
    if (typeof window.rescheduleBookingViaAppsScript !== "function") return;
    try {
        await window.rescheduleBookingViaAppsScript({
            bookingId,
            eventId: moveResult?.eventId || booking.googleCalendarEventId || "",
            oldSlot: Number(movedSlot || 0),
            newSlot: Number(booking.slot || 0),
        });
    } catch (rollbackError) {
        console.error("Could not roll back Google Calendar reschedule.", rollbackError);
    }
}

async function rescheduleTeacherBooking(bookingId, booking, newSlot) {
    const conflict = await findTeacherLessonConflict(
        newSlot,
        Number(booking.durationMinutes || booking.slotMinutes || state.bookingSettings?.slotMinutes || 50),
        bookingId
    );
    if (conflict) throw new Error("Another student lesson already occupies that time.");
    const moveResult = await moveCalendarBooking(bookingId, booking, newSlot);
    try {
        await rescheduleBooking({
            db: window.db,
            firebase: window.firebase,
            bookingId,
            booking,
            newSlot,
            calendarSynced: true,
            googleCalendarEventId: moveResult.eventId || booking.googleCalendarEventId || null,
            meetingUrl: moveResult.meetingUrl || booking.meetingUrl || "",
            teacherEmail: state.contactSettings?.email || "",
        });
    } catch (error) {
        await rollbackCalendarMove(bookingId, booking, newSlot, moveResult);
        throw error;
    }
    await refreshTeacherCalendarAutomatically({ force: true });
    return moveResult;
}

async function findTeacherLessonConflict(slot, durationMinutes, excludeBookingId = null) {
    const booked = await getBookedSlotsMap(
        slot,
        slot + durationMinutes * 60000,
        bookingDeps()
    );
    const end = slot + durationMinutes * 60000;
    return Array.from(booked.values()).find((booking) => (
        booking.id !== excludeBookingId
        && slot < Number(booking.end || 0)
        && end > Number(booking.start || 0)
    )) || null;
}

function offerTeacherCalendarUndo(bookingId, previousSlot) {
    document.getElementById("teacherCalendarUndo")?.remove();
    const undo = document.createElement("div");
    undo.id = "teacherCalendarUndo";
    undo.className = "teacher-calendar-undo";
    undo.innerHTML = `
        <span>Lesson moved successfully.</span>
        <button type="button">Undo</button>
        <i aria-hidden="true"></i>
    `;
    document.body.appendChild(undo);
    const removeUndo = () => undo.remove();
    const timeoutId = window.setTimeout(removeUndo, 10000);
    undo.querySelector("button")?.addEventListener("click", async () => {
        window.clearTimeout(timeoutId);
        const currentBooking = state.bookingCache instanceof Map ? state.bookingCache.get(bookingId) : null;
        if (!currentBooking) {
            removeUndo();
            return;
        }
        try {
            undo.classList.add("is-working");
            await rescheduleTeacherBooking(bookingId, currentBooking, previousSlot);
            await refreshRuntimeBusyBlocks({ force: true });
            await refreshTeacherBookings();
            await renderBookingCalendar();
            setStatus(els.teacherBookingMsg, "Lesson move undone.", "success");
        } catch (error) {
            setStatus(els.teacherBookingMsg, error.message || "Could not undo the move.", "error");
        } finally {
            removeUndo();
        }
    });
}

function showTeacherBookingDetails(...args) { return teacherCalendarMod?.showTeacherBookingDetails(...args); }

function resetRescheduleModal() {
    state.rescheduleModal = {
        role: "",
        bookingId: "",
        booking: null,
        weekOffset: 0,
        selectedSlot: 0,
        allowCustom: false,
    };
    if (els.rescheduleGrid) els.rescheduleGrid.innerHTML = "";
    if (els.rescheduleMsg) setStatus(els.rescheduleMsg, "");
    if (els.rescheduleCustomDate) els.rescheduleCustomDate.value = "";
    if (els.rescheduleCustomTime) els.rescheduleCustomTime.value = "";
}

function closeRescheduleModal() {
    els.rescheduleModal?.classList.remove("modal--open");
    resetRescheduleModal();
}

function setRescheduleSelectedSlot(slotMs) {
    state.rescheduleModal.selectedSlot = Number(slotMs || 0);
    document.querySelectorAll("[data-reschedule-slot]").forEach((button) => {
        button.classList.toggle("is-selected", Number(button.dataset.rescheduleSlot || 0) === state.rescheduleModal.selectedSlot);
    });
    if (state.rescheduleModal.selectedSlot) {
        if (els.rescheduleCustomDate) els.rescheduleCustomDate.value = "";
        if (els.rescheduleCustomTime) els.rescheduleCustomTime.value = "";
    }
}

async function renderRescheduleModalSlots(...args) { return studentBookingsUiMod?.renderRescheduleModalSlots(...args); }

async function openRescheduleModal({ role, bookingId, booking = null, allowCustom = false }) {
    if (!bookingId) return;
    let resolvedBooking = booking;
    if (!resolvedBooking) {
        const snap = await window.db.collection("bookings").doc(bookingId).get();
        resolvedBooking = { id: snap.id, ...(snap.data() || {}) };
    }
    state.rescheduleModal = {
        role,
        bookingId,
        booking: resolvedBooking,
        weekOffset: 0,
        selectedSlot: 0,
        allowCustom,
    };
    if (els.rescheduleModalHint) {
        els.rescheduleModalHint.textContent = allowCustom
            ? "Teacher access: choose a suggested time or enter any free future date and time, including within 12 hours."
            : "Choose an available teacher time.";
    }
    if (els.rescheduleCustomFields) {
        els.rescheduleCustomFields.hidden = !allowCustom;
    }
    els.rescheduleModal?.classList.add("modal--open");
    await renderRescheduleModalSlots();
}

async function createCalendarEventForBooking(bookingId, booking, slot) {
    if (typeof window.createBookingViaAppsScript !== "function") {
        return { success: false, message: "Apps Script is not available." };
    }
    return window.createBookingViaAppsScript({
        bookingId,
        slot,
        durationMinutes: booking.durationMinutes || booking.slotMinutes || state.bookingSettings.slotMinutes || 50,
        timeZone: getTeacherTimezone(),
        teacherEmail: (state.contactSettings?.email || "").trim(),
        name: booking.name || "Student",
        email: booking.email || "",
        phone: booking.phone || "",
        notes: booking.notes || "",
        studentTimeZone: booking.studentTimeZone || getLocalTimezone(),
        studentLocale: booking.studentLocale || navigator.language || "",
    });
}

async function commitTeacherBookingWithClaims(bookingRef, bookingData, publicBookingData) {
    const claimRefs = getBookingSlotClaimIds(bookingData.slot, bookingData.durationMinutes)
        .map((id) => window.db.collection("bookingSlotClaims").doc(id));
    const entitlementRef = bookingData.studentUid ? window.db.collection("studentEntitlements").doc(bookingData.studentUid) : null;
    await window.db.runTransaction(async (transaction) => {
        const [claims, entitlementSnap] = await Promise.all([
            Promise.all(claimRefs.map((ref) => transaction.get(ref))),
            entitlementRef ? transaction.get(entitlementRef) : Promise.resolve(null),
        ]);
        if (claims.some((claim) => claim.exists && claim.data()?.bookingId !== bookingRef.id)) {
            throw new Error("That time overlaps another platform lesson.");
        }
        const entitlement = entitlementSnap?.exists ? (entitlementSnap.data() || {}) : {};
        if (bookingData.isFreeTrial !== true && entitlementRef) {
            const credits = Math.max(0, Number(entitlement.lessonCredits || 0));
            const reserved = Math.max(0, Number(entitlement.reservedLessonCredits || 0));
            if (entitlement.allowOverdraft !== true && credits - reserved < 1) throw new Error("This student has no available lesson credit. Enable overdraft booking first if intended.");
            transaction.set(entitlementRef, { reservedLessonCredits: reserved + 1, entitlementUpdatedAt: Date.now() }, { merge: true });
        }
        transaction.set(bookingRef, {
            ...bookingData,
            reservationStatus: bookingData.isFreeTrial === true ? "not-required" : "reserved",
            reservedAt: bookingData.createdAt || Date.now(),
        });
        transaction.set(window.db.collection("publicBookings").doc(bookingRef.id), publicBookingData);
        if (bookingData.source === "teacher") {
            const job = createNotificationJob({ bookingId: bookingRef.id, notificationType: "teacher-created", recipientType: "student", recipientEmail: bookingData.email || "", version: 0, createdAt: bookingData.createdAt, createdBy: "teacher" });
            transaction.set(window.db.collection("notificationJobs").doc(job.id), job);
            transaction.set(bookingRef, { notificationVersion: 0, studentNotificationStatus: job.state, studentNotificationAttempts: 0, studentNotificationLastError: job.lastError }, { merge: true });
        }
        claimRefs.forEach((ref) => transaction.set(ref, {
            bookingId: bookingRef.id, studentUid: bookingData.studentUid || "",
            slot: bookingData.slot, durationMinutes: bookingData.durationMinutes,
            status: "active", updatedAt: Date.now(),
        }));
    });
}

async function releaseBookingSlotClaims(bookingId, booking) {
    const ids = getBookingSlotClaimIds(booking.slot, booking.durationMinutes || booking.slotMinutes || 50);
    if (!ids.length) return;
    const batch = window.db.batch();
    ids.forEach((id) => batch.delete(window.db.collection("bookingSlotClaims").doc(id)));
    await batch.commit();
}

async function releaseTeacherCreatedReservation(booking) {
    if (!booking?.studentUid || booking.isFreeTrial === true) return;
    const ref = window.db.collection("studentEntitlements").doc(booking.studentUid);
    await window.db.runTransaction(async (transaction) => {
        const snap = await transaction.get(ref);
        if (!snap.exists) return;
        transaction.set(ref, {
            reservedLessonCredits: Math.max(0, Number(snap.data()?.reservedLessonCredits || 0) - 1),
            entitlementUpdatedAt: Date.now(),
        }, { merge: true });
    });
}

function getWeeklyRecurringSlot(slot, weekNumber, timezone) {
    const parts = getZonedParts(new Date(slot), timezone);
    const dateKey = `${parts.year}-${String(parts.month).padStart(2, "0")}-${String(parts.day).padStart(2, "0")}`;
    const recurringDateKey = addDaysToDateKey(dateKey, weekNumber * 7);
    const [year, month, day] = recurringDateKey.split("-").map(Number);
    return zonedDateTimeToUtcMs(timezone, year, month, day, parts.hour, parts.minute);
}

async function createWeeklyRecurringLessons(...args) { return teacherCalendarMod?.createWeeklyRecurringLessons(...args); }

async function createTeacherLessonForStudent(...args) { return teacherCalendarMod?.createTeacherLessonForStudent(...args); }

function getTeacherSchedulingStudents() {
    const byId = new Map();
    const students = Array.isArray(state.studentsCache) ? state.studentsCache : [];
    students.forEach((student) => {
        const id = student.id || student.uid || student.studentUid;
        if (id) byId.set(id, { ...student, id });
    });
    if (state.studentCache instanceof Map) {
        state.studentCache.forEach((student, id) => {
            byId.set(id, { ...(byId.get(id) || {}), ...student, id });
        });
    }
    return Array.from(byId.values()).sort((a, b) => (
        String(a.name || a.email || "").localeCompare(String(b.name || b.email || ""))
    ));
}

async function loadTeacherSchedulingStudents() {
    try {
        if (typeof refreshTeacherStudents === "function") {
            await refreshTeacherStudents();
        }
    } catch (err) {
        console.warn("Could not refresh teacher students list.", err);
    }
    let list = getTeacherSchedulingStudents();
    if (!list.length && window.db) {
        try {
            const snap = await window.db.collection("users").where("role", "==", "student").get();
            list = snap.docs
                .map((doc) => ({ id: doc.id, ...(doc.data() || {}) }))
                .sort((a, b) => String(a.name || a.email || "").localeCompare(String(b.name || b.email || "")));
        } catch (err) {
            console.warn("Could not load students directly for scheduling.", err);
        }
    }
    return list;
}

function openTeacherCalendarCreateModal(...args) { return teacherCalendarMod?.openTeacherCalendarCreateModal(...args); }

let currentClassroomBooking = null;
let classroomTimerInterval = null;
let classroomTimeRemaining = 50 * 60;
let classroomTimerRunning = false;
let wbCanvas = null;
let wbCtx = null;
let wbIsDrawing = false;
let wbCurrentColor = "#0f172a";
let wbCurrentTool = "pen"; // "pen", "highlighter", "eraser"
let wbUnsubscribe = null;

async function saveWhiteboardToCloud() {
    if (!wbCanvas || !currentClassroomBooking || !currentClassroomBooking.id || !window.db) return;
    try {
        const dataUrl = wbCanvas.toDataURL("image/png");
        await window.db.collection("bookings").doc(currentClassroomBooking.id).set({
            boardDataUrl: dataUrl,
            boardUpdatedAt: Date.now()
        }, { merge: true });
    } catch (e) {
        console.error("Failed to sync whiteboard:", e);
    }
}

async function recoverClassroomMeetingUrl(booking) {
    if (!booking?.id || !booking?.slot || typeof window.createBookingViaAppsScript !== "function") return "";
    const result = await window.createBookingViaAppsScript({
        bookingId: booking.id,
        slot: booking.slot,
        durationMinutes: booking.durationMinutes || booking.slotMinutes || state.bookingSettings?.slotMinutes || 50,
        timeZone: booking.timezone || state.bookingSettings?.timezone || getLocalTimezone(),
        name: booking.name || "",
        email: booking.email || "",
        phone: booking.phone || "",
        notes: booking.notes || "",
    });
    const meetingUrl = normalizeMeetingUrl(result?.meetingUrl);
    if (!result?.success || !meetingUrl) return "";
    if (window.db) {
        await window.db.collection("bookings").doc(booking.id).set({
            calendarSynced: true,
            googleCalendarEventId: result.eventId || booking.googleCalendarEventId || null,
            meetingUrl,
            updatedAt: Date.now(),
            history: window.firebase.firestore.FieldValue.arrayUnion({
                at: Date.now(),
                action: "meeting-link-recovered",
                by: "system",
            }),
        }, { merge: true });
    }
    booking.meetingUrl = meetingUrl;
    return meetingUrl;
}

async function openClassroomDirectly(booking, reservedTab = null) {
    const accessState = getLessonAccessState(booking?.slot);
    if (!accessState.canEnter) {
        reservedTab?.close();
        const message = accessState.reason === "too-early"
            ? `The classroom opens 15 minutes before the lesson. ${getLessonEntryLabel(accessState)}.`
            : "This lesson classroom is no longer available.";
        showAppToast(message, "warning");
        return;
    }
    let url = getClassroomMeetingUrl(booking);
    // Reserve the new tab while the click gesture is still active. The tab can
    // then be navigated safely after an async Firestore/Calendar lookup.
    const lessonTab = reservedTab || window.open("about:blank", "_blank");
    if (!lessonTab) {
        showAppToast("Your browser blocked the lesson tab. Allow pop-ups for this site, then click Join Lesson again.", "warning");
        return;
    }
    lessonTab.opener = null;
    if (!url) {
        setAppLoading(true, "Preparing your Google Meet room...");
        try {
            url = await recoverClassroomMeetingUrl(booking);
        } finally {
            setAppLoading(false);
        }
        if (!url) {
            lessonTab.close();
            showAppToast("The Google Meet room could not be prepared. Ask the teacher to sync this booking from the calendar settings.", "error");
            return;
        }
    }
    lessonTab.location.replace(url);
}

function closeClassroomModal() {
    const modal = document.getElementById("classroomModal");
    const container = document.getElementById("classroomVideoContainer");
    if (modal) modal.classList.remove("modal--open");
    if (container) container.innerHTML = "";
    if (classroomTimerInterval) clearInterval(classroomTimerInterval);
    classroomTimerRunning = false;
}

function autoStartClassroomTimer() {
    if (classroomTimerInterval) clearInterval(classroomTimerInterval);
    classroomTimeRemaining = 50 * 60;
    classroomTimerRunning = true;
    updateClassroomTimerDisplay();

    classroomTimerInterval = setInterval(() => {
        if (classroomTimeRemaining > 0) {
            classroomTimeRemaining -= 1;
            updateClassroomTimerDisplay();
        } else {
            clearInterval(classroomTimerInterval);
            classroomTimerRunning = false;
            handleAutomaticLessonCompletion();
        }
    }, 1000);
}

async function handleAutomaticLessonCompletion() {
    const badge = document.getElementById("classroomAutoStatusBadge");
    if (badge) {
        badge.textContent = "✅ Lesson Completed Automatically!";
        badge.style.background = "#059669";
        badge.style.color = "#ffffff";
    }

    if (currentClassroomBooking && currentClassroomBooking.id) {
        try {
            await markBookingCompleted(currentClassroomBooking.id, currentClassroomBooking);
            const statusMsg = document.getElementById("classroomStatusMsg");
            if (statusMsg) setStatus(statusMsg, "🎉 Lesson finished! Auto-marked completed and +1 hour added to profile stats.", "success");
        } catch (e) {
            console.error("Auto-completion error:", e);
        }
    }
}

function updateClassroomTimerDisplay() {
    const timerDisplay = document.getElementById("classroomTimerDisplay");
    if (!timerDisplay) return;
    const mins = Math.floor(classroomTimeRemaining / 60);
    const secs = classroomTimeRemaining % 60;
    timerDisplay.textContent = `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

function sendWhatsAppReminder(booking) {
    const phone = (booking.phone || state.contactSettings.whatsapp || "").replace(/[^\d+]/g, "");
    const studentName = booking.name || "Student";
    const lessonTime = booking.slot ? formatSlotTime(booking.slot) : "soon";
    const text = `Hello ${studentName}! 👋\nThis is a reminder for your Arabic lesson with Teacher Farouq Murtaja starting in 15 minutes at ${lessonTime}.\nInteractive Classroom Link:\n${window.location.origin}`;
    
    let url = "";
    if (phone && (phone.startsWith("+") || phone.length >= 9)) {
        url = `https://wa.me/${phone.replace("+", "")}?text=${encodeURIComponent(text)}`;
    } else {
        url = `https://wa.me/?text=${encodeURIComponent(text)}`;
    }
    window.open(url, "_blank", "noopener,noreferrer");
}

async function markBookingCompleted(bookingId, booking) {
    if (!window.db) return;
    const completedAt = Date.now();
    await window.db.collection("bookings").doc(bookingId).set({
        status: "completed",
        completedAt,
        consumeAfter: completedAt,
        consumptionDueAt: booking?.isFreeTrial === true ? null : completedAt,
        consumptionState: booking?.isFreeTrial === true ? "not-required" : "pending",
        updatedAt: completedAt
    }, { merge: true });

    await window.db.collection("publicBookings").doc(bookingId).set({
        status: "completed",
        updatedAt: completedAt
    }, { merge: true });

    // Auto-increment hours taught in profile settings
    const currentHoursText = state.profileSettings?.hoursTaught || "1,200+";
    const currentHoursNum = parseInt(currentHoursText.replace(/[^\d]/g, ""), 10) || 1200;
    const newHoursNum = currentHoursNum + 1;
    const hasPlus = currentHoursText.includes("+");
    const newHoursText = `${newHoursNum.toLocaleString()}${hasPlus ? "+" : ""}`;

    state.profileSettings.hoursTaught = newHoursText;
    saveLocalProfileSettings("teacher_profile_v1", state.profileSettings);
    await saveCloudProfileSettings(window.db, state.profileSettings);
    renderProfileUi();
    await reconcileStudentBalances();
}

function wireStudentActions(...args) { return studentActionsMod?.wireStudentActions(...args); }

function renderTeacherDays() {
    if (!els.teacherDaysGrid) return;
    els.teacherDaysGrid.innerHTML = "";
    DAY_KEYS.forEach((day) => {
        const item = state.bookingSettings.days[day] || { enabled: false, start: "09:00", end: "17:00" };
        const row = document.createElement("div");
        row.className = "day-row";
        row.innerHTML = `
            <div class="day-row__label">${day}</div>
            <label><input type="checkbox" data-day-enabled="${day}" ${item.enabled ? "checked" : ""} /> Enabled</label>
            <input type="time" data-day-start="${day}" value="${escapeHtml(item.start || "09:00")}" />
            <input type="time" data-day-end="${day}" value="${escapeHtml(item.end || "17:00")}" />
        `;
        els.teacherDaysGrid.appendChild(row);
    });
}

function syncTeacherFormFields() {
    syncTeacherTimezoneUi();
    if (els.teacherSlotMinutes) els.teacherSlotMinutes.value = String(state.bookingSettings.slotMinutes || 50);
    if (els.teacherBreakMinutes) els.teacherBreakMinutes.value = String(state.bookingSettings.breakMinutes || 10);
    if (els.teacherWhatsapp) els.teacherWhatsapp.value = state.contactSettings.whatsapp || "";
    if (els.teacherContactEmail) els.teacherContactEmail.value = state.contactSettings.email || "";
    if (els.teacherClassroomMeetingUrl) els.teacherClassroomMeetingUrl.value = state.contactSettings.classroomMeetingUrl || "";
    if (els.teacherRevenueTotalInput) els.teacherRevenueTotalInput.value = Number(state.teacherRevenueTotal || 0).toFixed(2);
    const offers = state.bookingSettings.courseOffers || {};
    if (els.courseAccessPrice) els.courseAccessPrice.value = String(offers.courseAccessPrice ?? "");
    if (els.courseAccessUnits) els.courseAccessUnits.value = String(offers.courseAccessUnits ?? 15);
    if (els.freeTrialLessons) els.freeTrialLessons.value = String(offers.freeTrialLessons ?? 1);
    if (els.paypalPaymentLink) els.paypalPaymentLink.value = String(offers.paypalPaymentLink ?? "");
    if (els.paypalReminder) {
        els.paypalReminder.value = offers.paypalReminder ||
            "Just a quick reminder: when you choose to pay through PayPal, please choose Goods and Services. Choosing another option may affect my PayPal account.";
    }
    renderTeacherDays();
    renderExceptions();
    renderTeacherPackagesUi();

    const lastSync = state.bookingSettings?.lastGoogleSync;
    if (lastSync && els.googleSyncIndicator && els.googleSyncTime) {
        try {
            const date = new Date(lastSync);
            const formatted = date.toLocaleString([], {
                dateStyle: "medium",
                timeStyle: "short",
                timeZone: state.bookingSettings.timezone || getTeacherTimezone()
            });
            els.googleSyncTime.textContent = formatted;
            els.googleSyncIndicator.style.display = "inline-flex";
        } catch (e) {
            console.error("Error formatting google last sync time:", e);
            els.googleSyncIndicator.style.display = "none";
        }
    } else if (els.googleSyncIndicator) {
        els.googleSyncIndicator.style.display = "none";
    }
}

function getExceptionEndMs(item, timezone) {
    const [year, month, day] = String(item?.date || "").split("-").map(Number);
    const [endHour, endMinute] = String(item?.end || "").split(":").map(Number);
    if (![year, month, day, endHour, endMinute].every(Number.isFinite)) return NaN;

    const [startHour, startMinute] = String(item?.start || "").split(":").map(Number);
    const crossesMidnight = [startHour, startMinute].every(Number.isFinite)
        && endHour * 60 + endMinute <= startHour * 60 + startMinute;
    const endDate = crossesMidnight ? addDaysToDateKey(item.date, 1) : item.date;
    const [endYear, endMonth, endDay] = endDate.split("-").map(Number);
    return zonedDateTimeToUtcMs(timezone, endYear, endMonth, endDay, endHour, endMinute);
}

function renderExceptions() {
    if (!els.exceptionList) return;
    const now = Date.now();
    const timezone = getTeacherTimezone();
    const exceptions = (Array.isArray(state.bookingSettings.exceptions)
        ? state.bookingSettings.exceptions
        : [])
        .map((item, originalIndex) => ({ item, originalIndex }))
        .filter(({ item }) => {
            if (!item?.date || !item?.end) return true;
            const endMs = getExceptionEndMs(item, timezone);
            return !Number.isFinite(endMs) || endMs > now;
        });
    exceptions.sort((a, b) => `${a.item.date} ${a.item.start}`.localeCompare(`${b.item.date} ${b.item.start}`));

    if (!exceptions.length) {
        els.exceptionList.innerHTML = `<div class="empty-state">No busy blocks yet.</div>`;
        return;
    }

    els.exceptionList.innerHTML = exceptions.map(({ item, originalIndex }) => `
        <div class="exception-item">
            <div><strong>${escapeHtml(item.date || "")}</strong> ${escapeHtml(item.start || "")} - ${escapeHtml(item.end || "")}</div>
            <div class="small-note">${escapeHtml(item.note || "Busy")}</div>
            <div class="action-row">
                <button type="button" class="btn btn--ghost btn--small" data-remove-exception="${originalIndex}">Remove</button>
            </div>
        </div>
    `).join("");

    els.exceptionList.querySelectorAll("[data-remove-exception]").forEach((button) => {
        button.addEventListener("click", async () => {
            await withButtonLoading(button, "Removing...", async () => {
                const index = Number(button.getAttribute("data-remove-exception"));
                if (!Number.isInteger(index)) return;
                state.bookingSettings.exceptions.splice(index, 1);
                await saveTeacherSettings();
                renderExceptions();
                await renderBookingCalendar();
            });
        });
    });
}

function removeExpiredExceptions() {
    const exceptions = Array.isArray(state.bookingSettings.exceptions)
        ? state.bookingSettings.exceptions
        : [];
    const now = Date.now();
    const timezone = getTeacherTimezone();
    const active = exceptions.filter((item) => {
        if (!item?.date || !item?.end) return true;
        const endMs = getExceptionEndMs(item, timezone);
        return !Number.isFinite(endMs) || endMs > now;
    });
    const removedCount = exceptions.length - active.length;
    if (removedCount) state.bookingSettings.exceptions = active;
    return removedCount;
}

async function removeImportedCalendarExceptions() {
    const exceptions = Array.isArray(state.bookingSettings.exceptions) ? state.bookingSettings.exceptions : [];
    const manualOnly = exceptions.filter((item) => {
        const source = String(item?.source || "").toLowerCase();
        return source !== "googlecalendar" && !String(item?.sourceEventId || "").trim();
    });
    if (manualOnly.length === exceptions.length) return 0;
    state.bookingSettings.exceptions = manualOnly;
    await saveTeacherSettings();
    renderExceptions();
    return exceptions.length - manualOnly.length;
}

async function saveBookingSettingsPublicMirror() {
    const publicCourseOffers = {
        ...(state.bookingSettings.courseOffers || {}),
        packages: Array.isArray(state.bookingSettings.courseOffers?.packages)
            ? state.bookingSettings.courseOffers.packages.map((pkg, index) => ({
                id: String(pkg.id || `pkg-${index + 1}`),
                lessons: Math.max(1, Number.parseInt(pkg.lessons || "1", 10) || 1),
                price: Math.max(0.01, Number.parseFloat(pkg.price || "10") || 10),
                badge: String(pkg.badge || "").slice(0, 60),
                popular: pkg.popular === true,
            }))
            : [],
    };
    await window.db.collection("bookingSettings").doc("primary").set({
        timezone: state.bookingSettings.timezone,
        slotMinutes: state.bookingSettings.slotMinutes,
        breakMinutes: state.bookingSettings.breakMinutes,
        totalSlotMinutes: state.bookingSettings.totalSlotMinutes,
        days: state.bookingSettings.days,
        exceptions: state.bookingSettings.exceptions,
        courseOffers: publicCourseOffers,
        updatedAt: Date.now(),
    }, { merge: true });
}

async function saveContactPublicMirror() {
    await window.db.collection("bookingSettings").doc("primary").set({
        whatsapp: state.contactSettings.whatsapp || "",
        contactEmail: state.contactSettings.email || "",
        classroomMeetingUrl: state.contactSettings.classroomMeetingUrl || "",
        updatedAt: Date.now(),
    }, { merge: true });
}

async function saveTeacherSettings() {
    state.bookingSettings = ensureBookingSettingsShape(state.bookingSettings);
    window.bookingSettings = state.bookingSettings;
    await saveBookingSettingsToCloud(window.db, state.bookingSettings);
    await saveBookingSettingsPublicMirror();
}

async function saveCourseOffers() {
    const rawPayPalLink = (els.paypalPaymentLink?.value || "").trim();
    const paypalPaymentLink = normalizePayPalLink(rawPayPalLink);
    if (rawPayPalLink && !paypalPaymentLink) {
        throw new Error("Use a secure https://paypal.com or https://paypal.me payment link.");
    }
    state.bookingSettings.courseOffers = {
        ...state.bookingSettings.courseOffers,
        courseAccessPrice: toMoneyValue(els.courseAccessPrice?.value),
        courseAccessUnits: Math.max(1, Number.parseInt(els.courseAccessUnits?.value || "15", 10) || 15),
        freeTrialLessons: Math.max(0, Number.parseInt(els.freeTrialLessons?.value || "1", 10) || 0),
        paypalPaymentLink: paypalPaymentLink.slice(0, 500),
        paypalReminder: (els.paypalReminder?.value || "").trim().slice(0, 500),
        updatedAt: Date.now(),
    };
    await saveTeacherSettings();
    updateStudentOfferUi();
    setStatus(els.courseOffersMsg, "Course offers saved.", "success");
}

function renderTeacherPackagesUi() {
    if (!els.teacherPackagesContainer) return;
    const offers = state.bookingSettings.courseOffers || {};
    const pkgs = offers.packages || [];
    els.teacherPackagesContainer.innerHTML = "";

    if (pkgs.length === 0) {
        els.teacherPackagesContainer.innerHTML = `<div class="small-note" style="text-align: center; padding: 10px; color: var(--muted);">No packages defined. Click 'Add New Package' to get started.</div>`;
        return;
    }

    pkgs.forEach((p, idx) => {
        const row = document.createElement("div");
        row.className = "package-row";
        row.dataset.id = p.id || `pkg-${idx}-${Date.now()}`;
        row.style.cssText = "display: flex; gap: 10px; align-items: center; background: var(--bg-soft); padding: 8px 12px; border: 1px solid var(--line); border-radius: var(--radius-md); margin-bottom: 8px; flex-wrap: wrap;";
        row.innerHTML = `
            <div style="flex: 2; min-width: 140px;">
                <span style="font-size: 0.75rem; color: var(--muted); display: block; margin-bottom: 2px;">Badge / Discount Label</span>
                <input type="text" class="package-badge-input" value="${escapeHtml(p.badge || "")}" placeholder="e.g. Save 7%" style="width: 100%; padding: 4px 8px; font-size: 0.85rem;" />
            </div>
            <div style="flex: 1; min-width: 70px;">
                <span style="font-size: 0.75rem; color: var(--muted); display: block; margin-bottom: 2px;">Lessons</span>
                <input type="number" class="package-lessons-input" value="${p.lessons || 1}" min="1" step="1" required style="width: 100%; padding: 4px 8px; font-size: 0.85rem;" />
            </div>
            <div style="flex: 1; min-width: 80px;">
                <span style="font-size: 0.75rem; color: var(--muted); display: block; margin-bottom: 2px;">Price (USD)</span>
                <input type="number" class="package-price-input" value="${p.price || 15}" min="0.01" step="0.01" required style="width: 100%; padding: 4px 8px; font-size: 0.85rem;" />
            </div>
            <div style="display: flex; flex-direction: column; align-items: center; justify-content: center; width: 50px; min-width: 50px;">
                <span style="font-size: 0.75rem; color: var(--muted); display: block; margin-bottom: 2px; text-align: center;">Popular</span>
                <input type="radio" name="popular_package" class="package-popular-input" ${p.popular ? "checked" : ""} style="cursor: pointer; transform: scale(1.1);" />
            </div>
            <div style="margin-top: 15px;">
                <button type="button" class="btn btn--danger package-delete-btn" style="padding: 4px 8px; font-size: 0.8rem; background: #ef4444; color: #fff; border: none; border-radius: 4px; cursor: pointer;">Delete</button>
            </div>
        `;

        row.querySelector(".package-delete-btn")?.addEventListener("click", () => {
            row.remove();
        });

        els.teacherPackagesContainer.appendChild(row);
    });
}

function gatherPackagesFromUi() {
    if (!els.teacherPackagesContainer) return [];
    const rows = els.teacherPackagesContainer.querySelectorAll(".package-row");
    const pkgs = [];
    rows.forEach(row => {
        const id = row.dataset.id;
        const badgeInput = row.querySelector(".package-badge-input");
        const lessonsInput = row.querySelector(".package-lessons-input");
        const priceInput = row.querySelector(".package-price-input");
        const popularInput = row.querySelector(".package-popular-input");

        const badge = (badgeInput?.value || "").trim();
        const lessons = Math.max(1, Number.parseInt(lessonsInput?.value || "1", 10) || 1);
        const price = Number.parseFloat(priceInput?.value || "0");
        if (!(price > 0)) return;
        const popular = popularInput ? popularInput.checked : false;

        pkgs.push({ id, badge, lessons, price, popular });
    });
    return pkgs;
}

async function saveTeacherPackages() {
    const gatheredPackages = gatherPackagesFromUi();
    const pkgs = gatheredPackages;
    if (pkgs.length > 0) {
        const popularCount = pkgs.filter(p => p.popular).length;
        if (popularCount === 0) {
            pkgs[0].popular = true;
        } else if (popularCount > 1) {
            let found = false;
            pkgs.forEach(p => {
                if (p.popular) {
                    if (!found) found = true;
                    else p.popular = false;
                }
            });
        }
    }
    state.bookingSettings.courseOffers.packages = pkgs;
    await saveTeacherSettings();
    await loadPublicSettings({ force: true });
    updateStudentOfferUi();
    renderTeacherPackagesUi();
}

async function saveTeacherContactSettings() {
    await saveContactSettingsToCloud(window.db, window.firebase, state.contactSettings);
    await saveContactPublicMirror();
}

let publicBookingPrivacyMigrationDone = false;

async function refreshTeacherDashboard() {
    if (!state.teacherUser || state.teacherRole !== "teacher") return;
    const teacherSnap = await window.db.collection("teachers").doc(state.teacherUser.uid).get();
    const teacherData = teacherSnap.exists ? (teacherSnap.data() || {}) : {};
    state.teacherCalendarStatistics = teacherData.calendarStatistics || state.teacherCalendarStatistics || {};
    state.teacherRevenueTotal = Number.isFinite(Number(teacherData.revenueTotal))
        ? Number(teacherData.revenueTotal)
        : 210;
    state.bookingSettings = ensureBookingSettingsShape({
        ...getDefaultBookingSettings(""),
        ...(teacherData.bookingSettings || {}),
    });
    state.contactSettings = {
        ...createInitialContactSettings(),
        ...(teacherData.contactSettings || {}),
    };
    window.bookingSettings = state.bookingSettings;
    const autoTimezoneChanged = await syncAutoTeacherTimezoneIfNeeded({ persist: false });
    const removedExpired = removeExpiredExceptions();
    if (autoTimezoneChanged || removedExpired > 0) {
        await saveTeacherSettings();
    }
    await refreshRuntimeBusyBlocks({ force: autoTimezoneChanged });
    syncTeacherFormFields();
    await refreshTeacherBookings();
    await refreshGoogleCalendarStatus();
    await renderBookingCalendar();
    updateTeacherOverviewStats();
}

function switchTeacherTab(tabId) {
    if (!tabId) return;
    const teacherDash = document.getElementById("teacherDashboard");
    if (!teacherDash) return;

    const tabBtns = teacherDash.querySelectorAll(".teacher-nav-tabs .teacher-tab-btn");
    const tabPanels = teacherDash.querySelectorAll(".teacher-tab-content");

    tabBtns.forEach((btn) => {
        const isActive = btn.dataset.teacherTab === tabId;
        btn.classList.toggle("is-active", isActive);
        btn.setAttribute("aria-selected", isActive ? "true" : "false");
    });

    tabPanels.forEach((panel) => {
        const isActive = panel.id === tabId;
        panel.classList.toggle("is-active", isActive);
        if (isActive) {
            panel.removeAttribute("hidden");
        } else {
            panel.setAttribute("hidden", "hidden");
        }
    });

    state.activeTeacherTab = tabId;
    if (tabId === "tab-schedule") {
        refreshTeacherCalendarAutomatically({ force: true }).catch(console.error);
    }
    if (tabId === "tab-students" && Date.now() - state.teacherStudentsLastRefreshAt >= 30000) {
        refreshTeacherStudents().catch((error) => console.warn("Could not refresh students.", error));
    }
    if (tabId === "tab-analytics") {
        openTeacherAnalyticsTab().catch((error) => console.warn("Could not load analytics tab.", error));
    }
    if (tabId === "tab-reviews") {
        refreshTeacherLessonFeedback().catch((error) => console.warn("Could not refresh lesson feedback.", error));
    }
}


function renderTeacherUpcomingLessonBanner(...args) { return teacherCalendarMod?.renderTeacherUpcomingLessonBanner(...args); }

function updateTeacherOverviewStats() {
    const teacherNameEl = document.getElementById("dashTeacherName");
    const activeStudentsEl = document.getElementById("dashActiveStudentsVal");
    const upcomingBookingsEl = document.getElementById("dashUpcomingBookingsVal");
    const hoursTaughtEl = document.getElementById("dashHoursTaughtVal");
    const ratingEl = document.getElementById("dashRatingVal");

    if (teacherNameEl) {
        teacherNameEl.textContent = state.profileSettings?.teacherName || state.teacherUser?.displayName || "Farouq";
    }

    const bookingsList = state.bookingCache instanceof Map 
        ? Array.from(state.bookingCache.values()) 
        : (Array.isArray(state.bookingCache) ? state.bookingCache : []);

    const now = Date.now();
    const manualStudentCount = state.profileSettings?.studentsCountManual === true
        ? String(state.profileSettings?.studentsCount || "").trim()
        : "";
    const displayedStudentCount = manualStudentCount || getActiveStudentCount().toLocaleString();

    // Active students combines current accounts with unique taught students
    // retained by the existing Preply/platform synchronization history.
    if (activeStudentsEl) {
        activeStudentsEl.textContent = displayedStudentCount;
    }

    // 2. Calculate Upcoming Bookings
    if (upcomingBookingsEl) {
        const upcomingCount = bookingsList.filter(b => (b.status || "confirmed") !== "canceled" && !isLessonHistorical(b, now)).length;
        upcomingBookingsEl.textContent = upcomingCount;
    }

    if (hoursTaughtEl) {
        const baseStr = state.profileSettings?.hoursTaught || "1,200+";
        const parsedBase = parseInt(String(baseStr).replace(/[^0-9]/g, ""), 10);
        const totalLessons = Number.isFinite(parsedBase) ? parsedBase : 1200;
        hoursTaughtEl.textContent = `${totalLessons.toLocaleString()}+`;
    }

    // 4. Calculate Average Rating
    if (ratingEl) {
        if (Array.isArray(state.reviews) && state.reviews.length > 0) {
            const sum = state.reviews.reduce((acc, r) => acc + (Number(r.rating) || 5), 0);
            const avg = (sum / state.reviews.length).toFixed(1);
            ratingEl.textContent = avg;
        } else {
            ratingEl.textContent = "5.0";
        }
    }

    // 5. Show cumulative payments received, independent from remaining lesson credit.
    const dashTotalBalanceEl = document.getElementById("dashTotalStudentBalanceVal");
    const headTotalBalanceEl = document.getElementById("teacherTotalStudentBalanceHead");
    const headTotalStudentsEl = document.getElementById("teacherTotalStudentsCount");

    const studentList = Array.isArray(state.studentsCache) && state.studentsCache.length > 0
        ? state.studentsCache
        : Array.from(state.studentCache.values());

    const formattedTotalBalance = formatMoney(Number(state.teacherRevenueTotal ?? 210));

    if (dashTotalBalanceEl) {
        dashTotalBalanceEl.textContent = formattedTotalBalance;
    }
    if (headTotalBalanceEl) {
        headTotalBalanceEl.textContent = formattedTotalBalance;
    }
    if (headTotalStudentsEl) {
        headTotalStudentsEl.textContent = manualStudentCount || String(studentList.length || 0);
    }

    renderTeacherUpcomingLessonBanner();
    updateSystemSyncStatusIndicator();
}

function parseProfileCounter(value, fallback = 0) {
    const parsed = Number.parseInt(String(value || "").replace(/[^\d]/g, ""), 10);
    return Number.isFinite(parsed) ? parsed : fallback;
}

function getActiveStudentCount(students = state.studentsCache, statistics = state.teacherCalendarStatistics) {
    const registered = Array.isArray(students) ? students : [];
    const registeredAliases = new Set();
    registered.forEach((student) => [student.id, student.uid, student.email, student.name].forEach((value) => {
        const key = String(value || "").trim().toLowerCase();
        if (key) registeredAliases.add(key);
    }));
    const taught = new Set([
        ...(Array.isArray(statistics?.knownStudentKeys) ? statistics.knownStudentKeys : []),
        ...(Array.isArray(statistics?.knownPlatformStudentKeys) ? statistics.knownPlatformStudentKeys : []),
    ].map((value) => String(value || "").trim().toLowerCase()).filter(Boolean));
    let externalTaught = 0;
    taught.forEach((key) => { if (!registeredAliases.has(key)) externalTaught += 1; });
    return registered.length + externalTaught;
}

async function syncPublicStudentCounts(students = state.studentsCache) {
    const registeredCount = Array.isArray(students) ? students.length : 0;
    const activeCount = getActiveStudentCount(students);
    const currentRegistered = parseProfileCounter(state.profileSettings?.registeredStudentsCount, -1);
    const currentActive = parseProfileCounter(state.profileSettings?.activeStudentsCount ?? state.profileSettings?.studentsCount, -1);
    if (currentRegistered === registeredCount && currentActive === activeCount) return false;
    const profilePatch = { registeredStudentsCount: String(registeredCount), activeStudentsCount: String(activeCount) };
    if (state.profileSettings?.studentsCountManual !== true) profilePatch.studentsCount = String(activeCount);
    state.profileSettings = { ...state.profileSettings, ...profilePatch };
    await window.db.collection("teacherProfile").doc("primary").set({
        ...profilePatch, studentCountsUpdatedAt: Date.now(),
    }, { merge: true });
    saveLocalProfileSettings("teacher_profile_v1", state.profileSettings);
    renderProfileUi();
    return true;
}

function renderPreplyStatisticsSummary(statistics = {}) {
    if (!els.preplyStatsSummary) return;
    const initialized = statistics.initialized === true;
    els.preplyStatsSummary.hidden = false;
    els.preplyStatsSummary.innerHTML = initialized
        ? `
            <strong>Preply automatic statistics active</strong>
            <span>${Number(statistics.processedEventIds?.length || 0)} completed calendar lessons tracked</span>
            <span>${Number(statistics.knownStudentKeys?.length || 0)} unique calendar students recognized</span>
            <span>${Number(statistics.processedPlatformBookingIds?.length || 0)} completed platform lessons tracked</span>
            <span>${Number(statistics.knownPlatformStudentKeys?.length || 0)} unique platform students recognized</span>
            <small>Last sync: ${statistics.lastSyncedAt ? escapeHtml(new Date(statistics.lastSyncedAt).toLocaleString()) : "Not synced yet"}</small>
        `
        : `
            <strong>Preply statistics are not initialized</strong>
            <span>The first sync records existing events as the baseline without increasing your public totals.</span>
        `;
}

async function syncPreplyStatistics(...args) { return teacherCalendarMod?.syncPreplyStatistics(...args); }

async function syncPlatformStatistics(...args) { return teacherCalendarMod?.syncPlatformStatistics(...args); }

function stopPreplyStatisticsAutoSync() {
    if (!state.preplyStatisticsSyncTimer) return;
    window.clearInterval(state.preplyStatisticsSyncTimer);
    state.preplyStatisticsSyncTimer = null;
}

function startPreplyStatisticsAutoSync() {
    stopPreplyStatisticsAutoSync();
    if (!state.teacherUser || state.teacherRole !== "teacher") return;
    state.preplyStatisticsSyncTimer = window.setInterval(() => {
        if (document.hidden || !state.teacherUser || state.teacherRole !== "teacher") return;
        syncPreplyStatistics().catch((error) => {
            console.warn("Automatic Preply statistics sync failed.", error);
        });
    }, 24 * 60 * 60 * 1000);
}

function updateSystemSyncStatusIndicator(...args) { return teacherCalendarMod?.updateSystemSyncStatusIndicator(...args); }

if (typeof window !== "undefined") {
    window.addEventListener("online", updateSystemSyncStatusIndicator);
    window.addEventListener("offline", updateSystemSyncStatusIndicator);

    document.addEventListener("DOMContentLoaded", () => {
        document.getElementById("teacherSystemStatusBadge")?.addEventListener("click", async () => {
            const textEl = document.getElementById("teacherStatusText");
            const dotEl = document.getElementById("teacherStatusDot");
            if (textEl && dotEl) {
                textEl.textContent = "🔄 Checking Connection & Sync...";
                dotEl.style.background = "#3b82f6";
            }
            try {
                await refreshRuntimeBusyBlocks({ force: true });
            } catch (err) {
                console.error("Manual sync check failed:", err);
            }
            updateSystemSyncStatusIndicator();
        });
    });
}

async function refreshTeacherBookings({ reconcileBalances = false, bookingSnapshot = null } = {}) {
    const balanceResult = reconcileBalances
        ? await reconcileStudentBalances()
        : { chargedCount: 0, missingPriceCount: 0 };
    if (balanceResult.chargedCount && els.teacherStudentsMsg) {
        setStatus(els.teacherStudentsMsg, `Deducted ${balanceResult.chargedCount} due lesson charge${balanceResult.chargedCount === 1 ? "" : "s"}.`, "success");
        await refreshTeacherStudents();
    } else if (balanceResult.missingPriceCount) {
        console.warn("A legacy due lesson has no historical price snapshot. No amount was guessed or deducted; review it in View Lessons.");
    }
    state.bookingCache = await renderTeacherBookings({
        db: window.db,
        teacherBookingList: els.teacherBookingList,
        bookingCache: state.bookingCache,
        escapeHtml,
        formatSlotTime,
        snapshot: bookingSnapshot,
    });
    await syncPlatformStatistics().catch((error) => {
        console.warn("Automatic platform statistics sync failed.", error);
    });
    renderTeacherWeekCalendar();
}

function renderTeacherWeekCalendar(...args) { return teacherCalendarMod?.renderTeacherWeekCalendar(...args); }

function clearTeacherCalendarDropPreview() {
    document.querySelectorAll(".teacher-calendar-day-column.is-drop-target").forEach((column) => {
        column.classList.remove("is-drop-target");
    });
    document.querySelectorAll(".teacher-calendar-drop-preview").forEach((preview) => preview.remove());
}

function getTeacherCalendarDropDetails(column, clientY, booking) {
    const dateKey = column?.dataset.calendarDate || "";
    const startHour = Number(column?.dataset.calendarStartHour || 0);
    const endHour = Number(column?.dataset.calendarEndHour || 24);
    const rect = column?.getBoundingClientRect();
    if (!dateKey || !rect) return null;
    const durationMinutes = Number(
        booking?.durationMinutes
        || booking?.slotMinutes
        || state.bookingSettings?.slotMinutes
        || 50
    );
    const rawMinutes = startHour * 60 + (clientY - rect.top);
    const snappedMinutes = Math.round(rawMinutes / 30) * 30;
    const latestStart = endHour * 60 - durationMinutes;
    const localMinutes = Math.max(startHour * 60, Math.min(latestStart, snappedMinutes));
    const [year, month, day] = dateKey.split("-").map(Number);
    const timezone = state.bookingSettings?.timezone || getTeacherTimezone();
    const slot = zonedDateTimeToUtcMs(
        timezone,
        year,
        month,
        day,
        Math.floor(localMinutes / 60),
        localMinutes % 60
    );
    return {
        slot,
        top: localMinutes - startHour * 60,
        height: Math.max(28, durationMinutes),
        durationMinutes,
    };
}

function showTeacherCalendarDropPreview(column, details) {
    clearTeacherCalendarDropPreview();
    if (!column || !details) return;
    column.classList.add("is-drop-target");
    const preview = document.createElement("div");
    preview.className = "teacher-calendar-drop-preview";
    preview.style.top = `${details.top}px`;
    preview.style.height = `${details.height}px`;
    preview.textContent = new Date(details.slot).toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit",
        timeZone: state.bookingSettings?.timezone || getTeacherTimezone(),
    });
    column.appendChild(preview);
}

function showTeacherCalendarSelectionPreview(column, details, label = "New lesson") {
    document.querySelectorAll(".teacher-calendar-selection-preview").forEach((preview) => preview.remove());
    if (!column || !details) return;
    const preview = document.createElement("div");
    preview.className = "teacher-calendar-selection-preview";
    preview.style.top = `${details.top}px`;
    preview.style.height = `${Math.max(28, details.height)}px`;
    preview.innerHTML = `<span>${escapeHtml(label)}</span><strong>${escapeHtml(new Date(details.slot).toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit",
        timeZone: state.bookingSettings?.timezone || getTeacherTimezone(),
    }))}</strong>`;
    column.appendChild(preview);
    return preview;
}

function clearTeacherCalendarSelectionPreview() {
    document.querySelectorAll(".teacher-calendar-selection-preview").forEach((preview) => preview.remove());
}

async function commitTeacherCalendarMove(dragState, newSlot) {
    if (!dragState?.bookingId || !dragState.booking || !newSlot) return;
    if (newSlot === Number(dragState.booking.slot || 0)) return;
    if (newSlot <= Date.now()) {
        setStatus(els.teacherBookingMsg, "Choose a future time.", "error");
        renderTeacherWeekCalendar();
        return;
    }
    try {
        setAppLoading(true, "Moving lesson...");
        const previousSlot = Number(dragState.booking.slot || 0);
        await rescheduleTeacherBooking(dragState.bookingId, dragState.booking, newSlot);
        await refreshRuntimeBusyBlocks({ force: true });
        await refreshTeacherBookings();
        await renderBookingCalendar();
        setStatus(els.teacherBookingMsg, "Lesson moved. The student schedule and Google Calendar are updated.", "success");
        offerTeacherCalendarUndo(dragState.bookingId, previousSlot);
    } catch (error) {
        renderTeacherWeekCalendar();
        setStatus(els.teacherBookingMsg, error.message || "Could not move the lesson.", "error");
    } finally {
        state.teacherCalendarDrag = {
            ...dragState,
            endedAt: Date.now(),
        };
        setAppLoading(false);
    }
}

function startBalanceReconcileAutoRefresh() {
    // The durable Apps Script trigger owns lesson consumption. Re-running it
    // from every open teacher browser caused duplicate reads and quota spikes.
    stopBalanceReconcileAutoRefresh();
}

function stopBalanceReconcileAutoRefresh() {
    if (!state.balanceReconcileTimer) return;
    window.clearInterval(state.balanceReconcileTimer);
    state.balanceReconcileTimer = null;
}

function updateAvatarPreview(url) {
    const container = document.getElementById("avatarPreviewContainer");
    const img = document.getElementById("avatarPreviewImg");
    if (!container || !img) return;
    const cleanUrl = (url || "").trim();
    if (cleanUrl && (cleanUrl.startsWith("http") || cleanUrl.startsWith("data:image"))) {
        img.src = cleanUrl;
        container.style.display = "flex";
    } else {
        container.style.display = "none";
        img.removeAttribute("src");
    }
}

function getClassroomMeetingUrl(booking) {
    const bookingUrl = normalizeMeetingUrl(booking?.meetingUrl);
    if (bookingUrl) return bookingUrl;
    const configuredUrl = normalizeMeetingUrl(state.contactSettings?.classroomMeetingUrl);
    if (configuredUrl) return configuredUrl;
    return "";
}

function renderProfileUi() {
    const p = state.profileSettings || createInitialProfileSettings();
    if (els.preplyTeacherName) els.preplyTeacherName.textContent = p.name || "Farouq Murtaja";
    if (els.preplyArabicName) els.preplyArabicName.textContent = "";
    if (els.preplyTeacherHeadline) els.preplyTeacherHeadline.textContent = p.headline || "";
    if (els.preplyHoursBadge) els.preplyHoursBadge.textContent = p.hoursTaught || "1,200+";
    if (els.preplyStudentsBadge) {
        els.preplyStudentsBadge.textContent = p.studentsCountManual === true
            ? (p.studentsCount || "0")
            : (p.activeStudentsCount ?? p.studentsCount ?? "0");
    }
    if (els.preplyQuoteArabic) els.preplyQuoteArabic.textContent = p.quoteArabic ? `"${p.quoteArabic.replace(/^["'«»]|["'«»]$/g, '')}"` : "";
    if (els.preplyBioText) {
        els.preplyBioText.innerHTML = escapeHtml(p.bioText || "").replace(/\n/g, "<br>");
        
        // Reset collapsible state to collapsed by default
        els.preplyBioText.style.maxHeight = "180px";
        if (els.preplyBioToggleText) els.preplyBioToggleText.textContent = "Read more";
        if (els.preplyBioToggleChevron) els.preplyBioToggleChevron.style.transform = "rotate(0deg)";
        if (els.bioFadeOverlay) {
            els.bioFadeOverlay.style.opacity = "1";
            els.bioFadeOverlay.style.display = "block";
        }
        
        // Measure after a small delay to let browser calculate rendering sizes
        setTimeout(() => {
            const isCollapsible = els.preplyBioText.scrollHeight > 185;
            if (els.preplyBioToggleBtn) {
                els.preplyBioToggleBtn.style.display = isCollapsible ? "inline-flex" : "none";
            }
            if (els.bioFadeOverlay) {
                els.bioFadeOverlay.style.display = isCollapsible ? "block" : "none";
            }
        }, 50);
    }
    if (els.preplyRateDisplay) {
        const rateDisplay = String(p.rateText || "").trim();
        els.preplyRateDisplay.textContent = rateDisplay
            ? (/^regular rate\s*:/i.test(rateDisplay) ? rateDisplay : `Regular rate: ${rateDisplay}`)
            : "Rate set by teacher";
    }

    if (els.preplyAvatarContainer) {
        const avatarStr = (p.avatarUrl || "").trim();
        if (avatarStr && (avatarStr.startsWith("http") || avatarStr.startsWith("data:image"))) {
            els.preplyAvatarContainer.innerHTML = `
                <img src="${escapeHtml(avatarStr)}" alt="Teacher Avatar" decoding="async" fetchpriority="high" class="teacher-avatar-img" style="object-fit:cover; width:100%; height:100%; border-radius:50%;" />
                <span class="online-status-badge" title="Online & Available"></span>
            `;
        }
    }
    updateAvatarPreview(p.avatarUrl);

    if (els.preplyVideoContainer && p.videoUrl && p.videoUrl.trim()) {
        const videoHtml = buildProfileVideoHtml(p.videoUrl);
        if (videoHtml) {
            els.preplyVideoContainer.innerHTML = videoHtml;
        } else {
            els.preplyVideoContainer.innerHTML = `
                <div class="video-preview-overlay">
                    <div class="video-preview-text">
                        <strong>Video link not supported</strong>
                        <p>Use a YouTube, Vimeo, or direct MP4/WebM video link.</p>
                    </div>
                </div>
            `;
        }
    }

    if (els.teacherProfileNameInput) els.teacherProfileNameInput.value = p.name || "";
    if (els.teacherProfileRateInput) {
        els.teacherProfileRateInput.value = String(p.rateText || "").trim() ||
            (state.teacherRole === "teacher" && state.defaultLessonPrice ? `$${state.defaultLessonPrice} / 50 min` : "");
    }
    if (els.teacherProfileHeadlineInput) els.teacherProfileHeadlineInput.value = p.headline || "";
    if (els.teacherProfileAvatarUrlInput) els.teacherProfileAvatarUrlInput.value = p.avatarUrl || "";
    if (els.teacherProfileVideoUrlInput) els.teacherProfileVideoUrlInput.value = p.videoUrl || "";
    if (els.teacherProfileHoursInput) els.teacherProfileHoursInput.value = p.hoursTaught || "";
    const isManualStudents = p.studentsCountManual === true;
    if (els.teacherProfileStudentsAutoToggle) {
        els.teacherProfileStudentsAutoToggle.checked = !isManualStudents;
    }
    if (els.teacherProfileStudentsInput) {
        const autoCount = p.activeStudentsCount ?? (Array.isArray(state.studentsCache) && state.studentsCache.length ? String(getActiveStudentCount()) : (p.studentsCount || ""));
        els.teacherProfileStudentsInput.value = isManualStudents ? (p.studentsCount || "") : String(autoCount);
        els.teacherProfileStudentsInput.disabled = !isManualStudents;
    }
    if (els.teacherProfileQuoteInput) els.teacherProfileQuoteInput.value = p.quoteArabic || "";
    if (els.teacherProfileBioInput) els.teacherProfileBioInput.value = p.bioText || "";
    updateStudentOfferUi();
}

function renderReviewsUi() {
    const list = state.reviews || [];
    const count = list.length;
    let totalStars = 0;
    list.forEach(r => { totalStars += Number(r.rating || 5); });
    const avgScore = count > 0 ? (totalStars / count).toFixed(1) : "5.0";

    const hidePublic = !!state.profileSettings?.hideReviewsPublic;
    if (els.studentReviewsSection) {
        els.studentReviewsSection.hidden = hidePublic;
    }
    if (els.togglePublicReviewsBtn) {
        els.togglePublicReviewsBtn.textContent = hidePublic ? "Show Reviews" : "Hide Reviews";
        els.togglePublicReviewsBtn.className = hidePublic ? "btn btn--primary" : "btn btn--outline";
    }

    if (els.preplyReviewCountBadge) els.preplyReviewCountBadge.textContent = String(count);
    if (els.preplyReviewCountHeader) els.preplyReviewCountHeader.textContent = String(count);
    if (els.preplyAverageRatingLabel) els.preplyAverageRatingLabel.textContent = avgScore;
    if (els.preplyAverageScoreText) els.preplyAverageScoreText.textContent = avgScore;
    if (els.teacherReviewsCountLabel) els.teacherReviewsCountLabel.textContent = String(count);

    if (els.preplyReviewsSort) {
        els.preplyReviewsSort.value = state.reviewsSortMode || "newest";
    }

    if (els.preplyReviewsGrid) {
        if (!count) {
            els.preplyReviewsGrid.innerHTML = `<div class="small-note">No reviews published yet. Be the first to leave a review!</div>`;
        } else {
            const sortedList = sortReviews(list, state.reviewsSortMode);
            const visibleReviews = state.reviewsExpanded ? sortedList : sortedList.slice(0, 6);
            els.preplyReviewsGrid.innerHTML = visibleReviews
                .map((r) => buildPublicReviewCardHtml(r, "Farouq Murtaja"))
                .join("");
        }
    }

    if (els.studentReviewsToggleBtn) {
        const hasMoreReviews = count > 6;
        els.studentReviewsToggleBtn.hidden = !hasMoreReviews;
        els.studentReviewsToggleBtn.textContent = state.reviewsExpanded
            ? "Show fewer reviews"
            : `Show all ${count} reviews`;
        els.studentReviewsToggleBtn.setAttribute("aria-expanded", state.reviewsExpanded ? "true" : "false");
    }

    if (els.teacherReviewsAdminList) {
        if (!count) {
            els.teacherReviewsAdminList.innerHTML = `<div class="small-note">No reviews stored yet.</div>`;
        } else {
            els.teacherReviewsAdminList.innerHTML = list.map((r) => buildAdminReviewCardHtml(r)).join("");
        }
    }
}

function syncStudentReviewUi() {
    if (!els.studentReviewCard || !els.studentReviewForm || !els.studentReviewSuccessBox) return;
    const user = state.currentUser;
    const studentProfile = state.studentProfile || {};
    const hasReviewed = localStorage.getItem(`review_submitted_${user?.uid || user?.email || "guest"}`) === "true" || studentProfile.hasSubmittedReview === true;
    const reviewRequested = studentProfile.reviewRequested === true && !hasReviewed;
    const requestStamp = studentProfile.reviewRequestedAt?.toMillis?.()
        || studentProfile.reviewRequestedAt?.seconds
        || studentProfile.reviewRequestedAt
        || "active";
    const promptSessionKey = `review_prompt_later_${user?.uid || user?.email || "guest"}_${requestStamp}`;
    if (els.studentReviewPrompt) {
        els.studentReviewPrompt.hidden = !reviewRequested || sessionStorage.getItem(promptSessionKey) === "true";
        els.studentReviewPrompt.dataset.sessionKey = promptSessionKey;
    }

    const shouldShowReviewCard = reviewRequested && !hasReviewed;
    els.studentReviewCard.hidden = !shouldShowReviewCard;
    els.studentReviewCard.style.display = shouldShowReviewCard ? "" : "none";

    if (hasReviewed) {
        els.studentReviewForm.hidden = true;
        els.studentReviewSuccessBox.hidden = false;
    } else if (!reviewRequested) {
        els.studentReviewForm.hidden = true;
        els.studentReviewSuccessBox.hidden = false;
        els.studentReviewSuccessBox.innerHTML = `
            <span class="badge-dot"></span>
            <strong>Review not requested yet</strong>
            <p class="small-note">The review form appears here only when the teacher asks you for feedback.</p>
        `;
    } else {
        els.studentReviewForm.hidden = false;
        els.studentReviewSuccessBox.hidden = true;
        els.studentReviewSuccessBox.innerHTML = `
            <span class="badge-dot"></span>
            <strong>Thank you for your feedback!</strong>
            <p class="small-note">Your feedback has been published on the teacher's profile.</p>
        `;
    }
}

let studentLessonsModalReturnFocus = null;

function closeStudentLessonsModal() {
    const modal = document.getElementById("studentLessonsModal");
    if (!modal) return;
    if (modal.contains(document.activeElement)) document.activeElement.blur();
    if (studentLessonsModalReturnFocus?.isConnected) studentLessonsModalReturnFocus.focus();
    studentLessonsModalReturnFocus = null;
    modal?.classList.remove("modal--open");
    modal?.setAttribute("aria-hidden", "true");
    modal.inert = true;
}

function renderStudentLessonRecords(rows, className) {
    if (!rows.length) return '<div class="small-note">No lessons in this section.</div>';
    return rows.map((booking) => {
        const slot = getBookingSlotMs(booking.slot);
        const duration = Number(booking.durationMinutes || booking.slotMinutes || state.bookingSettings?.slotMinutes || 50);
        const dateLabel = slot ? new Date(slot).toLocaleString([], { dateStyle: "medium", timeStyle: "short", timeZone: getTeacherTimezone() }) : "Date unavailable";
        const status = String(booking.status || "booked").toLowerCase();
        const emailState = String(booking.studentNotificationStatus || "pending").toLowerCase();
        const accountingEntries = Array.isArray(booking.consumptionAccounting) ? booking.consumptionAccounting : [];
        const accounting = accountingEntries[0] || null;
        const difference = pricingDifference(accounting?.priceSnapshot);
        const duplicateWarning = accountingEntries.length > 1 ? ` | WARNING: ${accountingEntries.length} consumption ledger records for this booking` : "";
        const refundDetail = booking.consumptionRefundedAt ? ` | Refunded: ${formatSlotTime(booking.consumptionRefundedAt)}` : "";
        const priceDetail = accounting
            ? ` | Lesson deducted: ${accountingEntries.length} | Ledger: ${accountingEntries.map((entry) => entry.id || "legacy").join(", ")} | Reason: ${accounting.type || booking.chargeReason || "lesson"} | Price: ${historicalPriceLabel(accounting.priceSnapshot)} | Pricing: ${accounting.priceSnapshot?.source || "legacy"}${difference?.kind === "discount" ? ` | Discount: $${difference.amount}` : difference?.kind === "adjustment" ? ` | Adjustment: $${difference.amount}` : ""} | Consumed: ${formatSlotTime(accounting.createdAt)}${refundDetail}${duplicateWarning}`
            : (status === "completed" || isLessonHistorical(booking, Date.now())) ? " | Accounting: unavailable/legacy" : "";
        const consumptionHealth = booking.consumptionState === "failed" || booking.consumptionState === "retrying"
            ? ` | Consumption: ${booking.consumptionState} (${booking.consumptionLastError || "unknown error"})` : "";
        const detail = `${booking.isFreeTrial ? "Free trial" : `${duration} minutes | ${status}`} | Booking ID: ${booking.id || "legacy"} | Student email: ${emailState}${priceDetail}${consumptionHealth}`;
        const refundButton = booking.consumptionRefundedAt
            ? `<span class="student-lesson-record__refunded">Refunded ${escapeHtml(formatSlotTime(booking.consumptionRefundedAt))}</span>`
            : accounting ? `<button type="button" class="btn btn--outline btn--small student-lesson-record__refund" data-refund-consumption="${escapeHtml(booking.id)}" data-student-id="${escapeHtml(booking.studentUid || "")}">Refund this deduction</button>` : "";
        return `<article class="student-lesson-record ${className}"><div class="student-lesson-record__heading"><strong>${escapeHtml(dateLabel)}</strong><span class="student-lesson-record__status">${escapeHtml(status)}</span></div><span>${escapeHtml(booking.isFreeTrial ? "Free trial" : `${duration} minutes`)}</span><dl class="student-lesson-record__details"><div><dt>Booking</dt><dd>${escapeHtml(booking.id || "legacy")}</dd></div><div><dt>Accounting</dt><dd>${escapeHtml(detail)}</dd></div></dl>${refundButton}</article>`;
    }).join("");
}

function renderStudentFinancialHistory(accountingTransactions = [], lessonTransactions = []) {
    const rows = accountingTransactions.map((entry) => ({ id: String(entry.id || ""), at: Number(entry.at || entry.createdAt || 0), amount: Number(entry.amount || 0), lessonDelta: Number(entry.lessonDelta || entry.lessonCreditAdjustment || 0), description: String(entry.description || "Balance adjustment"), balanceAfter: Number.isFinite(Number(entry.newBalance)) ? Number(entry.newBalance) : null }));
    const known = new Set(rows.map((row) => row.id).filter(Boolean));
    lessonTransactions.forEach((entry) => {
        const id = String(entry.id || "");
        if (!id || known.has(id)) return;
        rows.push({ id, at: Number(entry.createdAt || entry.at || 0), amount: Number(entry.moneyDelta || 0), lessonDelta: Number(entry.lessonDelta || 0), description: String(entry.type || "") === "refund" ? "Lesson deduction refunded" : "Lesson completed / balance deducted", balanceAfter: null });
    });
    rows.sort((a, b) => b.at - a.at);
    if (!rows.length) return '<div class="small-note">No financial activity recorded yet.</div>';
    return `<div class="student-financial-timeline">${rows.map((row) => {
        const modifier = row.amount > 0 || row.lessonDelta > 0 ? "is-credit" : row.amount < 0 || row.lessonDelta < 0 ? "is-debit" : "is-neutral";
        const money = row.amount ? `${row.amount > 0 ? "+" : "-"}${formatMoney(Math.abs(row.amount))}` : "";
        const lessons = row.lessonDelta ? `${row.lessonDelta > 0 ? "+" : ""}${row.lessonDelta} lesson${Math.abs(row.lessonDelta) === 1 ? "" : "s"}` : "";
        return `<div class="student-financial-entry ${modifier}"><div><strong>${escapeHtml(row.description)}</strong><time>${row.at ? escapeHtml(formatSlotTime(row.at)) : "Date unavailable"}</time></div><div class="student-financial-entry__amount">${escapeHtml([money, lessons].filter(Boolean).join(" · ") || "Recorded")}${row.balanceAfter !== null ? `<small>Balance after: ${escapeHtml(formatMoney(row.balanceAfter))}</small>` : ""}</div></div>`;
    }).join("")}</div>`;
}

function getBookingSlotMs(value) {
    if (typeof value === "number") return value;
    if (value instanceof Date) return value.getTime();
    if (typeof value?.toMillis === "function") return value.toMillis();
    if (Number.isFinite(Number(value?.seconds))) return Number(value.seconds) * 1000;
    const numeric = Number(value);
    if (Number.isFinite(numeric)) return numeric;
    const parsed = Date.parse(String(value || ""));
    return Number.isFinite(parsed) ? parsed : 0;
}

async function refundBookingConsumption(studentId, bookingId) {
    const operationRef = window.db.collection("financeOperations").doc(`booking_${bookingId}_consumption_refund`);
    const bookingRef = window.db.collection("bookings").doc(bookingId);
    const ledgerRef = window.db.collection("lessonTransactions").doc(`booking_${bookingId}_consume`);
    const accountingRef = window.db.collection("studentAccounting").doc(studentId);
    const entitlementRef = window.db.collection("studentEntitlements").doc(studentId);
    const refundedAt = Date.now();
    await window.db.runTransaction(async (transaction) => {
        const [operationSnap, bookingSnap, ledgerSnap, accountingSnap, entitlementSnap] = await Promise.all([
            transaction.get(operationRef), transaction.get(bookingRef), transaction.get(ledgerRef),
            transaction.get(accountingRef), transaction.get(entitlementRef),
        ]);
        if (operationSnap.exists) return;
        if (!bookingSnap.exists || !ledgerSnap.exists || !accountingSnap.exists || !entitlementSnap.exists) throw new Error("The original deduction records are incomplete.");
        const booking = bookingSnap.data() || {};
        if (booking.consumptionRefundedAt) return;
        const ledger = ledgerSnap.data() || {};
        if ((booking.studentUid && booking.studentUid !== studentId) || (ledger.studentUid && ledger.studentUid !== studentId)) {
            throw new Error("The deduction does not belong to this student account.");
        }
        const amount = Math.abs(Number(ledger.moneyDelta || 0));
        const lessonCount = Math.abs(Number(ledger.lessonDelta || -1)) || 1;
        if (!(amount > 0)) throw new Error("The historical deduction amount is unavailable.");
        const accounting = accountingSnap.data() || {};
        const entitlement = entitlementSnap.data() || {};
        const newBalance = toMoneyValue(accounting.balance) + amount;
        transaction.set(accountingRef, {
            balance: newBalance,
            transactions: window.firebase.firestore.FieldValue.arrayUnion({ id: operationRef.id, at: refundedAt, amount, type: "consumption-refund", description: `Refund for booking ${bookingId}`, newBalance }),
            financeUpdatedAt: refundedAt,
        }, { merge: true });
        transaction.set(entitlementRef, { lessonCredits: Math.max(0, Number(entitlement.lessonCredits || 0) + lessonCount), entitlementUpdatedAt: refundedAt }, { merge: true });
        transaction.set(bookingRef, {
            consumptionRefundedAt: refundedAt, consumptionRefundTransactionId: operationRef.id,
            reservationStatus: "refunded", consumptionState: "refunded", updatedAt: refundedAt,
            history: window.firebase.firestore.FieldValue.arrayUnion({ at: refundedAt, action: "consumption-refunded", by: "teacher", lessonCount }),
        }, { merge: true });
        transaction.set(operationRef, { id: operationRef.id, studentUid: studentId, bookingId, type: "consumption-refund", balanceDelta: amount, lessonDelta: lessonCount, createdAt: refundedAt, createdBy: state.teacherUser.uid });
    });
}

async function openStudentLessonsModal(student) {
    const modal = document.getElementById("studentLessonsModal");
    const content = document.getElementById("studentLessonsModalContent");
    const title = document.getElementById("studentLessonsModalTitle");
    const subtitle = document.getElementById("studentLessonsModalSubtitle");
    if (!modal || !content || !student?.id) return;
    studentLessonsModalReturnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    title.textContent = `${student.name || "Student"}'s Lessons`;
    subtitle.textContent = student.email || "";
    content.innerHTML = '<div class="small-note">Loading lesson history...</div>';
    modal.inert = false;
    modal.classList.add("modal--open");
    modal.setAttribute("aria-hidden", "false");
    window.setTimeout(() => modal.querySelector(".modal__close")?.focus(), 0);
    try {
        const queries = [
            window.db.collection("bookings").where("studentUid", "==", student.id).limit(200).get(),
            window.db.collection("lessonTransactions").where("studentUid", "==", student.id).limit(200).get(),
            window.db.collection("studentAccounting").doc(student.id).get(),
            window.db.collection("studentEntitlements").doc(student.id).get(),
        ];
        if (student.email) queries.push(window.db.collection("bookings").where("email", "==", student.email).limit(200).get());
        if (student.name) queries.push(window.db.collection("bookings").where("name", "==", student.name).limit(200).get());
        const snapshots = await Promise.all(queries);
        const accountingByBooking = new Map();
        snapshots[1].forEach((doc) => {
            const tx = { id: doc.id, ...(doc.data() || {}) };
            if (!tx.bookingId) return;
            const entries = accountingByBooking.get(tx.bookingId) || [];
            entries.push(tx);
            accountingByBooking.set(tx.bookingId, entries);
        });
        const studentAccounting = snapshots[2].exists ? (snapshots[2].data() || {}) : {};
        const entitlement = snapshots[3].exists ? (snapshots[3].data() || {}) : {};
        const rowMap = new Map();
        const normalizedEmail = String(student.email || "").trim().toLowerCase();
        const normalizedName = String(student.name || "").trim().toLowerCase();
        snapshots.filter((_, index) => index !== 1 && index !== 2 && index !== 3).forEach((snapshot) => snapshot.forEach((doc) => {
            const row = doc.data() || {};
            const matchesUid = String(row.studentUid || "") === String(student.id);
            const matchesEmail = normalizedEmail && String(row.email || row.studentEmail || "").trim().toLowerCase() === normalizedEmail;
            const matchesLegacyName = !row.studentUid && normalizedName && String(row.name || row.studentName || "").trim().toLowerCase() === normalizedName;
            if (matchesUid || matchesEmail || matchesLegacyName) rowMap.set(doc.id, { id: doc.id, ...row, consumptionAccounting: accountingByBooking.get(doc.id) || [] });
        }));
        const now = Date.now();
        const rows = Array.from(rowMap.values()).sort((a, b) => getBookingSlotMs(a.slot) - getBookingSlotMs(b.slot));
        const canceled = rows.filter((row) => String(row.status || "").toLowerCase() === "canceled").reverse();
        const upcoming = rows.filter((row) => { const status = String(row.status || "booked").toLowerCase(); return status !== "canceled" && status !== "completed" && !isLessonHistorical(row, now); });
        const taken = rows.filter((row) => { const status = String(row.status || "booked").toLowerCase(); return status !== "canceled" && (status === "completed" || isLessonHistorical(row, now)); }).reverse();
        const financialEntries = Array.isArray(studentAccounting.transactions) ? studentAccounting.transactions.filter((tx) => Number(tx?.amount) < 0) : [];
        const transactionIdCounts = new Map();
        financialEntries.forEach((tx) => transactionIdCounts.set(String(tx.id || "missing-id"), (transactionIdCounts.get(String(tx.id || "missing-id")) || 0) + 1));
        const duplicateTransactions = Array.from(transactionIdCounts.entries()).filter(([, count]) => count > 1);
        const availableLessons = Math.max(0, Number(entitlement.lessonCredits || 0) - Number(entitlement.reservedLessonCredits || 0));
        const auditClass = duplicateTransactions.length ? "status-line is-error" : "small-note";
        const auditText = duplicateTransactions.length
            ? `Duplicate deduction records detected: ${duplicateTransactions.map(([id, count]) => `${id} × ${count}`).join(", ")}`
            : `No duplicate deterministic deduction IDs found. Ledger deductions: ${snapshots[1].size}; financial charge entries: ${financialEntries.length}.`;
        const lessonLedgerRows = [];
        snapshots[1].forEach((doc) => lessonLedgerRows.push({ id: doc.id, ...(doc.data() || {}) }));
        content.innerHTML = `<div class="student-lessons-summary"><div><strong>${upcoming.length}</strong><span>Upcoming</span></div><div><strong>${taken.length}</strong><span>Taken</span></div><div><strong>${canceled.length}</strong><span>Canceled</span></div><div><strong>${Number(entitlement.lessonCredits || 0)}</strong><span>Owned lessons</span></div><div><strong>${Number(entitlement.reservedLessonCredits || 0)}</strong><span>Reserved</span></div><div><strong>${availableLessons}</strong><span>Available</span></div></div><p class="${auditClass}">${escapeHtml(auditText)}</p><section class="student-financial-history"><div class="student-financial-history__head"><div><span>Financial record</span><h4>Balance & lesson activity</h4></div><small>Credits, payments, deductions and refunds with their recorded dates. Current balance: ${escapeHtml(formatMoney(studentAccounting.balance))}</small></div>${renderStudentFinancialHistory(Array.isArray(studentAccounting.transactions) ? studentAccounting.transactions : [], lessonLedgerRows)}</section><div class="student-lessons-groups"><section class="student-lessons-group"><h4>Upcoming Lessons</h4>${renderStudentLessonRecords(upcoming, "")}</section><section class="student-lessons-group"><h4>Taken Lessons</h4>${renderStudentLessonRecords(taken, "student-lesson-record--taken")}</section><section class="student-lessons-group"><h4>Canceled Lessons</h4>${renderStudentLessonRecords(canceled, "student-lesson-record--canceled")}</section></div>`;
        content.onclick = async (event) => {
            const button = event.target.closest("[data-refund-consumption]");
            if (!button) return;
            const bookingId = button.dataset.refundConsumption;
            if (!(await showAppConfirm("Refund this exact historical deduction and return its lesson credit?", { title: "Refund Deduction", confirmText: "Refund" }))) return;
            await withButtonLoading(button, "Refunding...", () => refundBookingConsumption(button.dataset.studentId || student.id, bookingId));
            await refreshTeacherStudents();
            await openStudentLessonsModal(state.studentCache.get(student.id) || student);
        };
    } catch (error) { content.innerHTML = `<div class="status-line is-error">${escapeHtml(error.message || "Could not load lesson history.")}</div>`; }
}

function confirmStudentCancellation(booking) {
    const modal = document.getElementById("studentCancelConfirmModal");
    const message = document.getElementById("studentCancelConfirmMessage");
    const charge = document.getElementById("studentCancelConfirmCharge");
    if (!modal || !message || !charge) return showAppConfirm("Cancel this lesson?", { title: "Cancel Lesson", confirmText: "Cancel Lesson", danger: true });
    const hoursRemaining = (Number(booking?.slot || 0) - Date.now()) / 3600000;
    const lateCharge = booking?.isFreeTrial !== true && hoursRemaining < 12;
    message.textContent = `Lesson scheduled for ${new Date(Number(booking?.slot || 0)).toLocaleString()}.`;
    charge.classList.toggle("is-free", !lateCharge);
    charge.textContent = lateCharge ? "Late cancellation: one lesson will be deducted. Do you want to continue?" : "This cancellation is outside the 12-hour charge window. No lesson credit will be deducted.";
    modal.classList.add("modal--open");
    modal.setAttribute("aria-hidden", "false");
    return new Promise((resolve) => { const finish = (answer) => { modal.classList.remove("modal--open"); modal.setAttribute("aria-hidden", "true"); resolve(answer); }; modal.querySelectorAll("[data-cancel-confirm]").forEach((button) => { button.onclick = () => finish(button.dataset.cancelConfirm === "yes"); }); });
}

async function migrateLegacyStudentFinancialData(userDocs, accounting, entitlements) {
    const privateKeys = ["balance", "lessonPrice", "totalPaid", "transactions", "allowOverdraft", "financeUpdatedAt"];
    const candidates = [];
    userDocs.forEach((doc) => {
        const data = doc.data() || {};
        if (!entitlements.has(doc.id) || entitlements.get(doc.id)?.pricingVersion === "unconfigured" || privateKeys.some((key) => Object.prototype.hasOwnProperty.call(data, key))) candidates.push({ doc, data });
    });
    for (let offset = 0; offset < candidates.length; offset += 100) {
        const batch = window.db.batch();
        candidates.slice(offset, offset + 100).forEach(({ doc, data }) => {
            const existingAccounting = accounting.get(doc.id) || {};
            const existingEntitlement = entitlements.get(doc.id) || {};
            const defaultPrice = validPrice(getConfiguredLessonPrice());
            const customPrice = validPrice(existingAccounting.customLessonPrice ?? data.lessonPrice);
            // Every migrated student gets a new immutable snapshot. Reusing
            // "unconfigured" or an existing version would turn this create into
            // a forbidden pricingSnapshots update.
            const version = `legacy_migration_${doc.id}_${Date.now()}`;
            const snapshot = resolvePriceSnapshot({ defaultPrice, customPrice, version });
            batch.set(window.db.collection("studentAccounting").doc(doc.id), {
                studentUid: doc.id,
                balance: toMoneyValue(existingAccounting.balance ?? data.balance),
                customLessonPrice: validPrice(existingAccounting.customLessonPrice ?? data.lessonPrice),
                totalPaid: toMoneyValue(existingAccounting.totalPaid ?? data.totalPaid),
                transactions: existingAccounting.transactions || data.transactions || [],
                migratedAt: Date.now(),
            }, { merge: true });
            batch.set(window.db.collection("studentEntitlements").doc(doc.id), {
                studentUid: doc.id,
                lessonCredits: Math.max(0, Number(existingEntitlement.lessonCredits ?? data.lessonCredits ?? getLegacyLessonCredits(data, customPrice || defaultPrice || 0))),
                reservedLessonCredits: Math.max(0, Number(existingEntitlement.reservedLessonCredits ?? data.reservedLessonCredits ?? 0)),
                allowOverdraft: existingEntitlement.allowOverdraft === true || data.allowOverdraft === true,
                pricingVersion: snapshot?.version || "legacy-unpriced",
                entitlementUpdatedAt: Date.now(),
            }, { merge: true });
            if (snapshot) batch.set(window.db.collection("pricingSnapshots").doc(snapshot.version), { studentUid: doc.id, ...snapshot });
            const deletions = {};
            privateKeys.forEach((key) => { if (Object.prototype.hasOwnProperty.call(data, key)) deletions[key] = window.firebase.firestore.FieldValue.delete(); });
            if (Object.keys(deletions).length) batch.update(doc.ref, deletions);
        });
        await batch.commit();
    }
    return candidates.length;
}

async function migrateLegacyFinancialPrivacy() {
    const markerRef = window.db.collection("teacherAccounting").doc("privacyMigrationV1");
    const marker = await markerRef.get();
    if (marker.exists && marker.data()?.completed === true) return;
    const [users, accountingSnap, entitlementSnap, bookings] = await Promise.all([
        window.db.collection("users").where("role", "==", "student").get(),
        window.db.collection("studentAccounting").get(),
        window.db.collection("studentEntitlements").get(),
        window.db.collection("bookings").get(),
    ]);
    const accounting = new Map();
    const entitlements = new Map();
    accountingSnap.forEach((doc) => accounting.set(doc.id, doc.data() || {}));
    entitlementSnap.forEach((doc) => entitlements.set(doc.id, doc.data() || {}));
    await migrateLegacyStudentFinancialData(users, accounting, entitlements);
    const legacyBookings = [];
    bookings.forEach((doc) => {
        const data = doc.data() || {};
        if (Object.prototype.hasOwnProperty.call(data, "lessonPrice") || Object.prototype.hasOwnProperty.call(data, "chargedAmount")) legacyBookings.push({ doc, data });
    });
    for (let offset = 0; offset < legacyBookings.length; offset += 150) {
        const batch = window.db.batch();
        legacyBookings.slice(offset, offset + 150).forEach(({ doc, data }) => {
            const effectivePrice = validPrice(data.lessonPrice || data.chargedAmount);
            const version = effectivePrice ? `legacy_booking_${doc.id}` : "legacy-unpriced";
            const status = String(data.status || "booked").toLowerCase();
            const lateCanceled = status === "canceled" && String(data.canceledBy || "student").toLowerCase() === "student" && Number(data.canceledAt || 0) && Number(data.slot || 0) - Number(data.canceledAt || 0) < STUDENT_CHANGE_CUTOFF_MS;
            const consumptionDueAt = data.balanceChargedAt || data.balanceCharged || data.isFreeTrial === true
                ? null
                : lateCanceled ? Number(data.canceledAt) : status !== "canceled" ? getLessonConsumeAfter(data) : null;
            if (effectivePrice) {
                batch.set(window.db.collection("pricingSnapshots").doc(version), {
                    version, studentUid: data.studentUid || "", effectivePrice, currency: "USD",
                    source: "legacy-snapshot", defaultPrice: null, customPrice: null,
                    capturedAt: Number(data.createdAt || data.slot || Date.now()),
                });
            }
            batch.update(doc.ref, {
                pricingVersion: version,
                lessonPrice: window.firebase.firestore.FieldValue.delete(),
                chargedAmount: window.firebase.firestore.FieldValue.delete(),
                consumptionDueAt,
                consumptionState: data.balanceChargedAt || data.balanceCharged ? "consumed" : data.isFreeTrial === true ? "not-required" : consumptionDueAt ? "pending" : "released",
                consumptionAttempts: Number(data.consumptionAttempts || 0),
                history: Array.isArray(data.history) ? data.history.map(({ amount, ...entry }) => entry) : [],
            });
        });
        await batch.commit();
    }
    await markerRef.set({ completed: true, completedAt: Date.now(), studentsMigrated: users.size, bookingsMigrated: legacyBookings.length });
}

async function migrateConsumptionDueAt() {
    const markerRef = window.db.collection("teacherAccounting").doc("consumptionDueMigrationV1");
    const marker = await markerRef.get();
    if (marker.exists && marker.data()?.completed === true) return;
    const bookings = await window.db.collection("bookings").get();
    const candidates = [];
    bookings.forEach((doc) => {
        const data = doc.data() || {};
        if (Object.prototype.hasOwnProperty.call(data, "consumptionDueAt") && data.consumptionState) return;
        const status = String(data.status || "booked").toLowerCase();
        const lateCanceled = status === "canceled" && String(data.canceledBy || "student").toLowerCase() === "student" && Number(data.canceledAt || 0) && Number(data.slot || 0) - Number(data.canceledAt || 0) < STUDENT_CHANGE_CUTOFF_MS;
        const dueAt = data.balanceChargedAt || data.balanceCharged || data.isFreeTrial === true
            ? null
            : lateCanceled ? Number(data.canceledAt) : status !== "canceled" ? getLessonConsumeAfter(data) : null;
        candidates.push({ ref: doc.ref, dueAt, state: data.balanceChargedAt || data.balanceCharged ? "consumed" : data.isFreeTrial === true ? "not-required" : dueAt ? "pending" : "released" });
    });
    for (let offset = 0; offset < candidates.length; offset += 400) {
        const batch = window.db.batch();
        candidates.slice(offset, offset + 400).forEach((item) => batch.set(item.ref, { consumptionDueAt: item.dueAt, consumptionState: item.state, consumptionLastError: "", consumptionAttempts: 0 }, { merge: true }));
        await batch.commit();
    }
    await markerRef.set({ completed: true, completedAt: Date.now(), bookingsUpdated: candidates.length });
}

async function normalizeCanceledFreeTrialConsumption() {
    const markerRef = window.db.collection("teacherAccounting").doc("canceledFreeTrialConsumptionV1");
    const marker = await markerRef.get();
    if (marker.exists && marker.data()?.completed === true) return;
    const snapshot = await window.db.collection("bookings").where("isFreeTrial", "==", true).get();
    const candidates = snapshot.docs.filter((doc) => {
        const booking = doc.data() || {};
        return String(booking.status || "").toLowerCase() === "canceled" &&
            (booking.consumptionState !== "not-required" || booking.consumptionDueAt != null || booking.consumptionLastError);
    });
    for (let offset = 0; offset < candidates.length; offset += 400) {
        const batch = window.db.batch();
        candidates.slice(offset, offset + 400).forEach((doc) => batch.set(doc.ref, {
            consumptionDueAt: null,
            consumptionState: "not-required",
            consumptionLastError: "",
            consumptionAttempts: 0,
            reservationStatus: "not-required",
            updatedAt: Date.now(),
        }, { merge: true }));
        await batch.commit();
    }
    await markerRef.set({ completed: true, completedAt: Date.now(), bookingsUpdated: candidates.length });
}

async function repairLegacyFailedConsumption() {
    const failed = await window.db.collection("bookings")
        .where("consumptionState", "==", "failed")
        .limit(100)
        .get();
    if (failed.empty) return 0;
    const entitlementCache = new Map();
    const repairs = [];
    for (const doc of failed.docs) {
        const booking = doc.data() || {};
        if (!booking.studentUid || booking.isFreeTrial === true || booking.balanceChargedAt || booking.balanceCharged) continue;
        if (!entitlementCache.has(booking.studentUid)) {
            const entitlement = await window.db.collection("studentEntitlements").doc(booking.studentUid).get();
            entitlementCache.set(booking.studentUid, entitlement.exists ? (entitlement.data() || {}) : null);
        }
        const entitlement = entitlementCache.get(booking.studentUid);
        const pricingVersion = String(entitlement?.pricingVersion || "");
        if (!pricingVersion || ["unconfigured", "legacy-unpriced"].includes(pricingVersion)) continue;
        const status = String(booking.status || "booked").toLowerCase();
        const canceledAt = Number(booking.canceledAt || 0);
        const lateCanceled = status === "canceled" && String(booking.canceledBy || "student").toLowerCase() === "student" &&
            canceledAt > 0 && Number(booking.slot || 0) - canceledAt < STUDENT_CHANGE_CUTOFF_MS;
        if (status === "canceled" && !lateCanceled) continue;
        repairs.push({
            ref: doc.ref,
            pricingVersion,
            dueAt: lateCanceled ? canceledAt : getLessonConsumeAfter(booking),
        });
    }
    for (let offset = 0; offset < repairs.length; offset += 200) {
        const batch = window.db.batch();
        repairs.slice(offset, offset + 200).forEach((repair) => batch.set(repair.ref, {
            pricingVersion: repair.pricingVersion,
            consumptionDueAt: repair.dueAt,
            consumptionState: "pending",
            consumptionLastError: "",
            updatedAt: Date.now(),
        }, { merge: true }));
        await batch.commit();
    }
    return repairs.length;
}

async function reconcileLegacyFutureReservations() {
    const markerRef = window.db.collection("teacherAccounting").doc("legacyFutureReservationsV1");
    const marker = await markerRef.get();
    if (marker.exists && marker.data()?.completed === true) return 0;

    const now = Date.now();
    const snapshot = await window.db.collection("bookings")
        .where("slot", ">=", now - 24 * 60 * 60 * 1000)
        .get();
    const byStudent = new Map();
    snapshot.forEach((doc) => {
        const booking = doc.data() || {};
        const status = String(booking.status || "booked").toLowerCase();
        const duration = Math.max(1, Number(booking.durationMinutes || booking.slotMinutes || 50));
        const lessonEnd = getBookingSlotMs(booking.slot) + duration * 60000;
        if (!booking.studentUid || booking.isFreeTrial === true || booking.balanceChargedAt || booking.balanceCharged === true) return;
        if (["canceled", "completed"].includes(status) || lessonEnd <= now) return;
        if (!byStudent.has(booking.studentUid)) byStudent.set(booking.studentUid, []);
        byStudent.get(booking.studentUid).push(doc.ref);
    });

    let normalizedBookings = 0;
    for (const [studentUid, bookingRefs] of byStudent.entries()) {
        const entitlementRef = window.db.collection("studentEntitlements").doc(studentUid);
        const normalizedForStudent = await window.db.runTransaction(async (transaction) => {
            const entitlementSnap = await transaction.get(entitlementRef);
            if (!entitlementSnap.exists) return;
            const bookingSnaps = await Promise.all(bookingRefs.map((ref) => transaction.get(ref)));
            let activeReservations = 0;
            const missingReservationState = [];
            bookingSnaps.forEach((bookingSnap) => {
                if (!bookingSnap.exists) return;
                const booking = bookingSnap.data() || {};
                const status = String(booking.status || "booked").toLowerCase();
                const duration = Math.max(1, Number(booking.durationMinutes || booking.slotMinutes || 50));
                const lessonEnd = getBookingSlotMs(booking.slot) + duration * 60000;
                if (booking.isFreeTrial === true || booking.balanceChargedAt || booking.balanceCharged === true) return;
                if (["canceled", "completed"].includes(status) || lessonEnd <= Date.now()) return;
                const reservationStatus = String(booking.reservationStatus || "");
                if (["released", "consumed", "refunded", "not-required"].includes(reservationStatus)) return;
                activeReservations += 1;
                if (!["reserved", "pending-late-consumption"].includes(reservationStatus)) {
                    missingReservationState.push(bookingSnap.ref);
                }
            });
            const currentReserved = Math.max(0, Number(entitlementSnap.data()?.reservedLessonCredits || 0));
            transaction.set(entitlementRef, {
                reservedLessonCredits: Math.max(currentReserved, activeReservations),
                entitlementUpdatedAt: Date.now(),
            }, { merge: true });
            missingReservationState.forEach((ref) => transaction.set(ref, {
                reservationStatus: "reserved",
                updatedAt: Date.now(),
            }, { merge: true }));
            return missingReservationState.length;
        });
        normalizedBookings += Number(normalizedForStudent || 0);
    }
    await markerRef.set({ completed: true, completedAt: Date.now(), bookingsNormalized: normalizedBookings });
    return normalizedBookings;
}

async function rotateFuturePricingVersions(defaultPrice) {
    const [accountingSnap, entitlementSnap] = await Promise.all([
        window.db.collection("studentAccounting").get(),
        window.db.collection("studentEntitlements").get(),
    ]);
    const accounting = new Map();
    accountingSnap.forEach((doc) => accounting.set(doc.id, doc.data() || {}));
    const entitlements = [];
    entitlementSnap.forEach((doc) => entitlements.push(doc));
    const changedAt = Date.now();
    for (let offset = 0; offset < entitlements.length; offset += 200) {
        const batch = window.db.batch();
        entitlements.slice(offset, offset + 200).forEach((doc) => {
            const snapshot = resolvePriceSnapshot({
                defaultPrice,
                customPrice: accounting.get(doc.id)?.customLessonPrice,
                version: `price_${doc.id}_${changedAt}`,
                capturedAt: changedAt,
            });
            if (!snapshot) return;
            batch.set(window.db.collection("pricingSnapshots").doc(snapshot.version), { studentUid: doc.id, ...snapshot });
            batch.set(doc.ref, { pricingVersion: snapshot.version, entitlementUpdatedAt: changedAt }, { merge: true });
        });
        await batch.commit();
    }
}

async function refreshTeacherStudents() {
    if (!els.teacherStudentsList) return;
    els.teacherStudentsList.innerHTML = "<div class=\"small-note\">Loading students...</div>";
    state.studentCache.clear();
    try {
        state.teacherStudentsLastRefreshAt = Date.now();
        const [snap, accountingSnap, entitlementSnap] = await Promise.all([
            window.db.collection("users").where("role", "==", "student").get(),
            window.db.collection("studentAccounting").get(),
            window.db.collection("studentEntitlements").get(),
        ]);
        const accounting = new Map();
        const entitlements = new Map();
        accountingSnap.forEach((doc) => accounting.set(doc.id, doc.data() || {}));
        entitlementSnap.forEach((doc) => entitlements.set(doc.id, doc.data() || {}));
        const migratedCount = await migrateLegacyStudentFinancialData(snap, accounting, entitlements);
        if (migratedCount > 0) return refreshTeacherStudents();
        const students = [];
        snap.forEach((doc) => {
            const userData = doc.data() || {};
            const entData = entitlements.get(doc.id) || {};
            const accData = accounting.get(doc.id) || {};
            students.push({
                id: doc.id,
                ...userData,
                ...entData,
                ...accData,
                registeredAt: userData.createdAt ?? entData.createdAt ?? accData.createdAt ?? null,
            });
        });
        students.sort((a, b) => {
            const timeDiff = getStudentRegisteredAtMs(b) - getStudentRegisteredAtMs(a);
            if (timeDiff !== 0) return timeDiff;
            return String(a.name || a.email || "").localeCompare(String(b.name || b.email || ""));
        });
        state.studentsCache = students;
        await syncPublicStudentCounts(students).catch((error) => console.warn("Could not update the public student counts.", error));
        updateTeacherOverviewStats();
        if (!students.length) {
            els.teacherStudentsList.innerHTML = "<div class=\"small-note\">No students yet.</div>";
            return;
        }
        els.teacherStudentsList.innerHTML = students.map((student) => {
            state.studentCache.set(student.id, student);
            const lessonCredits = Math.max(0, Number(student.lessonCredits || 0));
            const reservedLessons = Math.max(0, Number(student.reservedLessonCredits || 0));
            const availableLessons = Math.max(0, lessonCredits - reservedLessons);
            const lessonPrice = validPrice(student.customLessonPrice) || "";
            const effectivePrice = validPrice(lessonPrice) || state.defaultLessonPrice;
            return buildTeacherStudentCardHtml(student, {
                availableLessons,
                reservedLessons,
                remainingLessons: lessonCredits,
                lessonPrice,
                priceHintHtml: `Default: ${formatMoney(state.defaultLessonPrice)} · Effective: ${formatMoney(effectivePrice)} (${validPrice(lessonPrice) ? "Custom" : "Default"})`,
                packageRepairNeeded: shouldShowPackageCreditRepair(student),
                creditedPackageLessons: getApprovedPackageCreditedLessons(student),
                priceCardFirst: false,
            });
        }).join("");
    } catch (error) {
        console.error("Could not load students.", error);
        els.teacherStudentsList.innerHTML = "<div class=\"small-note\">Unable to load students.</div>";
    }
}

async function saveStudentFinance(studentId, balance, lessonPrice, accessData = {}) {
    const userRef = window.db.collection("users").doc(studentId);
    const accountingRef = window.db.collection("studentAccounting").doc(studentId);
    const entitlementRef = window.db.collection("studentEntitlements").doc(studentId);
    const teacherRef = window.db.collection("teachers").doc(state.teacherUser.uid);
    const now = Date.now();
    const operationId = String(accessData.operationId || `finance_${studentId}_${now}_${Math.random().toString(36).slice(2, 8)}`);
    const operationRef = window.db.collection("financeOperations").doc(operationId);
    const requestedCustomPrice = validPrice(lessonPrice);
    let paymentApplied = 0;
    await window.db.runTransaction(async (transaction) => {
        const [userSnap, accountingSnap, entitlementSnap, teacherSnap, operationSnap] = await Promise.all([
            transaction.get(userRef), transaction.get(accountingRef), transaction.get(entitlementRef),
            transaction.get(teacherRef), transaction.get(operationRef),
        ]);
        if (operationSnap.exists) return;
        const userData = userSnap.exists ? (userSnap.data() || {}) : {};
        const accounting = accountingSnap.exists ? (accountingSnap.data() || {}) : userData;
        const entitlement = entitlementSnap.exists ? (entitlementSnap.data() || {}) : userData;
        const oldBalance = toMoneyValue(accounting.balance);
        const nextBalance = Number.isFinite(Number(accessData.balanceDelta)) ? oldBalance + Number(accessData.balanceDelta) : toMoneyValue(balance);
        const oldLessons = Math.max(0, Number(entitlement.lessonCredits || 0));
        const nextLessons = Number.isFinite(Number(accessData.lessonDelta))
            ? Math.max(0, oldLessons + Number(accessData.lessonDelta))
            : Number.isFinite(Number(accessData.lessonCredits)) ? Math.max(0, Math.floor(Number(accessData.lessonCredits))) : oldLessons;
        const oldTotalPaid = Math.max(0, toMoneyValue(accounting.totalPaid));
        const nextTotalPaid = Number.isFinite(Number(accessData.totalPaidDelta))
            ? Math.max(0, oldTotalPaid + Number(accessData.totalPaidDelta))
            : Number.isFinite(Number(accessData.totalPaid)) ? Math.max(0, toMoneyValue(accessData.totalPaid)) : oldTotalPaid;
        const balanceDelta = nextBalance - oldBalance;
        const accountingUpdate = {
            studentUid: studentId, balance: nextBalance, customLessonPrice: requestedCustomPrice,
            totalPaid: nextTotalPaid, financeUpdatedAt: now,
        };
        if (balanceDelta !== 0) {
            accountingUpdate.transactions = window.firebase.firestore.FieldValue.arrayUnion({
                id: operationId, at: now, amount: balanceDelta,
                type: balanceDelta > 0 ? "credit" : "charge",
                description: (accessData.paymentNote || (balanceDelta > 0 ? "Balance credited" : "Balance adjusted")).slice(0, 300),
                newBalance: nextBalance,
            });
        }
        const customChanged = validPrice(accounting.customLessonPrice) !== requestedCustomPrice;
        const needsPricing = customChanged || !entitlement.pricingVersion || entitlement.pricingVersion === "unconfigured";
        const snapshot = needsPricing ? resolvePriceSnapshot({
            defaultPrice: validPrice(getConfiguredLessonPrice()), customPrice: requestedCustomPrice,
            version: `price_${studentId}_${now}`, capturedAt: now,
        }) : null;
        const effectiveLessonPrice = snapshot?.effectivePrice || validPrice(entitlement.lessonUnitPrice) || requestedCustomPrice || validPrice(getConfiguredLessonPrice());
        transaction.set(userRef, {
            courseAccess: accessData.courseAccess === true,
            accessType: accessData.courseAccess ? (accessData.accessType || "lifetime") : "none",
            accessProduct: accessData.courseAccess ? "palestinian-arabic-starter" : "",
            paymentStatus: accessData.paymentStatus || "none",
            paymentNote: (accessData.paymentNote || "").trim().slice(0, 300),
            courseAccessRequested: accessData.courseAccess ? false : accessData.courseAccessRequested === true,
            ...(accessData.assignedPackage ? { assignedPackage: accessData.assignedPackage } : {}),
            ...(effectiveLessonPrice ? { lessonUnitPrice: effectiveLessonPrice } : {}),
            courseAccessUpdatedAt: now,
            ...(typeof accessData.reviewRequested !== "undefined" ? { reviewRequested: accessData.reviewRequested === true, reviewRequestedAt: accessData.reviewRequested ? now : null } : {}),
            updatedAt: window.firebase.firestore.FieldValue.serverTimestamp(),
        }, { merge: true });
        transaction.set(accountingRef, accountingUpdate, { merge: true });
        transaction.set(entitlementRef, {
            studentUid: studentId, lessonCredits: nextLessons,
            reservedLessonCredits: Math.max(0, Number(entitlement.reservedLessonCredits || 0)),
            allowOverdraft: accessData.allowOverdraft === true,
            pricingVersion: snapshot?.version || String(entitlement.pricingVersion || "legacy-unpriced"),
            ...(effectiveLessonPrice ? { lessonUnitPrice: effectiveLessonPrice } : {}),
            entitlementUpdatedAt: now,
        }, { merge: true });
        if (snapshot) transaction.set(window.db.collection("pricingSnapshots").doc(snapshot.version), { studentUid: studentId, ...snapshot });
        transaction.set(operationRef, {
            id: operationId, studentUid: studentId, type: accessData.adjustmentType || "manual",
            balanceDelta, lessonDelta: nextLessons - oldLessons, totalPaidDelta: nextTotalPaid - oldTotalPaid,
            createdAt: now, createdBy: state.teacherUser.uid,
        });
        paymentApplied = accessData.adjustmentType === "payment" ? Number(accessData.paymentAmount || 0) : 0;
        if (paymentApplied) {
            const teacherData = teacherSnap.exists ? (teacherSnap.data() || {}) : {};
            transaction.set(teacherRef, {
                revenueTotal: Number(teacherData.revenueTotal || 210) + paymentApplied,
                revenueUpdatedAt: now,
            }, { merge: true });
        }
    });
    if (paymentApplied) state.teacherRevenueTotal = Number(state.teacherRevenueTotal ?? 210) + paymentApplied;
    updateTeacherOverviewStats();
}

function getApprovedPackageCreditedLessons(student = {}) {
    if (student.paymentStatus !== "approved" || Number(student.requestedLessons || 0) <= 0) return 0;
    const txs = Array.isArray(student.transactions) ? student.transactions : [];
    return txs.reduce((total, tx) => {
        const description = String(tx?.description || "");
        const isPackage = tx?.type === "package-payment" || description.includes("Package approved") || description.includes("credited");
        return isPackage ? total + Math.max(0, Math.floor(Number(tx?.lessonCreditAdjustment || tx?.lessonDelta || 0))) : total;
    }, 0);
}

function shouldShowPackageCreditRepair(student = {}) {
    const requestedLessons = Math.max(0, Math.floor(Number(student.requestedLessons || 0)));
    return student.paymentStatus === "approved"
        && student.packageCreditRepairDismissed !== true
        && requestedLessons > 0
        && getApprovedPackageCreditedLessons(student) < requestedLessons;
}

async function repairApprovedPackageCredits(studentId, student = {}) {
    const requestedLessons = Math.max(0, Math.floor(Number(student.requestedLessons || 0)));
    const alreadyCredited = getApprovedPackageCreditedLessons(student);
    const missingLessons = Math.max(0, requestedLessons - alreadyCredited);
    if (!studentId || missingLessons < 1) throw new Error("No missing package lessons were found.");
    const requestStamp = student.courseAccessRequestedAt?.toMillis?.()
        || Number(student.courseAccessRequestedAt?.seconds || student.courseAccessRequestedAt || 0)
        || Number(student.financeUpdatedAt || Date.now());
    const operationId = `repair_package_lessons_${studentId}_${requestStamp}`;
    await saveStudentFinance(studentId, student.balance || 0, validPrice(student.customLessonPrice) || "", {
        courseAccess: student.courseAccess === true,
        accessType: student.accessType || "manual",
        paymentStatus: "approved",
        paymentNote: `Repair approved package lessons: +${missingLessons}`,
        courseAccessRequested: false,
        allowOverdraft: student.allowOverdraft === true,
        reviewRequested: student.reviewRequested === true,
        lessonCredits: Math.max(0, Number(student.lessonCredits || 0)) + missingLessons,
        balanceDelta: 0,
        lessonDelta: missingLessons,
        totalPaidDelta: 0,
        paymentAmount: 0,
        operationId,
        adjustmentType: "package-credit-repair",
    });
    return missingLessons;
}

async function markStudentTrialUsed(studentId) {
    if (!studentId) throw new Error("Choose a student first.");
    await window.db.collection("users").doc(studentId).set({
        trialUsed: true,
        trialUsedAt: Date.now(),
        updatedAt: window.firebase.firestore.FieldValue.serverTimestamp(),
    }, { merge: true });
}

async function resetStudentFreeTrial(studentId) {
    if (!studentId) throw new Error("Choose a student first.");
    const batch = window.db.batch();
    batch.set(window.db.collection("users").doc(studentId), {
        trialUsed: false,
        trialUsedAt: window.firebase.firestore.FieldValue.delete(),
        updatedAt: window.firebase.firestore.FieldValue.serverTimestamp(),
    }, { merge: true });
    batch.delete(window.db.collection("trialClaims").doc(studentId));
    await batch.commit();
}

async function deleteStudentProfile(studentId) {
    await window.db.collection("users").doc(studentId).delete();
    state.studentCache.delete(studentId);
}

async function loadBalanceChargeCandidates(now) {
    const docsById = new Map();
    const addDocs = (snap) => {
        snap.forEach((doc) => {
            docsById.set(doc.id, doc);
        });
    };

    try {
        const pastSnap = await window.db
            .collection("bookings")
            .where("slot", "<=", now)
            .where("slot", ">=", now - 7 * 24 * 60 * 60 * 1000)
            .orderBy("slot", "desc")
            .limit(50)
            .get();
        addDocs(pastSnap);
    } catch {
        const fallbackSnap = await window.db.collection("bookings").orderBy("slot", "desc").limit(50).get();
        addDocs(fallbackSnap);
    }

    try {
        const canceledSnap = await window.db
            .collection("bookings")
            .where("status", "==", "canceled")
            .limit(50)
            .get();
        addDocs(canceledSnap);
    } catch {}

    return Array.from(docsById.values());
}

async function consumeBookingTransactionally(doc, now, missingPrice) {
    const initial = doc.data() || {};
    const bookingRef = window.db.collection("bookings").doc(doc.id);
    const accountingRef = window.db.collection("studentAccounting").doc(initial.studentUid);
    const entitlementRef = window.db.collection("studentEntitlements").doc(initial.studentUid);
    const pricingRef = initial.pricingVersion && initial.pricingVersion !== "legacy-unpriced"
        ? window.db.collection("pricingSnapshots").doc(initial.pricingVersion)
        : null;
    const ledgerRef = window.db.collection("lessonTransactions").doc(`booking_${doc.id}_consume`);
    let consumed = false;
    await window.db.runTransaction(async (transaction) => {
        const bookingSnap = await transaction.get(bookingRef);
        const accountingSnap = await transaction.get(accountingRef);
        const entitlementSnap = await transaction.get(entitlementRef);
        const pricingSnap = pricingRef ? await transaction.get(pricingRef) : null;
        const ledgerSnap = await transaction.get(ledgerRef);
        if (!bookingSnap.exists || !accountingSnap.exists || !entitlementSnap.exists || ledgerSnap.exists) return;
        const booking = bookingSnap.data() || {};
        if (booking.balanceChargedAt || booking.balanceCharged) return;
        const status = String(booking.status || "booked").toLowerCase();
        const canceledAt = Number(booking.canceledAt || 0);
        const systemConflict = Array.isArray(booking.history) && booking.history.some((item) => item?.action === "calendar-conflict");
        const lateCanceled = status === "canceled" && !systemConflict &&
            String(booking.canceledBy || "student").toLowerCase() === "student" && canceledAt &&
            Number(booking.slot || 0) - canceledAt < STUDENT_CHANGE_CUTOFF_MS;
        if (!isConsumptionEligible(booking, now) && !lateCanceled) return;
        const accounting = accountingSnap.data() || {};
        const entitlement = entitlementSnap.data() || {};
        const priceSnapshot = pricingSnap?.exists ? (pricingSnap.data() || {}) : null;
        const lessonPrice = booking.isFreeTrial === true ? 0 : validPrice(priceSnapshot?.effectivePrice);
        if (!(lessonPrice > 0)) { missingPrice.add(booking.studentUid); return; }
        const newBalance = toMoneyValue(accounting.balance) - lessonPrice;
        const reason = lateCanceled ? "late-cancel" : "lesson";
        const wasReserved = booking.reservationStatus === "reserved" || booking.reservationStatus === "pending-late-consumption" ||
            (!booking.reservationStatus && Number(entitlement.reservedLessonCredits || 0) > 0);
        const txEntry = { id: `tx_${doc.id}_charge`, at: now, amount: -lessonPrice, type: reason,
            description: lateCanceled ? "Late cancellation lesson charge" : "Lesson deduction", newBalance };
        const accountingUpdate = {
            balance: newBalance,
            transactions: window.firebase.firestore.FieldValue.arrayUnion(txEntry),
            financeUpdatedAt: now,
        };
        transaction.set(accountingRef, accountingUpdate, { merge: true });
        transaction.set(entitlementRef, {
            lessonCredits: Math.max(0, Number(entitlement.lessonCredits || 0) - 1),
            reservedLessonCredits: Math.max(0, Number(entitlement.reservedLessonCredits || 0) - (wasReserved ? 1 : 0)),
            entitlementUpdatedAt: now,
        }, { merge: true });
        transaction.set(bookingRef, {
            balanceChargedAt: now, chargeReason: reason,
            reservationStatus: "consumed", consumedAt: now, consumptionTransactionId: ledgerRef.id, updatedAt: now,
            history: window.firebase.firestore.FieldValue.arrayUnion({ at: now, action: "lesson-consumed", by: "teacher", reason }),
        }, { merge: true });
        transaction.set(ledgerRef, { studentUid: booking.studentUid, bookingId: doc.id, type: "consume", lessonDelta: -1, moneyDelta: -lessonPrice, priceSnapshot: priceSnapshot || null, createdAt: now, effectiveAt: getLessonConsumeAfter(booking) });
        consumed = true;
    });
    return consumed;
}

async function reconcileStudentBalances() {
    if (typeof window.runLessonConsumptionNow !== "function") {
        console.warn("The server-side lesson consumption worker is unavailable; the scheduled worker will retry later.");
        return reconcileStudentBalancesInBrowserFallback();
    }
    let serverResult;
    try {
        serverResult = await window.runLessonConsumptionNow();
    } catch (error) {
        console.warn("Immediate lesson consumption check failed; using the teacher-side transactional recovery.", error);
        return reconcileStudentBalancesInBrowserFallback();
    }
    if (!serverResult?.success) {
        console.warn("Immediate lesson consumption check was deferred; using the teacher-side transactional recovery:", serverResult?.message || "Lesson consumption failed.");
        return reconcileStudentBalancesInBrowserFallback();
    }
    return {
        chargedCount: Number(serverResult.consumption?.consumed || 0),
        missingPriceCount: Number(serverResult.consumption?.failed || 0),
    };
}

async function reconcileStudentBalancesInBrowserFallback() {
    const now = Date.now();
    const docs = await loadBalanceChargeCandidates(now);
    const missingPrice = new Set();
    let chargedCount = 0;
    for (const doc of docs) {
        const booking = doc.data() || {};
        const status = String(booking.status || "booked").toLowerCase();
        const canceledAt = Number(booking.canceledAt || 0);
        const systemConflict = Array.isArray(booking.history) && booking.history.some((item) => item?.action === "calendar-conflict");
        const lateCanceled = status === "canceled" && !systemConflict &&
            String(booking.canceledBy || "student").toLowerCase() === "student" && canceledAt > 0 &&
            Number(booking.slot || 0) - canceledAt < STUDENT_CHANGE_CUTOFF_MS;
        if (!booking.studentUid || booking.balanceChargedAt || booking.balanceCharged) continue;
        if (!isConsumptionEligible(booking, now) && !lateCanceled) continue;
        if (await consumeBookingTransactionally(doc, now, missingPrice)) chargedCount += 1;
    }
    return { chargedCount, missingPriceCount: missingPrice.size, recoveredInBrowser: true };
}

function updateEmailQuotaUi(result) {
    if (!els.appsScriptEmailQuota || !els.appsScriptEmailQuotaValue) return;
    if (!result?.success || !Number.isFinite(Number(result.emailQuotaRemaining))) {
        els.appsScriptEmailQuota.hidden = true;
        return;
    }
    els.appsScriptEmailQuota.hidden = false;
    els.appsScriptEmailQuotaValue.textContent = String(Number(result.emailQuotaRemaining));
}

async function refreshAppsScriptEmailQuota({ silent = true } = {}) {
    if (typeof window.getAppsScriptEmailQuota !== "function") return null;
    const result = await window.getAppsScriptEmailQuota();
    updateEmailQuotaUi(result);
    if (!silent) {
        setStatus(
            els.appsScriptMsg,
            result?.success ? "Email quota refreshed." : (result?.message || "Could not load email quota."),
            result?.success ? "success" : "error"
        );
    }
    return result;
}

async function refreshGoogleCalendarStatus() {
    if (!state.teacherUser || state.teacherRole !== "teacher") {
        setStatus(els.googleCalendarStatus, "Sign in as a teacher to manage Google Calendar.");
        return;
    }
    await ensureGoogleCalendarModuleLoaded();
    const connected = await window.isGoogleCalendarConnected?.();
    const base = connected ? "Google Calendar is connected." : "Google Calendar is not connected.";
    setStatus(els.googleCalendarStatus, [base, state.googleCalendarMessage].filter(Boolean).join(" "));
}

window.updateGoogleCalendarStatusMessage = (message) => {
    state.googleCalendarMessage = message || "";
    refreshGoogleCalendarStatus().catch(console.error);
};

window.refreshGoogleCalendarStatus = refreshGoogleCalendarStatus;

async function savePreplyCalendarId() {
    if (!state.teacherUser) {
        setStatus(els.googleCalendarStatus, "Sign in as a teacher first.", "error");
        return;
    }
    const raw = (els.teacherPreplyCalendarId?.value || "").trim();
    const normalized = window.normalizeCalendarId ? window.normalizeCalendarId(raw) : raw;
    await window.db.collection("teachers").doc(state.teacherUser.uid).set({
        preplyCalendarId: normalized,
        googleCalendar: {
            preplyCalendarId: normalized,
            updatedAt: window.firebase.firestore.FieldValue.serverTimestamp(),
        },
    }, { merge: true });
    window.preplyCalendarId = normalized;
    state.googleCalendarMessage = normalized ? "Preply calendar ID saved." : "Preply calendar ID cleared.";
    await refreshGoogleCalendarStatus();
}

function wireTeacherActions() {
    els.teacherForgotPasswordBtn?.addEventListener("click", async (event) => {
        try {
            await sendPasswordResetLink({
                emailInput: els.teacherEmail,
                statusElement: els.teacherLoginMsg,
                button: event.currentTarget,
            });
        } catch (error) {
            setStatus(els.teacherLoginMsg, error.message || "Could not send password reset email.", "error");
        }
    });

    els.teacherLoginForm?.addEventListener("submit", async (event) => {
        event.preventDefault();
        if (!window.auth) {
            setStatus(els.teacherLoginMsg, "Firebase is not configured.", "error");
            return;
        }
        try {
            setAppLoading(true, "Signing in...");
            setButtonLoading(els.teacherLoginSubmit, true, "Signing in...");
            setStatus(els.teacherLoginMsg, "Signing in...");
            await window.auth.signInWithEmailAndPassword(
                (els.teacherEmail?.value || "").trim(),
                els.teacherPassword?.value || ""
            );
        } catch (error) {
            setStatus(els.teacherLoginMsg, error.message || "Sign-in failed.", "error");
        } finally {
            setAppLoading(false);
            setButtonLoading(els.teacherLoginSubmit, false);
        }
    });

    els.teacherLogoutBtn?.addEventListener("click", async () => {
        if (!window.auth) return;
        await withButtonLoading(els.teacherLogoutBtn, "Signing out...", () => window.auth.signOut());
    });

}

function getTeacherActionsContext() {
    return {
        DAY_KEYS,
        cancelBooking,
        clearAllBookings,
        clearTeacherCalendarDropPreview,
        closeStudentLessonsModal,
        commitTeacherCalendarMove,
        createInitialProfileSettings,
        deleteCalendarEventForBooking,
        deleteReviewFromCloud,
        deleteStudentProfile,
        els,
        ensureGoogleCalendarModuleLoaded,
        escapeHtml,
        formatMoney,
        gatherPackagesFromUi,
        getActiveStudentCount,
        getConfiguredLessonPrice,
        getCustomTeacherSlotMs,
        getDefaultBookingSettings,
        getLocalTimezone,
        getTeacherCalendarDropDetails,
        getTeacherTimezone,
        getTeacherTimezoneMode,
        isAlreadyDeletedCalendarEvent,
        isValidTimezone,
        markBookingCompleted,
        markStudentTrialUsed,
        normalizeMeetingUrl,
        openClassroomDirectly,
        openRescheduleModal,
        openStudentLessonsModal,
        openTeacherCalendarCreateModal,
        reconcileStudentBalances,
        refreshAppsScriptEmailQuota,
        refreshGoogleCalendarStatus,
        refreshRuntimeBusyBlocks,
        refreshTeacherBookings,
        refreshTeacherStudents,
        refundedLessonCount,
        removeImportedCalendarExceptions,
        renderBookingCalendar,
        renderExceptions,
        renderProfileUi,
        renderReviewsUi,
        renderTeacherPackagesUi,
        renderTeacherWeekCalendar,
        repairApprovedPackageCredits,
        rescheduleTeacherBooking,
        resetStudentFreeTrial,
        resizeImageToDataUrl,
        resizeTeacherBooking,
        rotateFuturePricingVersions,
        saveCloudProfileSettings,
        saveCourseOffers,
        saveLocalProfileSettings,
        saveLocalReviews,
        savePreplyCalendarId,
        saveStudentFinance,
        saveTeacherContactSettings,
        saveTeacherPackages,
        saveTeacherSettings,
        sendWhatsAppReminder,
        setAppLoading,
        setButtonLoading,
        setStatus,
        showAppConfirm,
        showTeacherBookingDetails,
        showTeacherCalendarDropPreview,
        startPreplyStatisticsAutoSync,
        state,
        switchTeacherTab,
        syncPreplyStatistics,
        syncTeacherFormFields,
        syncTeacherTimezoneUi,
        toMoneyValue,
        updateAvatarPreview,
        updateEmailQuotaUi,
        updateStudentOfferUi,
        updateTeacherOverviewStats,
        validPrice,
        withButtonLoading,
    };
}

function showScreen(screenId) {
    if (screenId === "teacher-screen" && (!state.teacherUser || state.teacherRole !== "teacher")) {
        els.teacherLoginModal?.classList.add("modal--open");
        return;
    }
    document.querySelectorAll(".app-screen").forEach((screen) => {
        screen.classList.toggle("app-screen--active", screen.id === screenId);
    });
    document.querySelectorAll(".nav-link").forEach((button) => {
        button.classList.toggle("is-active", button.getAttribute("data-target") === screenId);
    });
    if (screenId === "student-screen") {
        stopTeacherCalendarAutoRefresh();
        stopTeacherBookingsListener();
        withAppLoading("Loading available times...", () => ensureBookingCalendarLoaded()).catch(console.error);
        startGoogleBusyAutoRefresh();
    } else if (screenId === "teacher-screen") {
        stopGoogleBusyAutoRefresh();
        startTeacherCalendarAutoRefresh();
        startTeacherBookingsListener();
        refreshTeacherCalendarAutomatically({ force: true }).catch(console.error);
    } else {
        stopGoogleBusyAutoRefresh();
        stopTeacherCalendarAutoRefresh();
        stopTeacherBookingsListener();
    }
}

async function handleAuthState(user) {
    stopStudentProfileListener();
    stopStudentBookingsListener();
    stopBalanceReconcileAutoRefresh();
    stopTeacherLessonFeedbackListener();
    stopPreplyStatisticsAutoSync();
    stopGoogleBusyAutoRefresh();
    stopTeacherCalendarAutoRefresh();
    stopTeacherBookingsListener();
    state.currentUser = user || null;
    state.currentRole = "";
    state.studentProfile = null;
    state.studentEntitlement = null;
    state.teacherUser = null;
    state.teacherRole = "";
    state.publicSettingsLoaded = false;
    state.bookingCalendarLoaded = false;
    state.publicSettingsInFlight = null;
    state.bookingCalendarInFlight = null;
    state.busyBlocksRangeDays = 0;

    if (!user) {
        studentBookingsUiMod?.clearUpcomingBannerInterval();
        teacherCalendarMod?.clearTeacherUpcomingBanner();
        const bannerEl = document.getElementById("upcomingLessonBanner");
        if (bannerEl) {
            bannerEl.style.display = "none";
            bannerEl.innerHTML = "";
        }
        const teacherBannerEl = document.getElementById("teacherUpcomingLessonBanner");
        if (teacherBannerEl) {
            teacherBannerEl.style.display = "none";
            teacherBannerEl.innerHTML = "";
        }
        if (els.teacherDashboard) els.teacherDashboard.hidden = true;
        if (els.teacherAuthBadge) els.teacherAuthBadge.textContent = "Signed out";
        setStatus(els.teacherAuthMsg, "Sign in to access teacher controls.");
        setStatus(els.teacherLoginMsg, "");
        updateStudentAuthUi();
        showScreen("welcome-screen");
        return;
    }

    const resolved = await resolveUserRole({
        db: window.db,
        uid: user.uid,
        email: user.email,
        savedRole: "",
        fallbackRole: "",
    });
    state.currentRole = resolved.role || "student";
    state.studentProfile = resolved.data || {};

    if (state.currentRole !== "teacher") {
        if (els.teacherDashboard) els.teacherDashboard.hidden = true;
        if (els.teacherAuthBadge) els.teacherAuthBadge.textContent = "Signed out";
        setStatus(els.teacherAuthMsg, "Sign in to access teacher controls.");
        setStatus(els.teacherLoginMsg, "");
        updateStudentAuthUi();
        syncStudentReviewUi();
        showScreen("student-screen");
        startStudentProfileListener();
        startStudentBookingsListener();
        await Promise.all([
            loadStudentBookings(),
            ensureBookingCalendarLoaded(),
        ]);
        return;
    }

    state.teacherUser = user;
    state.teacherRole = "teacher";
    await ensureTeacherUiInitialized();
    studentBookingsUiMod?.clearUpcomingBannerInterval();
    const bannerEl = document.getElementById("upcomingLessonBanner");
    if (bannerEl) {
        bannerEl.style.display = "none";
        bannerEl.innerHTML = "";
    }
    updateStudentAuthUi();

    await bootstrapTeacherAccess({
        db: window.db,
        firebase: window.firebase,
        uid: user.uid,
        email: user.email,
    });

    if (!els.teacherDashboard) {
        console.warn("Teacher dashboard markup is missing; skipping teacher UI render.");
        return;
    }
    els.teacherDashboard.hidden = false;
    switchTeacherTab(state.activeTeacherTab || "tab-home");
    if (els.teacherAuthBadge) els.teacherAuthBadge.textContent = user.email || "Teacher";
    setStatus(els.teacherAuthMsg, "Teacher access active.", "success");
    setStatus(els.teacherLoginMsg, "");
    els.teacherLoginModal?.classList.remove("modal--open");

    const teacherDoc = await window.db.collection("teachers").doc(user.uid).get();
    const teacherData = teacherDoc.exists ? (teacherDoc.data() || {}) : {};
    const teacherAccountingDoc = await window.db.collection("teacherAccounting").doc("global").get();
    const legacyDefaultPrice = String(state.profileSettings?.rateText || "").replace(/,/g, "").match(/\d+(?:\.\d+)?/);
    state.defaultLessonPrice = validPrice(teacherAccountingDoc.data()?.defaultLessonPrice) || validPrice(legacyDefaultPrice?.[0]) || 15;
    if (!teacherAccountingDoc.exists) {
        await window.db.collection("teacherAccounting").doc("global").set({ defaultLessonPrice: state.defaultLessonPrice, currency: "USD", migratedAt: Date.now() });
    }
    await migrateLegacyFinancialPrivacy();
    await migrateConsumptionDueAt();
    await normalizeCanceledFreeTrialConsumption();
    const normalizedLegacyReservations = await reconcileLegacyFutureReservations();
    if (normalizedLegacyReservations > 0) {
        console.info(`Reserved ${normalizedLegacyReservations} legacy future lesson${normalizedLegacyReservations === 1 ? "" : "s"} without charging the student.`);
    }
    const repairedLegacyLessons = await repairLegacyFailedConsumption();
    if (repairedLegacyLessons > 0) {
        console.info(`Re-queued ${repairedLegacyLessons} legacy lesson${repairedLegacyLessons === 1 ? "" : "s"} for safe one-time consumption.`);
    }
    state.teacherCalendarStatistics = teacherData.calendarStatistics || {};
    renderPreplyStatisticsSummary(state.teacherCalendarStatistics);
    if (els.teacherAppsScriptUrl) els.teacherAppsScriptUrl.value = teacherData.appsScript?.webAppUrl || "";
    if (els.teacherPreplyCalendarId) {
        els.teacherPreplyCalendarId.value = teacherData.preplyCalendarId || teacherData.googleCalendar?.preplyCalendarId || "";
    }
    await refreshTeacherDashboard();
    startTeacherCalendarAutoRefresh();
    startTeacherBookingsListener();
    stopTeacherLessonFeedbackListener();
    if (teacherData.calendarStatistics?.initialized === true) {
        const lastStatisticsSync = Number(teacherData.calendarStatistics?.lastSyncedAt || 0);
        if (Date.now() - lastStatisticsSync >= 24 * 60 * 60 * 1000) {
            syncPreplyStatistics().catch((error) => {
                console.warn("Initial Preply statistics refresh failed.", error);
            });
        }
        startPreplyStatisticsAutoSync();
    }
    startBalanceReconcileAutoRefresh();
    refreshAppsScriptEmailQuota().catch(console.error);
    showScreen("teacher-screen");
}

function buildTeacherScheduleUi() {
    renderTeacherDays();
}

let teacherUiInitialized = false;
let teacherDashboardActionsPromise = null;
let teacherStylesLoaded = false;
let teacherCalendarMod = null;
let teacherAnalyticsCtrl = null;
let studentActionsMod = null;
let studentBookingsUiMod = null;

async function openTeacherAnalyticsTab() {
    if (!teacherAnalyticsCtrl) {
        const mod = await import("./modules/teacher/teacherAnalytics.js?v=20261225-analytics");
        teacherAnalyticsCtrl = mod.createTeacherAnalyticsController();
    }
    return teacherAnalyticsCtrl.open();
}

function getSharedModuleContext() {
    return {
        LESSON_FEEDBACK_METRICS,
        MIN_BOOKING_LEAD_MINUTES,
        STUDENT_CHANGE_CUTOFF_MS,
        addDaysToDateKey,
        addReviewToCloud,
        bookingDeps,
        buildPayPalPackageUrl,
        buildWhatsAppUrl,
        cancelStudentBooking,
        clearTeacherCalendarSelectionPreview,
        closeClassroomModal,
        closeRescheduleModal,
        commitBookingWithBilling,
        commitTeacherBookingWithClaims,
        confirmStudentCancellation,
        countReservedPaidLessons,
        createCalendarEventForBooking,
        getCurrentClassroomBooking: () => currentClassroomBooking,
        els,
        ensureBookingCalendarLoaded,
        escapeHtml,
        findBookingConflict,
        findTeacherLessonConflict,
        formatDateKey,
        formatMoney,
        formatSlotTime,
        formatTimezoneGmt,
        formatWeekRangeLabel,
        getActiveStudentCount,
        getAvailableSlots,
        getClassroomMeetingUrl,
        getConfiguredLessonPrice,
        getDateKey,
        getDisplayTimezone,
        getLessonAccessState,
        getLessonEndMs,
        getLessonEntryLabel,
        getLocalTimezone,
        getModalCustomSlotMs,
        getSchedulableSlots,
        getScheduleStartDateKey,
        getStudentBillingForBooking,
        getStudentName,
        getStudentPhone,
        getStudentTotalLessonCredits,
        getTeacherCalendarDropDetails,
        getTeacherSchedulingStudents,
        getTeacherTimezone,
        getUpcomingRelativeTime,
        getWeeklyRecurringSlot,
        getZonedParts,
        hideLessonFeedbackCard,
        isFreeTrialEligible,
        isLessonHistorical,
        isLocalDevHost,
        isStudentSignedIn,
        isUnchargedPaidBooking,
        loadBookingStatus,
        loadStudentBookings,
        loadTeacherSchedulingStudents,
        makeBookingOperationId,
        moveVisibleBookingDay,
        normalizePayPalLink,
        normalizePhoneNumber,
        openClassroomDirectly,
        openLessonFeedbackCard,
        openRescheduleModal,
        parseProfileCounter,
        refreshRuntimeBusyBlocks,
        refreshTeacherBookings,
        refreshTeacherDashboard,
        releaseBookingSlotClaims,
        releaseTeacherCreatedReservation,
        renderBookingCalendar,
        renderLessonFeedbackStars,
        renderPreplyStatisticsSummary,
        renderProfileUi,
        renderRescheduleModalSlots,
        renderReviewsUi,
        requestFullCourseAccess,
        rescheduleStudentBooking,
        rescheduleTeacherBooking,
        saveCloudProfileSettings,
        saveLocalProfileSettings,
        saveLocalReviews,
        sendPasswordResetLink,
        sendWhatsAppReminder,
        setAppLoading,
        setButtonLoading,
        setRescheduleSelectedSlot,
        setSelectedSlot,
        setStatus,
        setStudentAuthMode,
        showAppPrompt,
        showAppToast,
        showBookingCalendarLoading,
        showScreen,
        showTeacherCalendarSelectionPreview,
        startStudentProfileListener,
        state,
        stopStudentProfileListener,
        submitGuestBooking,
        syncBookingGridSelection,
        syncLessonFeedbackPrompt,
        syncPublicStudentCounts,
        syncStudentReviewUi,
        updateBookingDayControls,
        updateBookingSubmitState,
        updateCourseAccessRequestUi,
        updateTeacherOverviewStats,
        validPrice,
        withAppLoading,
        withButtonLoading,
        zonedDateTimeToUtcMs,
    };
}

function ensureStudentModulesInitialized() {
    if (!studentBookingsUiMod) studentBookingsUiMod = createStudentBookingsUiModule(getSharedModuleContext());
    if (!studentActionsMod) studentActionsMod = createStudentActionsModule(getSharedModuleContext());
}

function ensureTeacherStylesLoaded() {
    if (teacherStylesLoaded || typeof document === "undefined") return;
    teacherStylesLoaded = true;
    const link = document.createElement("link");
    link.rel = "stylesheet";
    link.href = "css/teacher.css?v=20261225-split";
    document.head.appendChild(link);
}

function ensureTeacherUiInitialized() {
    ensureTeacherStylesLoaded();
    if (teacherUiInitialized) return teacherDashboardActionsPromise || Promise.resolve();
    teacherUiInitialized = true;
    initializeTeacherTimezoneSelectors();
    buildTeacherScheduleUi();
    teacherDashboardActionsPromise = Promise.all([
        import("./modules/teacher/teacherCalendar.js?v=20261225-split"),
        import("./modules/teacher/teacherDashboardActions.js?v=20261225-split"),
    ])
        .then(([calMod, actionsMod]) => {
            teacherCalendarMod = calMod.createTeacherCalendarModule(getSharedModuleContext());
            actionsMod.wireTeacherDashboardActions(getTeacherActionsContext());
        })
        .catch((error) => {
            console.error("Could not load teacher dashboard modules.", error);
            teacherUiInitialized = false;
            teacherDashboardActionsPromise = null;
        });
    return teacherDashboardActionsPromise;
}

async function init() {
    cacheDom();
    ensureStudentModulesInitialized();
    syncResponsiveWelcomeLayout();
    window.addEventListener("resize", syncResponsiveWelcomeLayout);
    initializeStudentTimezoneSelector();
    renderReviewsUi();
    updateStudentOfferUi();
    loadPublicLessonFeedbackSummary().catch(console.error);
    syncStudentReviewUi();
    setStudentAuthMode("login");
    updateStudentAuthUi();
    wireStudentActions();
    wireTeacherActions();
    showScreen("welcome-screen");

    if (!window.db || !window.auth) {
        setStatus(els.bookingMsg, "Firebase config is missing. Check js/config.js.", "error");
        return;
    }

    initVisitorAnalytics({ isTeacherSession: () => state.teacherRole === "teacher" });

    loadPublicSettings({ force: true }).catch((error) => {
        console.warn("Could not load public lesson packages.", error);
        updateStudentOfferUi();
    });

    if (new URLSearchParams(window.location.search).get("teacher") === "1") {
        els.teacherLoginModal?.classList.add("modal--open");
    }

    loadCloudProfileSettings(window.db, createInitialProfileSettings()).then(async (cloudProf) => {
        if (cloudProf) {
            if (!cloudProf.bioText || 
                cloudProf.bioText.includes("Modern Standard Arabic (MSA)") || 
                cloudProf.bioText.includes("Hello and welcome! I am Farouq") ||
                cloudProf.quoteArabic?.includes("Welcome! I am Farouq")) {
                const updatedDefault = createInitialProfileSettings();
                cloudProf = {
                    ...cloudProf,
                    bioText: updatedDefault.bioText,
                    quoteArabic: updatedDefault.quoteArabic,
                    headline: updatedDefault.headline
                };
                await saveCloudProfileSettings(window.db, cloudProf).catch(console.error);
            }
            state.profileSettings = cloudProf;
            saveLocalProfileSettings("teacher_profile_v1", cloudProf);
            renderProfileUi();
        }
    }).catch(console.error);

    startPublicProfileListener();

    loadCloudReviews(window.db).then(async (cloudRevs) => {
        const initialRevs = createInitialReviews();
        
        // Clean and validate reviews
        const cleanedInitialRevs = initialRevs.map(r => {
            return {
                id: r.id,
                name: (r.name || "Student").trim(),
                country: (r.country || "🌐 Student").trim(),
                date: (r.date || "Recent").trim(),
                rating: Number(r.rating || 5),
                text: (r.text || "").trim(),
                tag: (r.tag || "Arabic Lesson").trim(),
                avatar: (r.avatar || (r.name ? r.name.substring(0, 2).toUpperCase() : "ST")).trim(),
                source: r.source || "",
                createdAt: r.createdAt || Date.parse(r.date || "") || 0
            };
        });

        // Filter out old Preply reviews
        let filteredRevs = (cloudRevs && cloudRevs.length ? cloudRevs : cleanedInitialRevs)
            .filter(r => !["rev-preply-1", "rev-preply-2", "rev-preply-3"].includes(r.id));

        const canonicalReviews = new Map(cleanedInitialRevs.map((review) => [review.id, review]));
        filteredRevs = filteredRevs.map((review) => {
            const canonical = canonicalReviews.get(review.id);
            if (!canonical) return review;
            return {
                ...review,
                name: canonical.name,
                country: canonical.country,
                date: canonical.date,
                createdAt: canonical.createdAt,
            };
        });

        const cloudIds = new Set(filteredRevs.map(r => r.id));
        if (!cloudRevs || !cloudRevs.length) cleanedInitialRevs.forEach((r) => { if (!cloudIds.has(r.id)) filteredRevs.push(r); });

        filteredRevs.sort((a, b) => {
            const indexA = cleanedInitialRevs.findIndex(ir => ir.id === a.id);
            const indexB = cleanedInitialRevs.findIndex(ir => ir.id === b.id);
            if (indexA !== -1 && indexB !== -1) return indexA - indexB;
            if (indexA !== -1) return -1;
            if (indexB !== -1) return 1;
            return (b.createdAt || 0) - (a.createdAt || 0);
        });

        state.reviews = filteredRevs;
        saveLocalReviews("teacher_reviews_v1", filteredRevs);
        renderReviewsUi();
    }).catch(console.error);

    window.auth.onAuthStateChanged((user) => {
        withAppLoading("Loading account...", () => handleAuthState(user)).catch(console.error);
    });
}

init().catch(console.error);

