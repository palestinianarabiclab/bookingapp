export function createTeacherCalendarModule(ctx) {
    const {
        addDaysToDateKey,
        clearTeacherCalendarSelectionPreview,
        commitTeacherBookingWithClaims,
        createCalendarEventForBooking,
        els,
        escapeHtml,
        findTeacherLessonConflict,
        formatTimezoneGmt,
        getActiveStudentCount,
        getDateKey,
        getDisplayTimezone,
        getLessonAccessState,
        getLessonEntryLabel,
        getScheduleStartDateKey,
        getTeacherCalendarDropDetails,
        getTeacherSchedulingStudents,
        getTeacherTimezone,
        getUpcomingRelativeTime,
        getWeeklyRecurringSlot,
        getZonedParts,
        loadTeacherSchedulingStudents,
        openClassroomDirectly,
        openRescheduleModal,
        parseProfileCounter,
        refreshRuntimeBusyBlocks,
        refreshTeacherBookings,
        releaseBookingSlotClaims,
        releaseTeacherCreatedReservation,
        renderBookingCalendar,
        renderPreplyStatisticsSummary,
        renderProfileUi,
        saveCloudProfileSettings,
        saveLocalProfileSettings,
        setAppLoading,
        setStatus,
        showAppPrompt,
        showTeacherCalendarSelectionPreview,
        state,
        syncPublicStudentCounts,
        updateTeacherOverviewStats,
        withButtonLoading,
        zonedDateTimeToUtcMs,
    } = ctx;

    let teacherUpcomingBannerInterval = null;

    function showTeacherBookingDetails(bookingId, booking) {
        document.getElementById("teacherCalendarDetailsModal")?.remove();
        const timezone = state.bookingSettings?.timezone || getTeacherTimezone();
        const studentTimezone = booking.studentTimeZone || getDisplayTimezone();
        const modal = document.createElement("div");
        modal.id = "teacherCalendarDetailsModal";
        modal.className = "teacher-calendar-details-modal";
        modal.innerHTML = `
            <div class="teacher-calendar-details-card" role="dialog" aria-modal="true" aria-labelledby="teacherCalendarDetailsTitle">
                <button type="button" class="teacher-calendar-details-close" aria-label="Close">&times;</button>
                <span class="teacher-calendar-details-kicker">${booking.isFreeTrial ? "Trial lesson" : "Student lesson"}</span>
                <h3 id="teacherCalendarDetailsTitle">${escapeHtml(booking.name || "Student")}</h3>
                <dl>
                    <div><dt>Teacher time</dt><dd>${escapeHtml(new Date(booking.slot).toLocaleString([], { dateStyle: "medium", timeStyle: "short", timeZone: timezone }))}</dd></div>
                    <div><dt>Student time</dt><dd>${escapeHtml(new Date(booking.slot).toLocaleString([], { dateStyle: "medium", timeStyle: "short", timeZone: studentTimezone }))}</dd></div>
                    <div><dt>Email</dt><dd>${escapeHtml(booking.email || "Not provided")}</dd></div>
                    <div><dt>Phone</dt><dd>${escapeHtml(booking.phone || "Not provided")}</dd></div>
                </dl>
                <div class="action-row">
                    <button type="button" class="btn btn--primary" data-details-action="reschedule">Reschedule</button>
                    <button type="button" class="btn btn--outline" data-details-action="repeat">Repeat weekly</button>
                    <button type="button" class="btn btn--outline" data-details-action="close">Close</button>
                </div>
            </div>
        `;
        document.body.appendChild(modal);
        const close = () => modal.remove();
        modal.addEventListener("click", async (event) => {
            if (event.target === modal || event.target.closest(".teacher-calendar-details-close") || event.target.closest("[data-details-action='close']")) {
                close();
                return;
            }
            if (event.target.closest("[data-details-action='reschedule']")) {
                close();
                await openRescheduleModal({
                    role: "teacher",
                    bookingId,
                    booking: { ...booking, id: bookingId },
                    allowCustom: true,
                });
                return;
            }
            if (event.target.closest("[data-details-action='repeat']")) {
                const promptVal = await showAppPrompt("How many additional weekly lessons? Enter 1–12.", "4", { title: "Repeat Weekly Lesson", confirmText: "Create lessons", inputType: "number", min: 1, max: 12 });
                if (promptVal === null) return;
                const requestedCount = Number(promptVal);
                if (!Number.isInteger(requestedCount) || requestedCount < 1 || requestedCount > 12) return;
                close();
                try {
                    setAppLoading(true, "Creating weekly lessons...");
                    const result = await createWeeklyRecurringLessons(booking, requestedCount);
                    await refreshRuntimeBusyBlocks({ force: true });
                    await refreshTeacherBookings();
                    await renderBookingCalendar();
                    setStatus(
                        els.teacherBookingMsg,
                        `Created ${result.createdCount} weekly lesson${result.createdCount === 1 ? "" : "s"}.`,
                        "success"
                    );
                } catch (error) {
                    setStatus(els.teacherBookingMsg, error.message || "Could not create recurring lessons.", "error");
                } finally {
                    setAppLoading(false);
                }
            }
        });
    }

    async function createWeeklyRecurringLessons(booking, additionalCount) {
        const timezone = state.bookingSettings?.timezone || getTeacherTimezone();
        const durationMinutes = Number(booking.durationMinutes || booking.slotMinutes || state.bookingSettings?.slotMinutes || 50);
        const candidateSlots = [];
        for (let index = 1; index <= additionalCount; index += 1) {
            const slot = getWeeklyRecurringSlot(Number(booking.slot || 0), index, timezone);
            const conflict = await findTeacherLessonConflict(slot, durationMinutes);
            if (conflict) throw new Error(`Week ${index} overlaps another student lesson.`);
            candidateSlots.push(slot);
        }

        let createdCount = 0;
        for (const slot of candidateSlots) {
            const bookingRef = window.db.collection("bookings").doc();
            const createdAt = Date.now();
            const recurringBooking = {
                slot,
                durationMinutes,
                name: booking.name || "Student",
                email: booking.email || "",
                phone: booking.phone || "",
                notes: booking.notes || "",
                status: "booked",
                createdAt,
                updatedAt: createdAt,
                calendarSynced: false,
                calendarSyncState: "pending-create",
                calendarSyncAttempts: 0,
                consumeAfter: slot + durationMinutes * 60000,
                consumptionDueAt: slot + durationMinutes * 60000,
                consumptionState: "pending",
                consumptionLastError: "",
                consumptionAttempts: 0,
                googleCalendarEventId: "",
                meetingUrl: "",
                source: "teacher",
                reason: booking.reason || "",
                reasonLabels: Array.isArray(booking.reasonLabels) ? booking.reasonLabels : [],
                level: booking.level || "",
                lessonsPerMonth: booking.lessonsPerMonth || "",
                studentTimeZone: booking.studentTimeZone || getDisplayTimezone(),
                studentLocale: booking.studentLocale || "",
                countryHint: booking.countryHint || "",
                studentUid: booking.studentUid || "",
                timezone,
                isFreeTrial: false,
                pricingVersion: String(booking.pricingVersion || "legacy-unpriced"),
                history: [{
                    at: createdAt,
                    action: "created_recurring",
                    by: "teacher",
                }],
            };
            const publicBooking = {
                slot,
                durationMinutes,
                status: "booked",
                createdAt,
                updatedAt: createdAt,
                calendarSynced: false,
                source: "teacher",
            };
            await commitTeacherBookingWithClaims(bookingRef, recurringBooking, publicBooking);

            const calendarResult = await createCalendarEventForBooking(bookingRef.id, recurringBooking, slot);
            if (calendarResult?.success === false) {
                const canceledAt = Date.now();
                const cancelBatch = window.db.batch();
                cancelBatch.set(bookingRef, {
                    status: "canceled",
                    updatedAt: canceledAt,
                    calendarSynced: false,
                    canceledAt,
                    canceledBy: "teacher",
                    reservationStatus: "released",
                    reservationReleasedAt: canceledAt,
                    consumptionDueAt: null,
                    consumptionState: "released",
                }, { merge: true });
                cancelBatch.set(window.db.collection("publicBookings").doc(bookingRef.id), {
                    status: "canceled",
                    updatedAt: canceledAt,
                    calendarSynced: false,
                }, { merge: true });
                await cancelBatch.commit();
                await releaseBookingSlotClaims(bookingRef.id, recurringBooking);
                await releaseTeacherCreatedReservation(recurringBooking);
                throw new Error(calendarResult.message || "Google Calendar rejected a recurring lesson.");
            }
            await bookingRef.set({
                calendarSynced: true,
                calendarSyncState: "synced",
                calendarLastSyncedAt: Date.now(),
                calendarLastCheckedAt: Date.now(),
                calendarSyncLastError: "",
                googleCalendarEventId: calendarResult.eventId || "",
                meetingUrl: calendarResult.meetingUrl || "",
                updatedAt: Date.now(),
            }, { merge: true });
            await window.db.collection("publicBookings").doc(bookingRef.id).set({
                calendarSynced: true,
                updatedAt: Date.now(),
            }, { merge: true });
            createdCount += 1;
        }
        return { createdCount };
    }

    async function createTeacherLessonForStudent(student, slot, durationMinutes) {
        const email = String(student.email || "").trim();
        const studentUid = student.uid || student.id || student.studentUid || "";
        if (!email || !studentUid) {
            throw new Error("The selected student needs a valid account and email.");
        }
        const conflict = await findTeacherLessonConflict(slot, durationMinutes);
        if (conflict) throw new Error("Another student lesson already occupies that time.");
        const bookingRef = window.db.collection("bookings").doc();
        const createdAt = Date.now();
        const timezone = state.bookingSettings?.timezone || getTeacherTimezone();
        const bookingData = {
            slot,
            durationMinutes,
            name: student.name || student.displayName || email,
            email,
            phone: student.phone || "",
            notes: "Scheduled directly by the teacher.",
            status: "booked",
            createdAt,
            updatedAt: createdAt,
            calendarSynced: false,
            calendarSyncState: "pending-create",
            calendarSyncAttempts: 0,
            consumeAfter: slot + durationMinutes * 60000,
            consumptionDueAt: slot + durationMinutes * 60000,
            consumptionState: "pending",
            consumptionLastError: "",
            consumptionAttempts: 0,
            googleCalendarEventId: "",
            meetingUrl: "",
            source: "teacher",
            reason: "Teacher scheduled lesson",
            reasonLabels: ["Teacher scheduled"],
            level: student.level || "",
            lessonsPerMonth: student.lessonsPerMonth || "",
            studentTimeZone: student.timezone || student.studentTimeZone || getDisplayTimezone(),
            studentLocale: student.locale || "",
            countryHint: student.country || "",
            studentUid,
            timezone,
            isFreeTrial: false,
            pricingVersion: String(student.pricingVersion || "legacy-unpriced"),
            history: [{
                at: createdAt,
                action: "created_by_teacher",
                by: "teacher",
            }],
        };
        const publicBookingData = {
            slot,
            durationMinutes,
            status: "booked",
            createdAt,
            updatedAt: createdAt,
            calendarSynced: false,
            source: "teacher",
        };
        await commitTeacherBookingWithClaims(bookingRef, bookingData, publicBookingData);

        const calendarResult = await createCalendarEventForBooking(bookingRef.id, bookingData, slot);
        if (calendarResult?.success === false) {
            const canceledAt = Date.now();
            const cancelBatch = window.db.batch();
            cancelBatch.set(bookingRef, {
                status: "canceled",
                updatedAt: canceledAt,
                canceledAt,
                canceledBy: "teacher",
                reservationStatus: "released",
                reservationReleasedAt: canceledAt,
                consumptionDueAt: null,
                consumptionState: "released",
            }, { merge: true });
            cancelBatch.set(window.db.collection("publicBookings").doc(bookingRef.id), {
                status: "canceled",
                updatedAt: canceledAt,
            }, { merge: true });
            await cancelBatch.commit();
            await releaseBookingSlotClaims(bookingRef.id, bookingData);
            await releaseTeacherCreatedReservation(bookingData);
            throw new Error(calendarResult.message || "Google Calendar rejected the lesson.");
        }
        const syncedAt = Date.now();
        const syncBatch = window.db.batch();
        syncBatch.set(bookingRef, {
            calendarSynced: true,
            calendarSyncState: "synced",
            calendarLastSyncedAt: syncedAt,
            calendarLastCheckedAt: syncedAt,
            calendarSyncLastError: "",
            googleCalendarEventId: calendarResult.eventId || "",
            meetingUrl: calendarResult.meetingUrl || "",
            updatedAt: syncedAt,
        }, { merge: true });
        syncBatch.set(window.db.collection("publicBookings").doc(bookingRef.id), {
            calendarSynced: true,
            updatedAt: syncedAt,
        }, { merge: true });
        await syncBatch.commit();
        return { bookingId: bookingRef.id };
    }

    function openTeacherCalendarCreateModal(slot, { column = null, details = null } = {}) {
        document.getElementById("teacherCalendarCreateModal")?.remove();
        let students = getTeacherSchedulingStudents();
        const timezone = state.bookingSettings?.timezone || getTeacherTimezone();
        const defaultDuration = Number(state.bookingSettings?.slotMinutes || 50);
        const dateKey = getDateKey(new Date(slot), timezone);
        const formatInputTime = (value) => new Date(value).toLocaleTimeString("en-GB", {
            hour: "2-digit",
            minute: "2-digit",
            hourCycle: "h23",
            timeZone: timezone,
        });
        const startTime = formatInputTime(slot);
        const endTime = formatInputTime(slot + 60 * 60000);
        let selectionPreview = showTeacherCalendarSelectionPreview(
            column,
            details || getTeacherCalendarDropDetails(column, 0, { durationMinutes: defaultDuration }),
            "New student lesson"
        );
        const modal = document.createElement("div");
        modal.id = "teacherCalendarCreateModal";
        modal.className = "teacher-calendar-details-modal teacher-calendar-create-modal";
        modal.innerHTML = `
            <form class="teacher-calendar-details-card teacher-calendar-create-card">
                <button type="button" class="teacher-calendar-details-close" aria-label="Close">&times;</button>
                <span class="teacher-calendar-details-kicker" data-create-kicker>Student lesson</span>
                <h3>${escapeHtml(new Date(slot).toLocaleString([], { dateStyle: "medium", timeStyle: "short", timeZone: timezone }))}</h3>
                <label class="field">
                    <span>What do you want to add?</span>
                    <select name="entryType">
                        <option value="lesson">Student lesson</option>
                        <option value="busy">Busy time</option>
                    </select>
                </label>
                <label class="field" data-create-student-field>
                    <span>Student</span>
                    <select name="studentId" required>
                        <option value="">Choose a student</option>
                        ${students.map((student) => `<option value="${escapeHtml(student.id)}">${escapeHtml(student.name || student.email || "Student")} · ${escapeHtml(student.email || "")}</option>`).join("")}
                    </select>
                </label>
                <label class="field" data-create-busy-field hidden>
                    <span data-create-label-text>Busy label</span>
                    <input name="busyTitle" maxlength="120" value="Busy" />
                </label>
                <label class="field" data-create-duration-field>
                    <span>Lesson duration</span>
                    <select name="durationMinutes">
                        ${[30, 45, 50, 60, 75, 90, 120].map((minutes) => `<option value="${minutes}" ${minutes === defaultDuration ? "selected" : ""}>${minutes} minutes</option>`).join("")}
                    </select>
                </label>
                <div class="inline-fields" data-create-busy-time-fields hidden>
                    <label class="field">
                        <span>Busy from</span>
                        <input name="busyStart" type="time" step="300" value="${startTime}" />
                    </label>
                    <label class="field">
                        <span>Busy until</span>
                        <input name="busyEnd" type="time" step="300" value="${endTime}" />
                    </label>
                </div>
                <p class="status-line" data-create-status></p>
                <div class="action-row">
                    <button type="submit" class="btn btn--primary">Add to calendar</button>
                    <button type="button" class="btn btn--outline" data-create-close>Cancel</button>
                </div>
            </form>
        `;
        document.body.appendChild(modal);
        const form = modal.querySelector("form");
        const typeSelect = form.querySelector("[name='entryType']");
        const studentSelect = form.querySelector("[name='studentId']");
        const studentField = form.querySelector("[data-create-student-field]");
        const renderStudentOptions = (list) => {
            if (!studentSelect) return;
            const currentValue = studentSelect.value;
            studentSelect.innerHTML = [
                `<option value="">${list.length ? "Choose a student" : "No students found"}</option>`,
                ...list.map((student) => `<option value="${escapeHtml(student.id)}">${escapeHtml(student.name || student.email || "Student")} · ${escapeHtml(student.email || "")}</option>`),
            ].join("");
            if (currentValue) studentSelect.value = currentValue;
        };
        if (!students.length) {
            if (studentSelect) {
                studentSelect.innerHTML = `<option value="">Loading students...</option>`;
                studentSelect.disabled = true;
            }
            loadTeacherSchedulingStudents().then((loaded) => {
                students = loaded;
                if (!document.body.contains(modal)) return;
                renderStudentOptions(students);
                if (studentSelect) studentSelect.disabled = false;
            }).catch((err) => {
                console.warn("Failed to load students for calendar modal.", err);
                if (!document.body.contains(modal)) return;
                renderStudentOptions([]);
                if (studentSelect) studentSelect.disabled = false;
            });
        }
        const busyField = form.querySelector("[data-create-busy-field]");
        const durationField = form.querySelector("[data-create-duration-field]");
        const busyTimeFields = form.querySelector("[data-create-busy-time-fields]");
        const kicker = form.querySelector("[data-create-kicker]");
        const close = () => {
            clearTeacherCalendarSelectionPreview();
            modal.remove();
        };
        const getBusyRange = () => {
            const [year, month, day] = dateKey.split("-").map(Number);
            const [startHour, startMinute] = String(form.elements.busyStart.value || "").split(":").map(Number);
            const [endHour, endMinute] = String(form.elements.busyEnd.value || "").split(":").map(Number);
            if (![startHour, startMinute, endHour, endMinute].every(Number.isFinite)) return null;
            const busySlot = zonedDateTimeToUtcMs(timezone, year, month, day, startHour, startMinute);
            const busyEnd = zonedDateTimeToUtcMs(timezone, year, month, day, endHour, endMinute);
            if (busyEnd <= busySlot) return null;
            return {
                slot: busySlot,
                durationMinutes: Math.round((busyEnd - busySlot) / 60000),
                top: startHour * 60 + startMinute - Number(column?.dataset.calendarStartHour || 0) * 60,
                height: Math.round((busyEnd - busySlot) / 60000),
            };
        };
        const updateSelectionPreview = () => {
            if (!column) return;
            const isBusy = typeSelect.value === "busy";
            let previewDetails;
            let label;
            if (isBusy) {
                previewDetails = getBusyRange();
                label = form.elements.busyTitle.value.trim() || "Busy";
            } else {
                const durationMinutes = Number(form.elements.durationMinutes.value || defaultDuration);
                previewDetails = {
                    ...(details || {}),
                    slot,
                    height: durationMinutes,
                };
                const selectedStudent = students.find((item) => item.id === form.elements.studentId.value);
                label = selectedStudent
                    ? `Lesson with ${selectedStudent.name || selectedStudent.email || "student"}`
                    : "New student lesson";
            }
            if (!previewDetails) {
                clearTeacherCalendarSelectionPreview();
                selectionPreview = null;
                return;
            }
            selectionPreview = showTeacherCalendarSelectionPreview(column, previewDetails, label);
        };
        const syncType = () => {
            const isBusy = typeSelect.value === "busy";
            studentField.hidden = isBusy;
            busyField.hidden = !isBusy;
            durationField.hidden = isBusy;
            busyTimeFields.hidden = !isBusy;
            studentField.style.display = isBusy ? "none" : "";
            busyField.style.display = isBusy ? "" : "none";
            durationField.style.display = isBusy ? "none" : "";
            busyTimeFields.style.display = isBusy ? "grid" : "none";
            kicker.textContent = isBusy ? "Busy time" : "Student lesson";
            form.querySelector("[name='studentId']").required = !isBusy;
            updateSelectionPreview();
        };
        typeSelect.addEventListener("change", syncType);
        form.elements.studentId.addEventListener("change", updateSelectionPreview);
        form.elements.durationMinutes.addEventListener("change", updateSelectionPreview);
        form.elements.busyTitle.addEventListener("input", updateSelectionPreview);
        form.elements.busyStart.addEventListener("input", updateSelectionPreview);
        form.elements.busyEnd.addEventListener("input", updateSelectionPreview);
        modal.addEventListener("click", (event) => {
            if (event.target === modal || event.target.closest(".teacher-calendar-details-close") || event.target.closest("[data-create-close]")) close();
        });
        form.addEventListener("submit", async (event) => {
            event.preventDefault();
            const submitButton = event.submitter;
            const busyRange = typeSelect.value === "busy" ? getBusyRange() : null;
            const selectedSlot = busyRange?.slot || slot;
            const durationMinutes = busyRange?.durationMinutes || Number(form.elements.durationMinutes.value || defaultDuration);
            try {
                await withButtonLoading(submitButton, "Adding...", async () => {
                    if (typeSelect.value === "busy") {
                        if (!busyRange) throw new Error("Choose a valid busy start and end time.");
                        const result = await window.createBusyBlockViaAppsScript?.({
                            slot: selectedSlot,
                            durationMinutes,
                            title: form.elements.busyTitle.value || "Busy",
                        });
                        if (!result?.success) throw new Error(result?.message || "Could not add busy time.");
                    } else {
                        const selectedStudentId = form.elements.studentId.value;
                        const student = students.find((item) => item.id === selectedStudentId)
                            || getTeacherSchedulingStudents().find((item) => item.id === selectedStudentId);
                        if (!student) throw new Error("Choose a student first.");
                        await createTeacherLessonForStudent(student, selectedSlot, durationMinutes);
                    }
                    await refreshRuntimeBusyBlocks({ force: true });
                    await refreshTeacherBookings();
                    await renderBookingCalendar();
                });
                setStatus(
                    els.teacherBookingMsg,
                    typeSelect.value === "busy"
                        ? "Busy time added to Google Calendar and student availability."
                        : "Lesson created in the student schedule and Google Calendar.",
                    "success"
                );
                close();
            } catch (error) {
                setStatus(form.querySelector("[data-create-status]"), error.message || "Could not add the calendar entry.", "error");
            }
        });
        syncType();
    }

    function renderTeacherUpcomingLessonBanner() {
        const bannerEl = document.getElementById("teacherUpcomingLessonBanner");
        if (!bannerEl) return;

        if (teacherUpcomingBannerInterval) {
            clearInterval(teacherUpcomingBannerInterval);
            teacherUpcomingBannerInterval = null;
        }

        const bookings = state.bookingCache instanceof Map
            ? Array.from(state.bookingCache.values())
            : (Array.isArray(state.bookingCache) ? state.bookingCache : []);

        if (!bookings || !bookings.length) {
            bannerEl.style.display = "none";
            bannerEl.innerHTML = "";
            return;
        }

        const now = Date.now();
        const cutoffMs = 15 * 60 * 60 * 1000;

        const activeAndFuture = bookings.filter((b) => {
            const status = (b.status || "").toLowerCase();
            if (status === "canceled" || status === "completed") return false;

            const slotStart = Number(b.slot || b.timeSlot || 0);
            if (!slotStart) return false;
            const slotEnd = slotStart + Number(b.durationMinutes || 50) * 60 * 1000;

            if (now >= slotStart && now < slotEnd) return true;
            if (slotStart > now && (slotStart - now) <= cutoffMs) return true;

            return false;
        });

        if (!activeAndFuture.length) {
            bannerEl.style.display = "none";
            bannerEl.innerHTML = "";
            return;
        }

        // Sort ascending to get the earliest upcoming booking
        activeAndFuture.sort((a, b) => Number(a.slot || a.timeSlot || 0) - Number(b.slot || b.timeSlot || 0));
        const nextBooking = activeAndFuture[0];
        const slotStart = Number(nextBooking.slot || nextBooking.timeSlot);
        const slotEnd = slotStart + Number(nextBooking.durationMinutes || 50) * 60 * 1000;

        bannerEl.style.display = "block";

        const updateBannerContent = () => {
            const currentNow = Date.now();
            if (currentNow >= slotEnd) {
                renderTeacherUpcomingLessonBanner();
                return;
            }
            const isLive = currentNow >= slotStart && currentNow < slotEnd;
            const accessState = getLessonAccessState(slotStart, currentNow);
            let countdownText = "";
            let pulseClass = "";

            const timezone = getTeacherTimezone();
            const dateStr = new Date(slotStart).toLocaleDateString("en-US", {
                weekday: "long",
                month: "short",
                day: "numeric",
                timeZone: timezone
            });
            const startTimeStr = new Date(slotStart).toLocaleTimeString("en-US", {
                hour: "2-digit",
                minute: "2-digit",
                hour12: false,
                timeZone: timezone
            });
            const endTimeStr = new Date(slotEnd).toLocaleTimeString("en-US", {
                hour: "2-digit",
                minute: "2-digit",
                hour12: false,
                timeZone: timezone
            });
            const fullTimeStr = `${startTimeStr} – ${endTimeStr}`;

            const studentName = nextBooking.name || nextBooking.studentName || "Student";
            const studentInitial = (studentName.trim()[0] || "S").toUpperCase();
            const studentEmail = nextBooking.email || nextBooking.studentEmail || "";

            if (isLive) {
                const minsActive = Math.floor((currentNow - slotStart) / 60000);
                countdownText = `🔴 Arabic Lesson with ${escapeHtml(studentName)} is LIVE NOW! Started ${minsActive} min${minsActive === 1 ? "" : "s"} ago.`;
                pulseClass = "pulse-active";
            } else {
                countdownText = `Upcoming lesson with ${escapeHtml(studentName)}: ${getUpcomingRelativeTime(slotStart)}`;
                const timeToStart = slotStart - currentNow;
                if (timeToStart <= 15 * 60 * 1000) {
                    pulseClass = "pulse-active";
                }
            }

            bannerEl.innerHTML = `
                <div class="upcoming-banner-card" style="border: 2px solid var(--primary); background: linear-gradient(135deg, #ffffff, #f0fdf4);">
                    <div class="upcoming-banner-main" style="display: flex; flex-direction: column; gap: 8px;">
                        <div style="display: flex; align-items: center; gap: 12px; margin-bottom: 4px;">
                            <div style="width: 46px; height: 46px; background: var(--primary); color: #fff; display: flex; align-items: center; justify-content: center; font-weight: 800; font-size: 1.3rem; border-radius: var(--radius-sm); flex-shrink: 0; box-shadow: 0 4px 12px rgba(15,118,110,0.22);">
                                ${escapeHtml(studentInitial)}
                            </div>
                            <div>
                                <div style="font-size: 0.78rem; text-transform: uppercase; letter-spacing: 0.5px; font-weight: 700; color: #b91c1c; background: #fef2f2; border: 1px solid #fee2e2; padding: 2px 8px; border-radius: 6px; display: inline-block; margin-bottom: 4px;">
                                    ⏰ Next Lesson Notice (Within 12 Hours)
                                </div>
                                <div style="font-weight: 800; font-size: 1.2rem; color: var(--ink); line-height: 1.2;">
                                    Student: ${escapeHtml(studentName)} ${studentEmail ? `<span style="font-size: 0.85rem; font-weight: 500; color: var(--muted);">(${escapeHtml(studentEmail)})</span>` : ""}
                                </div>
                            </div>
                        </div>
                        <div>
                            <div class="upcoming-banner-time" style="font-size: 1.12rem; font-weight: 800; color: var(--ink);">${escapeHtml(fullTimeStr)}</div>
                            <div style="font-size: 0.82rem; color: var(--primary); font-weight: 700; margin-top: -2px; text-transform: uppercase; letter-spacing: 0.4px;">${escapeHtml(dateStr)}</div>
                            <div style="font-size: 0.76rem; color: var(--muted); font-weight: 700; margin-top: 2px;">Timezone: ${escapeHtml(timezone)} (${escapeHtml(formatTimezoneGmt(timezone))})</div>
                            <div class="upcoming-banner-countdown" style="margin: 6px 0 12px 0; font-size: 0.92rem; font-weight: 700; color: var(--muted); display: flex; align-items: center; gap: 6px;">
                                <span style="display: inline-block; width: 8px; height: 8px; border-radius: 50%; background: ${isLive ? '#ef4444' : 'var(--primary)'};"></span>
                                ${countdownText}
                            </div>
                        </div>
                        <div style="display: flex; gap: 10px; flex-wrap: wrap;">
                            <button class="btn upcoming-banner-btn ${pulseClass}" id="teacherBannerJoinBtn" ${accessState.canEnter ? "" : "disabled"} aria-disabled="${accessState.canEnter ? "false" : "true"}">
                                🎓 ${getLessonEntryLabel(accessState)}
                            </button>
                        </div>
                    </div>
                    <!-- Custom Clock Illustration -->
                    <svg width="125" height="125" viewBox="0 0 130 130" fill="none" xmlns="http://www.w3.org/2000/svg" style="align-self: flex-end; margin-left: auto; flex-shrink: 0;">
                        <rect x="25" y="80" width="85" height="40" rx="8" fill="#F59E0B" stroke="var(--ink)" stroke-width="2.5" />
                        <rect x="35" y="105" width="30" height="8" rx="2" fill="#D97706" />
                        <circle cx="80" cy="100" r="6" fill="#0F766E" stroke="var(--ink)" stroke-width="2" />
                        <circle cx="95" cy="100" r="6" fill="#0F766E" stroke="var(--ink)" stroke-width="2" />
                        <rect x="35" y="55" width="60" height="30" rx="6" fill="#C2410C" stroke="var(--ink)" stroke-width="2.5" />
                        <rect x="42" y="60" width="46" height="20" rx="3" fill="#FFFDF9" stroke="var(--ink)" stroke-width="2" />
                        <path d="M65 70 L75 70" stroke="var(--ink)" stroke-width="2.5" stroke-linecap="round" />
                        <path d="M65 70 L65 63" stroke="#C2410C" stroke-width="2" stroke-linecap="round" />
                        <circle cx="65" cy="70" r="2.5" fill="var(--ink)" />
                        <line x1="45" y1="52" x2="40" y2="58" stroke="var(--ink)" stroke-width="3" stroke-linecap="round" />
                        <line x1="85" y1="52" x2="90" y2="58" stroke="var(--ink)" stroke-width="3" stroke-linecap="round" />
                        <circle cx="45" cy="18" r="7" fill="#5F6875" stroke="var(--ink)" stroke-width="2" />
                        <path d="M42 22 L48 28" stroke="var(--ink)" stroke-width="3" />
                        <circle cx="85" cy="18" r="7" fill="#5F6875" stroke="var(--ink)" stroke-width="2" />
                        <path d="M88 22 L82 28" stroke="var(--ink)" stroke-width="3" />
                        <path d="M55 12 H75" stroke="var(--ink)" stroke-width="3" stroke-linecap="round" />
                        <circle cx="65" cy="35" r="20" fill="#0F766E" stroke="var(--ink)" stroke-width="2.5" />
                        <circle cx="65" cy="35" r="15" fill="#FFFDF9" stroke="var(--ink)" stroke-width="2" />
                        <path d="M65 35 L73 38" stroke="var(--ink)" stroke-width="2" stroke-linecap="round" />
                        <path d="M65 35 L60 28" stroke="var(--ink)" stroke-width="2" stroke-linecap="round" />
                        <circle cx="65" cy="35" r="2" fill="var(--ink)" />
                    </svg>
                </div>
            `;

            const btn = bannerEl.querySelector("#teacherBannerJoinBtn");
            if (accessState.canEnter) {
                btn?.addEventListener("click", () => {
                    openClassroomDirectly(nextBooking);
                });
            }
        };

        updateBannerContent();
        teacherUpcomingBannerInterval = setInterval(() => {
            if (!document.hidden) updateBannerContent();
        }, 30000);
    }

    async function syncPreplyStatistics() {
        if (!state.teacherUser || state.teacherRole !== "teacher") {
            throw new Error("Teacher login is required.");
        }
        const teacherRef = window.db.collection("teachers").doc(state.teacherUser.uid);
        const teacherSnap = await teacherRef.get();
        const teacherData = teacherSnap.exists ? (teacherSnap.data() || {}) : {};
        const previous = teacherData.calendarStatistics || {};
        const firstSync = previous.initialized !== true;
        const lastSyncedAt = Number(previous.lastSyncedAt || 0);
        const elapsedDays = lastSyncedAt > 0 ? Math.ceil((Date.now() - lastSyncedAt) / (24 * 60 * 60 * 1000)) : 1;
        const lookbackDays = firstSync ? 730 : Math.min(7, Math.max(2, elapsedDays + 1));
        const result = await window.getPreplyStatisticsViaAppsScript?.({ days: lookbackDays });
        if (!result?.success) {
            throw new Error(result?.message || "Could not load Preply calendar statistics.");
        }
        const currentEventIds = Array.isArray(result.eventIds) ? result.eventIds.map(String) : [];
        const currentStudentKeys = Array.isArray(result.studentKeys) ? result.studentKeys.map(String) : [];
        const existingEventIds = new Set(Array.isArray(previous.processedEventIds) ? previous.processedEventIds.map(String) : []);
        const existingStudentKeys = new Set(Array.isArray(previous.knownStudentKeys) ? previous.knownStudentKeys.map(String) : []);
        const newEventIds = firstSync ? [] : currentEventIds.filter((eventId) => !existingEventIds.has(eventId));
        const newStudentKeys = firstSync ? [] : currentStudentKeys.filter((studentKey) => !existingStudentKeys.has(studentKey));
        const currentLessons = parseProfileCounter(state.profileSettings?.hoursTaught, 1200);
        const now = Date.now();
        const calendarStatistics = {
            initialized: true,
            processedEventIds: Array.from(new Set([...existingEventIds, ...currentEventIds])).slice(-5000),
            knownStudentKeys: Array.from(new Set([...existingStudentKeys, ...currentStudentKeys])).slice(-5000),
            baselineLessons: Number(previous.baselineLessons || currentLessons),
            baselineStudents: Number(previous.baselineStudents || getActiveStudentCount()),
            lessonsAdded: Number(previous.lessonsAdded || 0) + newEventIds.length,
            studentsAdded: Number(previous.studentsAdded || 0) + newStudentKeys.length,
            lastCalendarLessonCount: Number(result.completedLessons || 0),
            lastCalendarStudentCount: Number(result.uniqueStudents || 0),
            lastLookbackDays: lookbackDays,
            lastSyncedAt: now,
        };
        state.teacherCalendarStatistics = calendarStatistics;
        await teacherRef.set({
            calendarStatistics,
            updatedAt: now,
        }, { merge: true });
        await syncPublicStudentCounts();
        if (!firstSync && (newEventIds.length || newStudentKeys.length)) {
            state.profileSettings = {
                ...state.profileSettings,
                hoursTaught: `${currentLessons + newEventIds.length}+`,
                calendarStatsUpdatedAt: now,
            };
            await saveCloudProfileSettings(window.db, state.profileSettings);
            saveLocalProfileSettings("teacher_profile_v1", state.profileSettings);
            renderProfileUi();
            updateTeacherOverviewStats();
        }
        renderPreplyStatisticsSummary(calendarStatistics);
        return {
            firstSync,
            newLessons: newEventIds.length,
            newStudents: newStudentKeys.length,
        };
    }

    async function syncPlatformStatistics() {
        if (!state.teacherUser || state.teacherRole !== "teacher" || !window.db) return null;
        const bookings = state.bookingCache instanceof Map
            ? Array.from(state.bookingCache.entries()).map(([id, booking]) => ({ id, ...(booking || {}) }))
            : [];
        const now = Date.now();
        const completed = bookings.filter((booking) => {
            const status = String(booking.status || "booked").toLowerCase();
            const slot = Number(booking.slot || booking.timeSlot || 0);
            const durationMinutes = Number(booking.durationMinutes || booking.slotMinutes || 50);
            return booking.id && status !== "canceled" && slot > 0 && slot + durationMinutes * 60000 <= now;
        });
        const completedIds = completed.map((booking) => String(booking.id));
        const studentKeys = Array.from(new Set(completed.map((booking) => String(
            booking.studentUid || booking.email || booking.studentEmail || booking.name || ""
        ).trim().toLowerCase()).filter(Boolean)));

        const teacherRef = window.db.collection("teachers").doc(state.teacherUser.uid);
        const teacherSnap = await teacherRef.get();
        const teacherData = teacherSnap.exists ? (teacherSnap.data() || {}) : {};
        const previous = teacherData.calendarStatistics || {};
        const platformInitialized = previous.platformInitialized === true;
        const knownLessonIds = new Set(Array.isArray(previous.processedPlatformBookingIds)
            ? previous.processedPlatformBookingIds.map(String)
            : []);
        const knownStudentKeys = new Set(Array.isArray(previous.knownPlatformStudentKeys)
            ? previous.knownPlatformStudentKeys.map(String)
            : []);
        const newLessonIds = platformInitialized
            ? completedIds.filter((id) => !knownLessonIds.has(id))
            : [];
        const newStudentKeys = platformInitialized
            ? studentKeys.filter((key) => !knownStudentKeys.has(key))
            : [];
        const nextLessonIds = Array.from(new Set([...knownLessonIds, ...completedIds])).slice(-5000);
        const nextStudentKeys = Array.from(new Set([...knownStudentKeys, ...studentKeys])).slice(-5000);
        const unchanged = platformInitialized && !newLessonIds.length && !newStudentKeys.length &&
            nextLessonIds.length === knownLessonIds.size && nextStudentKeys.length === knownStudentKeys.size;
        if (unchanged) return { firstSync: false, newLessons: 0, newStudents: 0 };
        const syncedAt = Date.now();
        const calendarStatistics = {
            ...previous,
            platformInitialized: true,
            processedPlatformBookingIds: nextLessonIds,
            knownPlatformStudentKeys: nextStudentKeys,
            platformLessonsAdded: Number(previous.platformLessonsAdded || 0) + newLessonIds.length,
            platformStudentsAdded: Number(previous.platformStudentsAdded || 0) + newStudentKeys.length,
            lastPlatformLessonCount: completedIds.length,
            lastPlatformStudentCount: studentKeys.length,
            lastPlatformSyncedAt: syncedAt,
        };
        state.teacherCalendarStatistics = calendarStatistics;
        await teacherRef.set({ calendarStatistics, updatedAt: syncedAt }, { merge: true });
        await syncPublicStudentCounts();

        if (newLessonIds.length || newStudentKeys.length) {
            const currentLessons = parseProfileCounter(state.profileSettings?.hoursTaught, 1200);
            state.profileSettings = {
                ...state.profileSettings,
                hoursTaught: `${currentLessons + newLessonIds.length}+`,
                platformStatsUpdatedAt: syncedAt,
            };
            await saveCloudProfileSettings(window.db, state.profileSettings);
            saveLocalProfileSettings("teacher_profile_v1", state.profileSettings);
            renderProfileUi();
            updateTeacherOverviewStats();
        }
        renderPreplyStatisticsSummary(calendarStatistics);
        return {
            firstSync: !platformInitialized,
            newLessons: newLessonIds.length,
            newStudents: newStudentKeys.length,
        };
    }

    function updateSystemSyncStatusIndicator() {
        const badgeEl = document.getElementById("teacherSystemStatusBadge");
        const dotEl = document.getElementById("teacherStatusDot");
        const textEl = document.getElementById("teacherStatusText");
        if (!badgeEl || !textEl || !dotEl) return;

        const isOnline = typeof navigator !== "undefined" && navigator.onLine !== false;
        const isDbConnected = !!window.db;
        const isCalendarSyncOk = state.busySyncReady === true;

        if (!isOnline || !isDbConnected) {
            badgeEl.style.background = "#fef2f2";
            badgeEl.style.color = "#b91c1c";
            badgeEl.style.borderColor = "#fecaca";
            dotEl.style.background = "#ef4444";
            dotEl.style.boxShadow = "0 0 0 2px rgba(239, 68, 68, 0.25)";
            textEl.textContent = !isOnline ? "🔴 Internet Offline" : "🔴 Backend Connection Down";
            badgeEl.title = "Backend database or network is unreachable. Click to re-test connection.";
            return;
        }

        if (!isCalendarSyncOk) {
            badgeEl.style.background = "#fef3c7";
            badgeEl.style.color = "#b45309";
            badgeEl.style.borderColor = "#fde68a";
            dotEl.style.background = "#f59e0b";
            dotEl.style.boxShadow = "0 0 0 2px rgba(245, 158, 11, 0.25)";
            textEl.textContent = "⚠️ Google Calendar Sync Down";
            badgeEl.title = `Google Calendar sync issue: ${state.busySyncMessage || "Could not reach Google Calendar."}. Click to test & sync now.`;
            return;
        }

        badgeEl.style.background = "#e6f4ea";
        badgeEl.style.color = "#137333";
        badgeEl.style.borderColor = "#ceead6";
        dotEl.style.background = "#34a853";
        dotEl.style.boxShadow = "0 0 0 2px rgba(52, 168, 83, 0.25)";
        textEl.textContent = "🟢 System & Calendar Sync Online";
        badgeEl.title = "Backend database and Google Calendar sync are connected and active. Click to refresh status.";
    }

    function renderTeacherWeekCalendar() {
        const grid = document.getElementById("teacherCalendarGrid");
        const rangeLabel = document.getElementById("teacherCalendarRange");
        if (!grid) return;

        const timezone = state.bookingSettings?.timezone || getTeacherTimezone();
        const calendarView = state.teacherCalendarView || "week";
        const periodOffset = Number(state.teacherCalendarWeekOffset || 0);
        const baseDateKey = calendarView === "day"
            ? addDaysToDateKey(getDateKey(new Date(), timezone), periodOffset)
            : getScheduleStartDateKey(periodOffset, timezone);
        const dayCount = calendarView === "day" ? 1 : 7;
        const dayKeys = Array.from({ length: dayCount }, (_, index) => addDaysToDateKey(baseDateKey, index));
        const todayKey = getDateKey(new Date(), timezone);
        const startHour = 0;
        const endHour = 24;
        const pixelsPerMinute = 1;
        const calendarHeight = (endHour - startHour) * 60 * pixelsPerMinute;
        const bookings = state.bookingCache instanceof Map
            ? Array.from(state.bookingCache.values())
            : (Array.isArray(state.bookingCache) ? state.bookingCache : []);
        const eventsByDay = new Map(dayKeys.map((key) => [key, []]));
        const bookingIntervals = [];

        bookings.forEach((booking) => {
            const status = String(booking?.status || "booked").toLowerCase();
            const slot = Number(booking?.slot || 0);
            if (!slot || status === "canceled") return;
            const dateKey = getDateKey(new Date(slot), timezone);
            if (!eventsByDay.has(dateKey)) return;
            const durationMinutes = Number(booking.durationMinutes || booking.slotMinutes || state.bookingSettings?.slotMinutes || 50);
            bookingIntervals.push({
                startMs: slot,
                endMs: slot + durationMinutes * 60000,
            });
            eventsByDay.get(dateKey).push({
                id: booking.id || "",
                startMs: slot,
                durationMinutes,
                label: booking.name || booking.studentName || booking.email || "Student lesson",
                type: booking.isFreeTrial ? "trial" : "confirmed",
                studentTimezone: booking.studentTimeZone || "",
            });
        });

        const busyBlocks = [
            ...(Array.isArray(state.bookingSettings?.exceptions) ? state.bookingSettings.exceptions : []),
            ...(Array.isArray(state.runtimeBusyBlocks) ? state.runtimeBusyBlocks : []),
        ];
        busyBlocks.forEach((block) => {
            if (!block) return;
            let startMs = Number(block.startMs || 0);
            let endMs = Number(block.endMs || 0);
            if ((!startMs || !endMs) && block.date && block.start && block.end) {
                const [year, month, day] = String(block.date).split("-").map(Number);
                const startMinutes = String(block.start).split(":").map(Number);
                const endMinutes = String(block.end).split(":").map(Number);
                startMs = zonedDateTimeToUtcMs(timezone, year, month, day, startMinutes[0], startMinutes[1]);
                endMs = zonedDateTimeToUtcMs(timezone, year, month, day, endMinutes[0], endMinutes[1]);
                if (endMs <= startMs) endMs += 24 * 60 * 60 * 1000;
            }
            if (!startMs || !endMs || endMs <= startMs) return;
            const duplicatesBooking = bookingIntervals.some((booking) => (
                Math.abs(booking.startMs - startMs) < 2 * 60 * 1000
                || (startMs < booking.endMs && endMs > booking.startMs)
            ));
            if (duplicatesBooking || (block.bookingId && bookings.some((booking) => String(booking.id || "") === String(block.bookingId)))) return;
            const dateKey = getDateKey(new Date(startMs), timezone);
            if (!eventsByDay.has(dateKey)) return;
            eventsByDay.get(dateKey).push({
                startMs,
                durationMinutes: Math.max(15, Math.round((endMs - startMs) / 60000)),
                label: block.note || block.summary || "Busy",
                type: "busy",
            });
        });

        const firstDate = new Date(zonedDateTimeToUtcMs(
            timezone,
            ...baseDateKey.split("-").map(Number),
            12,
            0
        ));
        const lastKey = dayKeys[dayKeys.length - 1];
        const lastDate = new Date(zonedDateTimeToUtcMs(
            timezone,
            ...lastKey.split("-").map(Number),
            12,
            0
        ));
        if (rangeLabel) {
            const startLabel = firstDate.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: timezone });
            const endLabel = lastDate.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: timezone });
            const studentTimezone = getDisplayTimezone();
            const timezoneLabel = studentTimezone && studentTimezone !== timezone
                ? `${timezone} · Student view: ${studentTimezone}`
                : timezone;
            rangeLabel.textContent = calendarView === "day"
                ? `${startLabel}, ${firstDate.toLocaleDateString("en-US", { year: "numeric", timeZone: timezone })} · ${timezoneLabel}`
                : `${startLabel} – ${endLabel} · ${timezoneLabel}`;
        }

        if (calendarView === "agenda") {
            const agendaItems = dayKeys.flatMap((dateKey) => (
                (eventsByDay.get(dateKey) || []).map((event) => ({ ...event, dateKey }))
            )).sort((a, b) => a.startMs - b.startMs);
            grid.className = "teacher-calendar-grid teacher-calendar-grid--agenda";
            grid.style.gridTemplateColumns = "";
            grid.innerHTML = agendaItems.length
                ? agendaItems.map((event) => {
                    const teacherTime = new Date(event.startMs).toLocaleString([], {
                        weekday: "short",
                        month: "short",
                        day: "numeric",
                        hour: "2-digit",
                        minute: "2-digit",
                        timeZone: timezone,
                    });
                    const studentTimezone = event.studentTimezone || getDisplayTimezone();
                    const studentTime = studentTimezone !== timezone
                        ? new Date(event.startMs).toLocaleString([], {
                            weekday: "short",
                            hour: "2-digit",
                            minute: "2-digit",
                            timeZone: studentTimezone,
                        })
                        : "";
                    const bookingAttribute = event.id ? ` data-calendar-booking-id="${escapeHtml(event.id)}"` : "";
                    return `<button type="button" class="teacher-agenda-item is-${event.type}"${bookingAttribute}>
                        <span>${escapeHtml(teacherTime)}</span>
                        <strong>${escapeHtml(event.label)}</strong>
                        ${studentTime ? `<small>Student timezone: ${escapeHtml(studentTime)}</small>` : ""}
                    </button>`;
                }).join("")
                : `<div class="teacher-calendar-empty">No lessons or busy times in this period.</div>`;
            return;
        }

        const headerCells = dayKeys.map((dateKey) => {
            const [year, month, day] = dateKey.split("-").map(Number);
            const date = new Date(zonedDateTimeToUtcMs(timezone, year, month, day, 12, 0));
            const weekday = date.toLocaleDateString("en-US", { weekday: "short", timeZone: timezone });
            return `<div class="teacher-calendar-day-head${dateKey === todayKey ? " is-today" : ""}">
                <span>${escapeHtml(weekday)}</span><strong>${day}</strong>
            </div>`;
        }).join("");

        const timeLabels = Array.from({ length: endHour - startHour + 1 }, (_, index) => {
            const hour = startHour + index;
            const label = new Date(2000, 0, 1, hour).toLocaleTimeString([], { hour: "numeric" });
            return `<span style="top:${index * 60}px">${escapeHtml(label)}</span>`;
        }).join("");

        const dayColumns = dayKeys.map((dateKey) => {
            const eventHtml = (eventsByDay.get(dateKey) || []).map((event) => {
                const parts = getZonedParts(new Date(event.startMs), timezone);
                const startMinute = parts.hour * 60 + parts.minute;
                const top = Math.max(0, (startMinute - startHour * 60) * pixelsPerMinute);
                const availableHeight = Math.max(0, calendarHeight - top);
                const height = Math.min(Math.max(28, event.durationMinutes * pixelsPerMinute), availableHeight);
                if (top >= calendarHeight || height <= 0) return "";
                const endTime = new Date(event.startMs + event.durationMinutes * 60000);
                const time = `${new Date(event.startMs).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", timeZone: timezone })}–${endTime.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", timeZone: timezone })}`;
                const studentTimezone = event.studentTimezone || "";
                const studentTime = studentTimezone && studentTimezone !== timezone
                    ? new Date(event.startMs).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", timeZone: studentTimezone })
                    : "";
                const bookingAttribute = event.id
                    ? ` draggable="true" data-calendar-booking-id="${escapeHtml(event.id)}" data-calendar-slot="${event.startMs}"`
                    : "";
                return `<button type="button" class="teacher-calendar-event is-${event.type}" style="top:${top}px;height:${height}px"${bookingAttribute}>
                    <span>${escapeHtml(time)}</span>
                    <strong>${escapeHtml(event.label)}</strong>
                    ${studentTime ? `<em>Student: ${escapeHtml(studentTime)}</em>` : ""}
                    ${event.id ? `<i class="teacher-calendar-resize-handle" data-calendar-resize title="Drag to change lesson duration"></i>` : ""}
                </button>`;
            }).join("");
            return `<div class="teacher-calendar-day-column${dateKey === todayKey ? " is-today" : ""}" data-calendar-date="${dateKey}" data-calendar-start-hour="${startHour}" data-calendar-end-hour="${endHour}" style="height:${calendarHeight}px">${eventHtml}</div>`;
        }).join("");

        grid.className = `teacher-calendar-grid teacher-calendar-grid--${calendarView}`;
        grid.style.gridTemplateColumns = `64px repeat(${dayCount}, minmax(${calendarView === "day" ? "420px" : "135px"}, 1fr))`;
        grid.innerHTML = `
            <div class="teacher-calendar-head-spacer"></div>
            ${headerCells}
            <div class="teacher-calendar-time-axis" style="height:${calendarHeight}px">${timeLabels}</div>
            ${dayColumns}
        `;
    }

    function clearTeacherUpcomingBanner() {
        if (teacherUpcomingBannerInterval) {
            clearInterval(teacherUpcomingBannerInterval);
            teacherUpcomingBannerInterval = null;
        }
    }

    return {
        showTeacherBookingDetails,
        createWeeklyRecurringLessons,
        createTeacherLessonForStudent,
        openTeacherCalendarCreateModal,
        renderTeacherUpcomingLessonBanner,
        syncPreplyStatistics,
        syncPlatformStatistics,
        updateSystemSyncStatusIndicator,
        renderTeacherWeekCalendar,
        clearTeacherUpcomingBanner,
    };
}
