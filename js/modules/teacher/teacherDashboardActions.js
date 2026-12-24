export function wireTeacherDashboardActions(ctx) {
    const {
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
    } = ctx;

    els.teacherProfileStudentsAutoToggle?.addEventListener("change", () => {
        const auto = els.teacherProfileStudentsAutoToggle.checked;
        if (els.teacherProfileStudentsInput) {
            els.teacherProfileStudentsInput.disabled = auto;
            if (auto) {
                els.teacherProfileStudentsInput.value = String(getActiveStudentCount());
            } else {
                els.teacherProfileStudentsInput.focus();
            }
        }
    });

    els.teacherProfileForm?.addEventListener("submit", async (event) => {
        event.preventDefault();
        try {
            await withButtonLoading(els.saveTeacherProfileBtn, "Saving...", async () => {
                const rateDisplay = String(els.teacherProfileRateInput?.value || "").trim();
                const defaultPriceText = rateDisplay.replace(/,/g, "").match(/\d+(?:\.\d+)?/);
                const defaultPrice = validPrice(defaultPriceText?.[0]);
                if (!defaultPrice) throw new Error("Enter a valid global default lesson price.");
                const manualInput = (els.teacherProfileStudentsInput?.value || "").trim();
                const useAutoStudents = els.teacherProfileStudentsAutoToggle
                    ? els.teacherProfileStudentsAutoToggle.checked || !manualInput
                    : !manualInput;
                const autoActiveCount = String(getActiveStudentCount());
                const autoRegisteredCount = String(Array.isArray(state.studentsCache) ? state.studentsCache.length : 0);
                const updated = {
                    ...state.profileSettings,
                    name: (els.teacherProfileNameInput?.value || "").trim() || "Farouq Murtaja",
                    headline: (els.teacherProfileHeadlineInput?.value || "").trim(),
                    rateText: rateDisplay,
                    avatarUrl: (els.teacherProfileAvatarUrlInput?.value || "").trim(),
                    videoUrl: (els.teacherProfileVideoUrlInput?.value || "").trim(),
                    hoursTaught: (els.teacherProfileHoursInput?.value || "").trim() || "1,200+",
                    studentsCount: useAutoStudents ? autoActiveCount : manualInput,
                    studentsCountManual: !useAutoStudents,
                    activeStudentsCount: autoActiveCount,
                    registeredStudentsCount: autoRegisteredCount,
                    quoteArabic: (els.teacherProfileQuoteInput?.value || "").trim(),
                    bioText: (els.teacherProfileBioInput?.value || "").trim(),
                };
                state.profileSettings = updated;
                state.defaultLessonPrice = defaultPrice;
                saveLocalProfileSettings("teacher_profile_v1", updated);
                await Promise.all([
                    saveCloudProfileSettings(window.db, updated),
                    window.db.collection("teacherAccounting").doc("global").set({ defaultLessonPrice: defaultPrice, currency: "USD", updatedAt: Date.now() }, { merge: true }),
                    window.db.collection("bookingSettings").doc("primary").set({ sitePrice: defaultPrice, updatedAt: Date.now() }, { merge: true }),
                ]);
                await rotateFuturePricingVersions(defaultPrice);
                renderProfileUi();
                updateTeacherOverviewStats();
                updateStudentOfferUi();
                setStatus(els.teacherProfileMsg, "Profile settings saved successfully!", "success");
            });
        } catch (error) {
            setStatus(els.teacherProfileMsg, error.message || "Could not save profile settings.", "error");
        }
    });

    els.teacherProfileAvatarFileInput?.addEventListener("change", async (event) => {
        const file = event.target.files?.[0];
        if (!file) return;
        try {
            setStatus(els.teacherProfileMsg, "Optimizing image...", "");
            const dataUrl = await resizeImageToDataUrl(file, 300);
            if (els.teacherProfileAvatarUrlInput) {
                els.teacherProfileAvatarUrlInput.value = dataUrl;
            }
            updateAvatarPreview(dataUrl);
            setStatus(els.teacherProfileMsg, "Image ready! Click 'Save Profile Settings' to apply.", "success");
        } catch (err) {
            setStatus(els.teacherProfileMsg, err.message || "Could not process image.", "error");
        }
    });

    els.teacherProfileAvatarUrlInput?.addEventListener("input", (e) => {
        updateAvatarPreview(e.target.value);
    });

    document.getElementById("removeAvatarBtn")?.addEventListener("click", () => {
        if (els.teacherProfileAvatarUrlInput) els.teacherProfileAvatarUrlInput.value = "";
        if (els.teacherProfileAvatarFileInput) els.teacherProfileAvatarFileInput.value = "";
        updateAvatarPreview("");
        setStatus(els.teacherProfileMsg, "Image removed. Click 'Save Profile Settings' to revert to default avatar.", "success");
    });

    els.togglePublicReviewsBtn?.addEventListener("click", async () => {
        if (!state.profileSettings) {
            state.profileSettings = createInitialProfileSettings();
        }
        const newVal = !state.profileSettings.hideReviewsPublic;
        state.profileSettings.hideReviewsPublic = newVal;
        saveLocalProfileSettings("teacher_profile_v1", state.profileSettings);
        try {
            await saveCloudProfileSettings(window.db, state.profileSettings);
        } catch (err) {
            console.error("Could not save public reviews visibility setting to cloud", err);
        }
        renderReviewsUi();
    });

    const syncPreplyReviews = async (rebuild = false) => {
        const result = await window.getPreplyReviewsViaAppsScript?.();
        if (!result?.success || !Array.isArray(result.reviews)) throw new Error(result?.message || "Could not load Preply reviews.");
        const snapshot = await window.db.collection("reviews").limit(200).get();
        const existingById = new Map(snapshot.docs.map((doc) => [doc.id, doc.data() || {}]));
        const incomingIds = new Set(result.reviews.map((review) => review.id));
        const batch = window.db.batch();
        let writeCount = 0;
        let newCount = 0;
        let updatedCount = 0;
        let removedCount = 0;
        snapshot.docs.forEach((doc) => {
            const source = String((doc.data() || {}).source || "");
            const isLegacyPreplyReview = /^(?:farouq-preply-|rev-preply-)/i.test(doc.id);
            const isMissingCurrentPreplyReview = source === "Preply" && !incomingIds.has(doc.id);
            if (isLegacyPreplyReview || (rebuild && isMissingCurrentPreplyReview)) { batch.delete(doc.ref); writeCount += 1; removedCount += 1; }
        });
        result.reviews.forEach((review) => {
            const existing = existingById.get(review.id);
            const comparable = (value = {}) => JSON.stringify([value.name, value.rating, value.date, value.text, value.source, value.createdAt, value.preplyOrder]);
            if (rebuild || !existing || comparable(existing) !== comparable(review)) {
                batch.set(window.db.collection("reviews").doc(review.id), review);
                writeCount += 1;
                if (existing) updatedCount += 1; else newCount += 1;
            }
        });
        if (writeCount) await batch.commit();
        const websiteReviews = snapshot.docs.map((doc) => ({ id: doc.id, ...doc.data() })).filter((review) => review.source === "Student Review");
        state.reviews = [...result.reviews, ...websiteReviews];
        saveLocalReviews("teacher_reviews_v1", state.reviews);
        renderReviewsUi();
        return { total: result.reviews.length, writes: writeCount, newCount, updatedCount, removedCount };
    };

    els.syncPreplyReviewsBtn?.addEventListener("click", async (event) => {
        try {
            await withButtonLoading(event.currentTarget, "Syncing...", async () => {
                const summary = await syncPreplyReviews(false);
                const message = summary.writes ? `${summary.newCount} new, ${summary.updatedCount} updated, and ${summary.removedCount} duplicate/old reviews removed. ${summary.total} total on Preply.` : `Already up to date. ${summary.total} Preply reviews; no Firebase writes needed.`;
                setStatus(els.preplyReviewsSyncMsg, message, "success");
            });
        } catch (error) {
            setStatus(els.preplyReviewsSyncMsg, error.message || "Could not sync Preply reviews.", "error");
        }
    });

    els.rebuildPreplyReviewsBtn?.addEventListener("click", async (event) => {
        if (!(await showAppConfirm("Rebuild all Preply reviews from the source? Website-submitted reviews will be preserved.", { title: "Rebuild Preply Reviews", confirmText: "Rebuild" }))) return;
        try {
            await withButtonLoading(event.currentTarget, "Rebuilding...", async () => {
                const summary = await syncPreplyReviews(true);
                setStatus(els.preplyReviewsSyncMsg, `${summary.total} Preply reviews rebuilt successfully.`, "success");
            });
        } catch (error) {
            setStatus(els.preplyReviewsSyncMsg, error.message || "Could not rebuild Preply reviews.", "error");
        }
    });

    els.toggleAdminReviewsListBtn?.addEventListener("click", () => {
        const list = document.getElementById("teacherReviewsAdminList");
        if (!list) return;
        const isHidden = list.style.display === "none";
        list.style.display = isHidden ? "" : "none";
        els.toggleAdminReviewsListBtn.textContent = isHidden ? "Hide List" : "Show List";
        els.toggleAdminReviewsListBtn.className = isHidden ? "btn btn--ghost btn--small" : "btn btn--primary btn--small";
    });

    els.teacherReviewsAdminList?.addEventListener("click", async (event) => {
        const button = event.target.closest("[data-action='delete-review']");
        if (!button) return;
        const reviewId = button.getAttribute("data-id");
        if (!reviewId) return;
        if (!(await showAppConfirm("Are you sure you want to delete this review?", { title: "Delete Review", confirmText: "Delete", danger: true }))) return;

        try {
            await withButtonLoading(button, "...", async () => {
                await deleteReviewFromCloud(window.db, reviewId);
                state.reviews = state.reviews.filter(r => r.id !== reviewId);
                saveLocalReviews("teacher_reviews_v1", state.reviews);
                renderReviewsUi();
            });
        } catch (error) {
            console.error("Failed to delete review:", error);
        }
    });

    const setTeacherTimezoneDraft = (mode, timezone) => {
        syncTeacherTimezoneUi({ mode, timezone });
    };

    els.teacherTzModeAutoBtn?.addEventListener("click", () => {
        setTeacherTimezoneDraft("auto", getLocalTimezone());
    });

    els.teacherTzModeManualBtn?.addEventListener("click", () => {
        const current = els.teacherTimezoneSettingsSelect?.value || getTeacherTimezone();
        setTeacherTimezoneDraft("manual", current);
    });

    els.teacherTimezoneSettingsSelect?.addEventListener("change", (event) => {
        setTeacherTimezoneDraft("manual", event.target.value);
    });

    els.teacherTimezoneAutoInline?.addEventListener("change", (event) => {
        const isAuto = Boolean(event.target.checked);
        const current = isAuto ? getLocalTimezone() : (els.teacherTimezone?.value || getTeacherTimezone());
        setTeacherTimezoneDraft(isAuto ? "auto" : "manual", current);
    });

    els.teacherTimezone?.addEventListener("change", (event) => {
        setTeacherTimezoneDraft("manual", event.target.value);
    });

    els.teacherTimezoneForm?.addEventListener("submit", async (event) => {
        event.preventDefault();
        const submitter = event.submitter;
        try {
            await withButtonLoading(submitter, "Saving...", async () => {
                const isAuto = els.teacherTzModeAutoBtn?.classList.contains("is-active") ?? (els.teacherTimezoneAutoInline?.checked ?? true);
                const nextMode = isAuto ? "auto" : "manual";
                const candidateTz = isAuto
                    ? getLocalTimezone()
                    : (els.teacherTimezoneSettingsSelect?.value || "").trim();
                if (!isValidTimezone(candidateTz)) {
                    throw new Error("Please select a valid timezone.");
                }
                const prevTz = state.bookingSettings.timezone;
                const prevMode = getTeacherTimezoneMode();
                const changed = prevTz !== candidateTz || prevMode !== nextMode;

                state.bookingSettings.timezone = candidateTz;
                state.bookingSettings.timezoneMode = nextMode;

                await saveTeacherSettings();
                syncTeacherTimezoneUi();
                renderExceptions();
                await refreshRuntimeBusyBlocks({ force: changed });
                await refreshTeacherBookings();
                renderTeacherWeekCalendar();
                await renderBookingCalendar();
            });
            const modeLabel = getTeacherTimezoneMode() === "auto" ? "Automatic (device)" : "Manual";
            setStatus(els.teacherTimezoneMsg, `Timezone saved: ${getTeacherTimezone().replace(/_/g, " ")} (${modeLabel}).`, "success");
        } catch (error) {
            setStatus(els.teacherTimezoneMsg, error.message || "Could not save timezone.", "error");
        }
    });

    els.availabilityForm?.addEventListener("submit", async (event) => {
        event.preventDefault();
        const submitter = event.submitter;
        try {
            await withButtonLoading(submitter, "Saving...", async () => {
                const isAuto = Boolean(els.teacherTimezoneAutoInline?.checked);
                const nextMode = isAuto ? "auto" : "manual";
                const nextTimezone = isAuto
                    ? getLocalTimezone()
                    : (els.teacherTimezone?.value || "").trim();
                if (!isValidTimezone(nextTimezone)) {
                    throw new Error("Please select a valid timezone.");
                }
                const timezoneChanged = state.bookingSettings.timezone !== nextTimezone
                    || getTeacherTimezoneMode() !== nextMode;

                state.bookingSettings.timezone = nextTimezone;
                state.bookingSettings.timezoneMode = nextMode;
                state.bookingSettings.slotMinutes = Number(els.teacherSlotMinutes?.value || 50);
                state.bookingSettings.breakMinutes = Number(els.teacherBreakMinutes?.value || 10);
                state.bookingSettings.totalSlotMinutes = state.bookingSettings.slotMinutes + state.bookingSettings.breakMinutes;

                DAY_KEYS.forEach((day) => {
                    state.bookingSettings.days[day] = {
                        enabled: Boolean(document.querySelector(`[data-day-enabled="${day}"]`)?.checked),
                        start: document.querySelector(`[data-day-start="${day}"]`)?.value || "09:00",
                        end: document.querySelector(`[data-day-end="${day}"]`)?.value || "17:00",
                    };
                });

                await saveTeacherSettings();
                syncTeacherTimezoneUi();
                renderExceptions();
                await refreshRuntimeBusyBlocks({ force: timezoneChanged });
                if (timezoneChanged) {
                    await refreshTeacherBookings();
                }
                renderTeacherWeekCalendar();
                await renderBookingCalendar();
            });
            setStatus(els.availabilityMsg, "Availability saved for both teacher and public booking settings.", "success");
        } catch (error) {
            setStatus(els.availabilityMsg, error.message || "Could not save availability.", "error");
        }
    });

    els.teacherResetAvailabilityBtn?.addEventListener("click", async (event) => {
        await withButtonLoading(event.currentTarget, "Resetting...", async () => {
            state.bookingSettings = getDefaultBookingSettings(getLocalTimezone());
            await saveTeacherSettings();
            syncTeacherFormFields();
            await refreshRuntimeBusyBlocks({ force: true });
            renderTeacherWeekCalendar();
            await renderBookingCalendar();
            setStatus(els.availabilityMsg, "Availability reset to default.", "success");
        });
    });

    els.courseOffersForm?.addEventListener("submit", async (event) => {
        event.preventDefault();
        try {
            await withButtonLoading(event.submitter, "Saving...", saveCourseOffers);
        } catch (error) {
            setStatus(els.courseOffersMsg, error.message || "Could not save course offers.", "error");
        }
    });

    els.teacherAddPackageBtn?.addEventListener("click", () => {
        const current = gatherPackagesFromUi();
        const newId = `pkg-${Date.now()}`;
        current.push({
            id: newId,
            badge: "New Promo",
            lessons: 10,
            price: Math.max(0.01, Number(state.bookingSettings.courseOffers?.courseAccessPrice || 0)),
            popular: current.length === 0
        });
        state.bookingSettings.courseOffers.packages = current;
        renderTeacherPackagesUi();
    });

    els.teacherPackagesForm?.addEventListener("submit", async (event) => {
        event.preventDefault();
        try {
            const submitter = event.submitter || event.target.querySelector("button[type='submit']");
            await withButtonLoading(submitter, "Saving...", async () => {
                await saveTeacherPackages();
            });
            setStatus(els.teacherPackagesMsg, "Lesson packages saved and published on the main page.", "success");
        } catch (error) {
            setStatus(els.teacherPackagesMsg, error.message || "Could not save lesson packages.", "error");
        }
    });

    els.contactSettingsForm?.addEventListener("submit", async (event) => {
        event.preventDefault();
        const submitter = event.submitter;
        try {
            await withButtonLoading(submitter, "Saving...", async () => {
                state.contactSettings.whatsapp = (els.teacherWhatsapp?.value || "").trim();
                state.contactSettings.email = (els.teacherContactEmail?.value || "").trim();
                const rawMeetingUrl = (els.teacherClassroomMeetingUrl?.value || "").trim();
                const meetingUrl = normalizeMeetingUrl(rawMeetingUrl);
                if (rawMeetingUrl && !meetingUrl) {
                    throw new Error("Use a valid https meeting link.");
                }
                state.contactSettings.classroomMeetingUrl = meetingUrl;
                await saveTeacherContactSettings();
            });
            setStatus(els.contactMsg, "Contact settings saved.", "success");
        } catch (error) {
            setStatus(els.contactMsg, error.message || "Could not save contact settings.", "error");
        }
    });

    els.revenueSettingsForm?.addEventListener("submit", async (event) => {
        event.preventDefault();
        const submitter = event.submitter;
        try {
            await withButtonLoading(submitter, "Saving...", async () => {
                const total = Number(els.teacherRevenueTotalInput?.value);
                if (!Number.isFinite(total) || total < 0) {
                    throw new Error("Enter a valid total of 0 or more.");
                }
                const normalizedTotal = Math.round(total * 100) / 100;
                await window.db.collection("teachers").doc(state.teacherUser.uid).set({
                    revenueTotal: normalizedTotal,
                    revenueUpdatedAt: Date.now(),
                }, { merge: true });
                state.teacherRevenueTotal = normalizedTotal;
                if (els.teacherRevenueTotalInput) els.teacherRevenueTotalInput.value = normalizedTotal.toFixed(2);
                updateTeacherOverviewStats();
            });
            setStatus(els.revenueSettingsMsg, "Total Payments Received updated successfully.", "success");
        } catch (error) {
            setStatus(els.revenueSettingsMsg, error.message || "Could not update the payments total.", "error");
        }
    });

    els.appsScriptForm?.addEventListener("submit", async (event) => {
        event.preventDefault();
        const submitter = event.submitter;
        try {
            const result = await withButtonLoading(submitter, "Saving...", () => {
                return window.saveAppsScriptSettings?.({
                    webAppUrl: (els.teacherAppsScriptUrl?.value || "").trim(),
                });
            });
            setStatus(els.appsScriptMsg, result?.message || "Apps Script settings saved.", result?.success === false ? "error" : "success");
        } catch (error) {
            setStatus(els.appsScriptMsg, error.message || "Could not save Apps Script URL.", "error");
        }
    });

    els.appsScriptTestBtn?.addEventListener("click", async (event) => {
        const result = await withButtonLoading(event.currentTarget, "Testing...", () => window.testAppsScriptConnection?.());
        updateEmailQuotaUi(result);
        setStatus(els.appsScriptMsg, result?.message || "Apps Script test finished.", result?.success ? "success" : "error");
    });

    els.appsScriptRefreshBusyBtn?.addEventListener("click", async (event) => {
        let removedCount = 0;
        await withButtonLoading(event.currentTarget, "Importing...", async () => {
            await refreshRuntimeBusyBlocks({ force: true, minDays: 31 });
            removedCount = await removeImportedCalendarExceptions();
            await renderBookingCalendar();
        });
        setStatus(els.appsScriptMsg, state.runtimeBusyBlocks.length
            ? `Loaded ${state.runtimeBusyBlocks.length} current busy blocks${removedCount ? ` and removed ${removedCount} stale imported block${removedCount === 1 ? "" : "s"}` : ""}.`
            : "Apps Script busy blocks refreshed.", "success");
    });

    els.appsScriptSyncPendingBtn?.addEventListener("click", async (event) => {
        const result = await withButtonLoading(event.currentTarget, "Syncing...", () => window.syncPendingBookingsViaAppsScript?.({ limit: 25 }));
        setStatus(els.appsScriptMsg, result?.message || "Pending booking sync finished.", result?.success ? "success" : "error");
        await refreshTeacherBookings();
    });

    els.appsScriptQuotaBtn?.addEventListener("click", (event) => {
        withButtonLoading(event.currentTarget, "Refreshing...", () => refreshAppsScriptEmailQuota({ silent: false })).catch((error) => {
            setStatus(els.appsScriptMsg, error.message || "Could not load email quota.", "error");
        });
    });

    els.appsScriptInstallReminderBtn?.addEventListener("click", async (event) => {
        const result = await withButtonLoading(event.currentTarget, "Installing...", () => window.installLessonReminderTrigger?.());
        setStatus(els.appsScriptMsg, result?.message || "Reminder trigger setup finished.", result?.success ? "success" : "error");
    });

    els.appsScriptReminderCheckBtn?.addEventListener("click", async (event) => {
        const result = await withButtonLoading(event.currentTarget, "Checking...", () => window.sendLessonReminderCheck?.());
        const count = Number(result?.sentCount || 0);
        const message = result?.message
            ? `${result.message} Sent ${count} reminder${count === 1 ? "" : "s"}.`
            : `Sent ${count} reminder${count === 1 ? "" : "s"}.`;
        setStatus(els.appsScriptMsg, message, result?.success ? "success" : "error");
    });

    els.appsScriptPreplyStatsBtn?.addEventListener("click", async (event) => {
        try {
            const syncResult = await withButtonLoading(event.currentTarget, "Syncing...", syncPreplyStatistics);
            setStatus(
                els.appsScriptMsg,
                syncResult.firstSync
                    ? "Preply baseline saved. Future completed lessons and new students will increase the public totals."
                    : `Preply statistics synced: +${syncResult.newLessons} lessons, +${syncResult.newStudents} students.`,
                "success"
            );
            startPreplyStatisticsAutoSync();
        } catch (error) {
            setStatus(els.appsScriptMsg, error.message || "Could not sync Preply statistics.", "error");
        }
    });

    els.appsScriptBalanceCheckBtn?.addEventListener("click", async (event) => {
        const result = await withButtonLoading(event.currentTarget, "Checking...", () => reconcileStudentBalances());
        const count = Number(result?.chargedCount || 0);
        const message = `Balance check finished. Deducted ${count} lesson charge${count === 1 ? "" : "s"}.`;
        setStatus(els.appsScriptMsg, message, "success");
        await refreshTeacherStudents();
    });

    els.exceptionForm?.addEventListener("submit", async (event) => {
        event.preventDefault();
        const submitter = event.submitter;
        await withButtonLoading(submitter, "Adding...", async () => {
            const date = els.exceptionDate?.value || "";
            const start = els.exceptionStart?.value || "";
            const end = els.exceptionEnd?.value || "";
            const note = (els.exceptionNote?.value || "").trim();
            if (!date || !start || !end) {
                setStatus(els.exceptionMsg, "Please enter a valid date and time range.", "error");
                return;
            }
            state.bookingSettings.exceptions.push({ date, start, end, note });
            await saveTeacherSettings();
            renderExceptions();
            await renderBookingCalendar();
            setStatus(els.exceptionMsg, "Busy block added.", "success");
            els.exceptionForm.reset();
        });
    });

    els.exceptionToggle?.addEventListener("click", () => {
        const expanded = els.exceptionToggle.getAttribute("aria-expanded") === "true";
        els.exceptionToggle.setAttribute("aria-expanded", String(!expanded));
        if (els.exceptionBody) {
            els.exceptionBody.hidden = expanded;
        }
    });

    els.clearExceptionsBtn?.addEventListener("click", async (event) => {
        await withButtonLoading(event.currentTarget, "Clearing...", async () => {
            state.bookingSettings.exceptions = [];
            await saveTeacherSettings();
            renderExceptions();
            await renderBookingCalendar();
            setStatus(els.exceptionMsg, "All busy blocks cleared.", "success");
        });
    });

    els.refreshBookingsBtn?.addEventListener("click", (event) => {
        withButtonLoading(event.currentTarget, "Refreshing...", () => refreshTeacherBookings()).catch(console.error);
    });

    document.getElementById("teacherCalendarPrevBtn")?.addEventListener("click", () => {
        state.teacherCalendarWeekOffset = Number(state.teacherCalendarWeekOffset || 0) - 1;
        renderTeacherWeekCalendar();
    });

    document.getElementById("teacherCalendarTodayBtn")?.addEventListener("click", () => {
        state.teacherCalendarWeekOffset = 0;
        renderTeacherWeekCalendar();
    });

    document.getElementById("teacherCalendarNextBtn")?.addEventListener("click", () => {
        state.teacherCalendarWeekOffset = Number(state.teacherCalendarWeekOffset || 0) + 1;
        renderTeacherWeekCalendar();
    });

    document.querySelectorAll("[data-teacher-calendar-view]").forEach((button) => {
        button.addEventListener("click", () => {
            state.teacherCalendarView = button.dataset.teacherCalendarView || "week";
            state.teacherCalendarWeekOffset = 0;
            document.querySelectorAll("[data-teacher-calendar-view]").forEach((item) => {
                item.classList.toggle("is-active", item === button);
            });
            renderTeacherWeekCalendar();
        });
    });

    const teacherCalendarGrid = document.getElementById("teacherCalendarGrid");

    teacherCalendarGrid?.addEventListener("pointerdown", (event) => {
        const handle = event.target.closest("[data-calendar-resize]");
        if (!handle) return;
        const calendarEvent = handle.closest("[data-calendar-booking-id]");
        const bookingId = calendarEvent?.dataset.calendarBookingId || "";
        const booking = state.bookingCache instanceof Map ? state.bookingCache.get(bookingId) : null;
        if (!calendarEvent || !booking) return;
        event.preventDefault();
        event.stopPropagation();
        calendarEvent.draggable = false;
        state.teacherCalendarResize = {
            bookingId,
            booking,
            calendarEvent,
            pointerId: event.pointerId,
            startY: event.clientY,
            initialDuration: Number(booking.durationMinutes || booking.slotMinutes || state.bookingSettings?.slotMinutes || 50),
            durationMinutes: Number(booking.durationMinutes || booking.slotMinutes || state.bookingSettings?.slotMinutes || 50),
        };
        handle.setPointerCapture?.(event.pointerId);
        calendarEvent.classList.add("is-resizing");
    });

    window.addEventListener("pointermove", (event) => {
        const resizeState = state.teacherCalendarResize;
        if (!resizeState || resizeState.pointerId !== event.pointerId) return;
        event.preventDefault();
        const deltaMinutes = Math.round((event.clientY - resizeState.startY) / 5) * 5;
        const durationMinutes = Math.max(30, Math.min(180, resizeState.initialDuration + deltaMinutes));
        resizeState.durationMinutes = durationMinutes;
        resizeState.calendarEvent.style.height = `${durationMinutes}px`;
        resizeState.calendarEvent.dataset.resizeLabel = `${durationMinutes} min`;
    }, { passive: false });

    window.addEventListener("pointerup", async (event) => {
        const resizeState = state.teacherCalendarResize;
        if (!resizeState || resizeState.pointerId !== event.pointerId) return;
        state.teacherCalendarResize = null;
        resizeState.calendarEvent.classList.remove("is-resizing");
        resizeState.calendarEvent.draggable = true;
        if (resizeState.durationMinutes === resizeState.initialDuration) {
            renderTeacherWeekCalendar();
            return;
        }
        try {
            setAppLoading(true, "Updating lesson duration...");
            await resizeTeacherBooking(
                resizeState.bookingId,
                resizeState.booking,
                resizeState.durationMinutes
            );
            await refreshRuntimeBusyBlocks({ force: true });
            await refreshTeacherBookings();
            await renderBookingCalendar();
            setStatus(els.teacherBookingMsg, `Lesson duration updated to ${resizeState.durationMinutes} minutes.`, "success");
        } catch (error) {
            renderTeacherWeekCalendar();
            setStatus(els.teacherBookingMsg, error.message || "Could not update lesson duration.", "error");
        } finally {
            setAppLoading(false);
        }
    });

    teacherCalendarGrid?.addEventListener("pointerdown", (event) => {
        if (event.pointerType !== "touch" || event.target.closest("[data-calendar-resize]")) return;
        const calendarEvent = event.target.closest("[data-calendar-booking-id]");
        const bookingId = calendarEvent?.dataset.calendarBookingId || "";
        const booking = state.bookingCache instanceof Map ? state.bookingCache.get(bookingId) : null;
        if (!calendarEvent || !booking) return;
        const touchState = {
            bookingId,
            booking,
            calendarEvent,
            pointerId: event.pointerId,
            startX: event.clientX,
            startY: event.clientY,
            clientX: event.clientX,
            clientY: event.clientY,
            active: false,
            timer: 0,
        };
        touchState.timer = window.setTimeout(() => {
            touchState.active = true;
            state.teacherCalendarDrag = { bookingId, booking, endedAt: 0 };
            calendarEvent.classList.add("is-dragging");
            navigator.vibrate?.(35);
        }, 450);
        state.teacherCalendarTouch = touchState;
    });

    teacherCalendarGrid?.addEventListener("pointermove", (event) => {
        const touchState = state.teacherCalendarTouch;
        if (!touchState || touchState.pointerId !== event.pointerId) return;
        touchState.clientX = event.clientX;
        touchState.clientY = event.clientY;
        if (!touchState.active) {
            const distance = Math.hypot(event.clientX - touchState.startX, event.clientY - touchState.startY);
            if (distance > 10) {
                window.clearTimeout(touchState.timer);
                state.teacherCalendarTouch = null;
            }
            return;
        }
        event.preventDefault();
        const pointedElement = document.elementFromPoint(event.clientX, event.clientY);
        const column = pointedElement?.closest?.("[data-calendar-date]");
        if (!column) return;
        showTeacherCalendarDropPreview(
            column,
            getTeacherCalendarDropDetails(column, event.clientY, touchState.booking)
        );
    }, { passive: false });

    window.addEventListener("pointerup", async (event) => {
        const touchState = state.teacherCalendarTouch;
        if (!touchState || touchState.pointerId !== event.pointerId) return;
        window.clearTimeout(touchState.timer);
        state.teacherCalendarTouch = null;
        touchState.calendarEvent.classList.remove("is-dragging");
        if (!touchState.active) return;
        event.preventDefault();
        const pointedElement = document.elementFromPoint(touchState.clientX, touchState.clientY);
        const column = pointedElement?.closest?.("[data-calendar-date]");
        const details = column
            ? getTeacherCalendarDropDetails(column, touchState.clientY, touchState.booking)
            : null;
        clearTeacherCalendarDropPreview();
        if (details) {
            await commitTeacherCalendarMove(
                { bookingId: touchState.bookingId, booking: touchState.booking, endedAt: 0 },
                details.slot
            );
        }
    }, { passive: false });

    teacherCalendarGrid?.addEventListener("dragstart", (event) => {
        const calendarEvent = event.target.closest("[data-calendar-booking-id]");
        if (!calendarEvent) {
            event.preventDefault();
            return;
        }
        const bookingId = calendarEvent.dataset.calendarBookingId;
        const booking = state.bookingCache instanceof Map ? state.bookingCache.get(bookingId) : null;
        if (!booking) {
            event.preventDefault();
            return;
        }
        state.teacherCalendarDrag = { bookingId, booking, endedAt: 0 };
        calendarEvent.classList.add("is-dragging");
        event.dataTransfer.effectAllowed = "move";
        event.dataTransfer.setData("text/plain", bookingId);
    });

    teacherCalendarGrid?.addEventListener("dragover", (event) => {
        const column = event.target.closest("[data-calendar-date]");
        const dragState = state.teacherCalendarDrag;
        if (!column || !dragState?.booking) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = "move";
        showTeacherCalendarDropPreview(
            column,
            getTeacherCalendarDropDetails(column, event.clientY, dragState.booking)
        );
    });

    teacherCalendarGrid?.addEventListener("drop", async (event) => {
        const column = event.target.closest("[data-calendar-date]");
        const dragState = state.teacherCalendarDrag;
        if (!column || !dragState?.bookingId || !dragState.booking) return;
        event.preventDefault();
        const details = getTeacherCalendarDropDetails(column, event.clientY, dragState.booking);
        clearTeacherCalendarDropPreview();
        if (details) await commitTeacherCalendarMove(dragState, details.slot);
    });

    teacherCalendarGrid?.addEventListener("dragend", (event) => {
        event.target.closest("[data-calendar-booking-id]")?.classList.remove("is-dragging");
        clearTeacherCalendarDropPreview();
        if (state.teacherCalendarDrag) {
            state.teacherCalendarDrag.endedAt = Date.now();
        }
    });

    let teacherCalendarClickTimer = null;
    teacherCalendarGrid?.addEventListener("click", (event) => {
        const calendarEvent = event.target.closest("[data-calendar-booking-id]");
        if (!calendarEvent) {
            const column = event.target.closest("[data-calendar-date]");
            if (!column || event.target.closest(".teacher-calendar-drop-preview")) return;
            const details = getTeacherCalendarDropDetails(
                column,
                event.clientY,
                { durationMinutes: state.bookingSettings?.slotMinutes || 50 }
            );
            if (details?.slot > Date.now()) {
                openTeacherCalendarCreateModal(details.slot, { column, details });
            } else {
                setStatus(els.teacherBookingMsg, "Choose a future time.", "error");
            }
            return;
        }
        if (Date.now() - Number(state.teacherCalendarDrag?.endedAt || 0) < 400) return;
        const bookingId = calendarEvent.dataset.calendarBookingId;
        const booking = state.bookingCache instanceof Map ? state.bookingCache.get(bookingId) : null;
        if (!booking) return;
        window.clearTimeout(teacherCalendarClickTimer);
        teacherCalendarClickTimer = window.setTimeout(() => {
            openRescheduleModal({
                role: "teacher",
                bookingId,
                booking: { ...booking, id: bookingId },
                allowCustom: true,
            }).catch(console.error);
        }, 220);
    });

    teacherCalendarGrid?.addEventListener("dblclick", (event) => {
        const calendarEvent = event.target.closest("[data-calendar-booking-id]");
        if (!calendarEvent) return;
        window.clearTimeout(teacherCalendarClickTimer);
        const bookingId = calendarEvent.dataset.calendarBookingId;
        const booking = state.bookingCache instanceof Map ? state.bookingCache.get(bookingId) : null;
        if (booking) showTeacherBookingDetails(bookingId, booking);
    });

    els.refreshStudentsBtn?.addEventListener("click", (event) => {
        withButtonLoading(event.currentTarget, "Refreshing...", () => refreshTeacherStudents()).catch((error) => {
            setStatus(els.teacherStudentsMsg, error.message || "Could not refresh students.", "error");
        });
    });

    els.reconcileBalancesBtn?.addEventListener("click", (event) => {
        withButtonLoading(event.currentTarget, "Deducting...", async () => {
            const result = await reconcileStudentBalances();
            await refreshTeacherStudents();
            setStatus(els.teacherStudentsMsg, result.chargedCount
                ? `Deducted ${result.chargedCount} due lesson charge${result.chargedCount === 1 ? "" : "s"}.`
                : result.missingPriceCount
                    ? "Some due lessons need a lesson price before deduction."
                    : "No due lessons to deduct.", result.chargedCount ? "success" : result.missingPriceCount ? "error" : "");
        }).catch((error) => {
            setStatus(els.teacherStudentsMsg, error.message || "Could not deduct balances.", "error");
        });
    });

    document.querySelectorAll("[data-close-student-lessons]").forEach((button) => {
        button.addEventListener("click", closeStudentLessonsModal);
    });

    let studentInvitationTargetId = "";
    let studentInvitationReturnFocus = null;
    const closeStudentInvitationModal = () => {
        const modal = document.getElementById("studentInvitationModal");
        if (modal?.contains(document.activeElement)) studentInvitationReturnFocus?.focus();
        modal?.classList.remove("modal--open");
        modal?.setAttribute("aria-hidden", "true");
        studentInvitationTargetId = "";
        studentInvitationReturnFocus = null;
    };
    document.querySelectorAll("[data-close-student-invitation]").forEach((button) => button.addEventListener("click", closeStudentInvitationModal));
    document.getElementById("studentInvitationModal")?.addEventListener("click", (event) => {
        const option = event.target.closest("[data-invitation-template]");
        if (!option || !studentInvitationTargetId) return;
        const student = state.studentCache.get(studentInvitationTargetId) || {};
        withButtonLoading(option, "Sending...", async () => {
            const result = await window.sendStudentBookingInvitationViaAppsScript?.({
                studentId: studentInvitationTargetId,
                template: option.dataset.invitationTemplate,
            });
            if (!result?.success) throw new Error(result?.message || "The email was not sent.");
            closeStudentInvitationModal();
            const kind = option.dataset.invitationTemplate === "welcome" ? "Welcome email" : "Lesson invitation";
            setStatus(els.teacherStudentsMsg, kind + " sent to " + (student.name || student.email || "student") + ".", "success");
        }).catch((error) => setStatus(document.getElementById("studentInvitationMsg"), error.message || "Could not send the email.", "error"));
    });

    function openStudentPackageEditor(studentId) {
        const student = state.studentCache.get(studentId) || {};
        const livePriceInput = document.querySelector(`.student-admin-item[data-student-id="${CSS.escape(studentId)}"] [data-student-price]`);
        const effectivePrice = validPrice(livePriceInput?.value) || validPrice(student.lessonUnitPrice) || validPrice(student.customLessonPrice) || getConfiguredLessonPrice();
        const packages = Array.isArray(student.assignedPackages) && student.assignedPackages.length
            ? student.assignedPackages : (student.assignedPackage ? [student.assignedPackage] : [{ label: "Private Package", lessons: 1, price: effectivePrice || 1, popular: false }]);
        const modal = document.createElement("div");
        modal.className = "student-package-modal modal--open";
        modal.innerHTML = `<div class="student-package-modal__dialog"><button type="button" class="student-package-modal__close" aria-label="Close">×</button><h3>Edit Lesson Packages</h3><p class="small-note">These packages are visible only to ${escapeHtml(student.name || student.email || "this student")}.</p><div class="student-package-modal__rows">${packages.map((pkg) => `<div class="student-package-modal__row"><label>Badge / Discount Label<input data-pkg-label value="${escapeHtml(pkg.label || "")}"></label><label>Lessons<input data-pkg-lessons type="number" min="1" value="${escapeHtml(pkg.lessons || 1)}"></label><label>Price (USD)<input data-pkg-price type="number" min="0.01" step="0.01" value="${escapeHtml(pkg.price || 0)}"></label><label class="student-package-modal__popular">Popular<input data-pkg-popular type="checkbox" ${pkg.popular ? "checked" : ""}></label><button type="button" class="btn btn--danger btn--small" data-pkg-delete>Delete</button></div>`).join("")}</div><div class="student-package-modal__actions"><button type="button" class="btn btn--outline" data-pkg-add>➕ Add New Package</button><button type="button" class="btn btn--primary" data-pkg-save>Save Package</button></div><p class="status-line" data-pkg-msg></p></div>`;
        document.body.appendChild(modal);
        const rows = modal.querySelector(".student-package-modal__rows");
        const addRow = () => { const row = document.createElement("div"); row.className = "student-package-modal__row"; row.innerHTML = `<label>Badge / Discount Label<input data-pkg-label></label><label>Lessons<input data-pkg-lessons type="number" min="1" value="1"></label><label>Price (USD)<input data-pkg-price type="number" min="0.01" step="0.01" value="${escapeHtml(effectivePrice || "")}"></label><label class="student-package-modal__popular">Popular<input data-pkg-popular type="checkbox"></label><button type="button" class="btn btn--danger btn--small" data-pkg-delete>Delete</button>`; rows.appendChild(row); };
        modal.addEventListener("click", async (event) => {
            if (event.target.closest(".student-package-modal__close")) modal.remove();
            if (event.target.closest("[data-pkg-add]")) addRow();
            if (event.target.closest("[data-pkg-delete]")) event.target.closest(".student-package-modal__row")?.remove();
            if (event.target.closest("[data-pkg-save]")) {
                const assignedPackages = [...rows.querySelectorAll(".student-package-modal__row")].map(row => ({ label: row.querySelector("[data-pkg-label]")?.value.trim() || "Lesson Package", lessons: Math.max(1, Number(row.querySelector("[data-pkg-lessons]")?.value || 1)), price: Math.max(0.01, Number(row.querySelector("[data-pkg-price]")?.value || 0)), popular: row.querySelector("[data-pkg-popular]")?.checked === true })).filter(pkg => pkg.price > 0);
                assignedPackages.forEach(pkg => { pkg.badge = pkg.badge || pkg.label; });
                if (!assignedPackages.length) { setStatus(modal.querySelector("[data-pkg-msg]"), "Add at least one package before saving.", "error"); return; }
                try {
                    await window.db.collection("users").doc(studentId).set({ assignedPackages, assignedPackage: assignedPackages[0], updatedAt: window.firebase.firestore.FieldValue.serverTimestamp() }, { merge: true });
                    modal.remove(); await refreshTeacherStudents();
                } catch (error) {
                    console.error("Could not save private packages.", error);
                    setStatus(modal.querySelector("[data-pkg-msg]"), "Could not save packages. Publish the Firestore rules, then try again.", "error");
                }
            }
        });
    }

    els.teacherStudentsList?.addEventListener("click", async (event) => {
        const editPackageBtn = event.target.closest("[data-student-action='edit-package']");
        if (editPackageBtn) { openStudentPackageEditor(editPackageBtn.dataset.studentId); return; }
        const cancelRequestBtn = event.target.closest("[data-student-action='cancel-payment-request']");
        if (cancelRequestBtn) {
            const studentId = cancelRequestBtn.dataset.studentId || "";
            const student = state.studentCache.get(studentId) || {};
            withButtonLoading(cancelRequestBtn, "Canceling...", async () => {
                await window.db.collection("users").doc(studentId).set({ courseAccessRequested: false, paymentStatus: "canceled", paymentNote: "Payment request canceled by teacher.", courseAccessUpdatedAt: Date.now(), updatedAt: window.firebase.firestore.FieldValue.serverTimestamp() }, { merge: true });
                await refreshTeacherStudents();
                setStatus(els.teacherStudentsMsg, `Payment request canceled for ${student.name || student.email || "student"}.`, "success");
                return;
                await saveStudentFinance(studentId, student.balance || 0, validPrice(student.customLessonPrice) || "", {
                    courseAccess: student.courseAccess === true,
                    accessType: student.accessType || "none",
                    paymentStatus: "canceled",
                    paymentNote: "Payment request canceled by teacher before approval.",
                    courseAccessRequested: false,
                    lessonCredits: Number(student.lessonCredits || 0),
                    balanceDelta: 0,
                    lessonDelta: 0,
                    totalPaid: Number(student.totalPaid || 0),
                    operationId: `cancel_payment_request_${studentId}_${Date.now()}`,
                    adjustmentType: "cancel-payment-request",
                });
                await refreshTeacherStudents();
                setStatus(els.teacherStudentsMsg, `Payment request canceled for ${student.name || student.email || "student"}.`, "success");
            }).catch((error) => setStatus(els.teacherStudentsMsg, error.message || "Could not cancel payment request.", "error"));
            return;
        }
        const viewLessonsBtn = event.target.closest("[data-student-action='view-lessons']");
        if (viewLessonsBtn) {
            const studentId = viewLessonsBtn.dataset.studentId;
            openStudentLessonsModal(state.studentCache.get(studentId) || { id: studentId }).catch(console.error);
            return;
        }
        const balanceActionBtn = event.target.closest("[data-student-action='add-payment'], [data-student-action='add-refund']");
        if (balanceActionBtn) {
            const form = balanceActionBtn.closest("[data-student-editor]");
            const studentId = balanceActionBtn.dataset.studentId || "";
            const isPayment = balanceActionBtn.dataset.studentAction === "add-payment";
            const amount = toMoneyValue(form?.querySelector(isPayment ? "[data-student-add-payment]" : "[data-student-add-refund]")?.value);
            const student = state.studentCache.get(studentId) || {};
            if (!studentId || amount <= 0) { setStatus(els.teacherStudentsMsg, "Enter an amount greater than zero.", "error"); return; }
            const effectivePrice = validPrice(form?.querySelector("[data-student-price]")?.value) || validPrice(state.defaultLessonPrice);
            const paymentLessons = isPayment && effectivePrice > 0
                ? Math.max(0, Math.floor((amount + 0.0001) / effectivePrice))
                : 0;
            const restoredLessons = !isPayment ? refundedLessonCount({ amount, effectivePrice }) : 0;
            if (!isPayment && restoredLessons === null) {
                setStatus(els.teacherStudentsMsg, `The returned amount must equal a whole number of lessons at ${formatMoney(effectivePrice || 0)} each. You can also set Remaining Lessons directly.`, "error");
                return;
            }
            const operationId = balanceActionBtn.dataset.operationId || `finance_${studentId}_${isPayment ? "payment" : "refund"}_${Date.now()}`;
            balanceActionBtn.dataset.operationId = operationId;
            withButtonLoading(balanceActionBtn, isPayment ? "Adding..." : "Returning...", async () => {
                await saveStudentFinance(studentId, toMoneyValue(student.balance) + amount, form?.querySelector("[data-student-price]")?.value, {
                    courseAccess: student.courseAccess === true,
                    accessType: student.accessType || "none",
                    paymentStatus: isPayment ? "approved" : (student.paymentStatus || "none"),
                    paymentNote: form?.querySelector("[data-student-payment-note]")?.value || (isPayment ? "Manual payment" : "Teacher credit return"),
                    courseAccessRequested: student.courseAccessRequested === true,
                    allowOverdraft: student.allowOverdraft === true,
                    reviewRequested: student.reviewRequested === true,
                    lessonCredits: Math.max(0, Number(student.lessonCredits || 0)) + (isPayment ? paymentLessons : restoredLessons),
                    balanceDelta: amount,
                    lessonDelta: isPayment ? paymentLessons : restoredLessons,
                    totalPaidDelta: isPayment ? amount : 0,
                    paymentAmount: isPayment ? amount : 0,
                    operationId,
                    adjustmentType: isPayment ? "payment" : "refund",
                });
                delete balanceActionBtn.dataset.operationId;
                await refreshTeacherStudents();
                setStatus(els.teacherStudentsMsg, `${isPayment ? `Payment added and ${paymentLessons} lesson${paymentLessons === 1 ? "" : "s"} credited` : `Credit returned and ${restoredLessons} lesson${restoredLessons === 1 ? "" : "s"} restored`}. New balance: ${formatMoney(toMoneyValue(student.balance) + amount)}.`, "success");
            }).catch((error) => setStatus(els.teacherStudentsMsg, error.message || "Could not update balance.", "error"));
            return;
        }
        const toggle = event.target.closest("[data-student-action='toggle']");
        if (toggle) {
            const item = toggle.closest("[data-student-id]");
            const editor = item?.querySelector("[data-student-editor]");
            if (editor) editor.hidden = !editor.hidden;
            return;
        }

        const dismissRepairBtn = event.target.closest("[data-student-action='dismiss-package-repair']");
        if (dismissRepairBtn) {
            const studentId = dismissRepairBtn.dataset.studentId || "";
            await window.db.collection("users").doc(studentId).set({ packageCreditRepairDismissed: true, packageCreditRepairDismissedAt: Date.now(), updatedAt: window.firebase.firestore.FieldValue.serverTimestamp() }, { merge: true });
            await refreshTeacherStudents();
            setStatus(els.teacherStudentsMsg, "Package credit warning marked as reviewed. No balance or lesson values were changed.", "success");
            return;
        }
        const packageRepairBtn = event.target.closest("[data-student-action='repair-package-credits']");
        if (packageRepairBtn) {
            const studentId = packageRepairBtn.dataset.studentId || "";
            const student = state.studentCache.get(studentId) || {};
            withButtonLoading(packageRepairBtn, "Repairing...", async () => {
                const addedLessons = await repairApprovedPackageCredits(studentId, student);
                await refreshTeacherStudents();
                setStatus(els.teacherStudentsMsg, `Repaired ${addedLessons} missing package lesson${addedLessons === 1 ? "" : "s"} for ${student.name || student.email || "student"}. No extra payment was added.`, "success");
            }).catch((error) => setStatus(els.teacherStudentsMsg, error.message || "Could not repair package credits.", "error"));
            return;
        }

        const quickCreditBtn = event.target.closest("[data-quick-credit]");
        if (quickCreditBtn) {
            const studentId = quickCreditBtn.dataset.studentId;
            const creditAmount = Number(quickCreditBtn.dataset.quickCredit || 0);
            const packageLessons = Number(quickCreditBtn.dataset.packageLessons || 0);
            const isPackageApproval = quickCreditBtn.dataset.approvePackage === "true";
            if (!studentId || creditAmount <= 0) return;
            const student = state.studentCache.get(studentId) || {};
            const currentBalance = Number(student.balance || 0);
            const customLessonPrice = validPrice(student.customLessonPrice);
            const lessonPrice = customLessonPrice || validPrice(getConfiguredLessonPrice());
            const creditedLessonValue = isPackageApproval ? creditAmount : creditAmount;
            const packageUnitPrice = isPackageApproval && packageLessons > 0 ? creditAmount / packageLessons : lessonPrice;
            const newBalance = currentBalance + creditedLessonValue;

            const requestStamp = student.courseAccessRequestedAt?.toMillis?.() || Number(student.courseAccessRequestedAt?.seconds || student.courseAccessRequestedAt || Date.now());
            const operationId = quickCreditBtn.dataset.operationId || `finance_${studentId}_package_${String(student.requestedPackage || requestedPkg).replace(/[^a-zA-Z0-9_-]/g, "_")}_${requestStamp}`;
            quickCreditBtn.dataset.operationId = operationId;
            withButtonLoading(quickCreditBtn, "Adding...", async () => {
                await saveStudentFinance(studentId, newBalance, isPackageApproval ? packageUnitPrice : (customLessonPrice || ""), {
                    courseAccess: student.courseAccess === true,
                    accessType: student.accessType || "manual",
                    paymentStatus: "approved",
                    paymentNote: isPackageApproval
                        ? `Payment ${formatMoney(creditAmount)}; credited ${packageLessons} lessons at ${formatMoney(lessonPrice)}`
                        : `Added +$${creditAmount} credit (Previous: $${currentBalance})`,
                    courseAccessRequested: false,
                    lessonCredits: isPackageApproval
                        ? (Object.prototype.hasOwnProperty.call(student, "lessonCredits")
                            ? Number(student.lessonCredits || 0)
                            : Math.max(0, Math.floor(currentBalance / Math.max(lessonPrice, 0.01)))) + packageLessons
                        : Number(student.lessonCredits || 0),
                    totalPaid: isPackageApproval ? Number(student.totalPaid || 0) + creditAmount : Number(student.totalPaid || 0),
                    balanceDelta: creditedLessonValue,
                    lessonDelta: isPackageApproval ? packageLessons : 0,
                    totalPaidDelta: isPackageApproval ? creditAmount : 0,
                    paymentAmount: creditAmount,
                    operationId,
                    adjustmentType: "payment",
                    assignedPackage: isPackageApproval ? { label: student.requestedPackage || `${packageLessons} Lessons`, lessons: packageLessons, price: creditAmount, unitPrice: packageUnitPrice } : student.assignedPackage,
                });
                delete quickCreditBtn.dataset.operationId;
                await refreshTeacherStudents();
                setStatus(els.teacherStudentsMsg, isPackageApproval
                    ? `Confirmed ${packageLessons} lessons, ${formatMoney(creditAmount)} paid, and ${formatMoney(creditedLessonValue)} lesson value for ${student.name || "student"}.`
                    : `Added +$${creditAmount} to ${student.name || "student"}'s balance (New balance: $${newBalance.toFixed(2)}).`, "success");
            }).catch((error) => {
                setStatus(els.teacherStudentsMsg, error.message || "Could not update balance.", "error");
            });
            return;
        }

        const requestReviewBtn = event.target.closest("[data-student-action='request-review']");
        if (requestReviewBtn) {
            const studentId = requestReviewBtn.dataset.studentId;
            if (!studentId) return;
            const student = state.studentCache.get(studentId) || {};
            const lessonPrice = validPrice(student.customLessonPrice) || "";
            withButtonLoading(requestReviewBtn, "Requesting...", async () => {
                await saveStudentFinance(studentId, student.balance || 0, lessonPrice, {
                    courseAccess: student.courseAccess === true,
                    accessType: student.accessType || "none",
                    paymentStatus: student.paymentStatus || "none",
                    paymentNote: student.paymentNote || "",
                    courseAccessRequested: student.courseAccessRequested === true,
                    allowOverdraft: student.allowOverdraft === true,
                    reviewRequested: true,
                });
                const emailResult = await window.sendReviewRequestViaAppsScript?.({
                    studentId,
                    siteUrl: `${window.location.origin}${window.location.pathname}`,
                });
                await refreshTeacherStudents();
                setStatus(
                    els.teacherStudentsMsg,
                    emailResult?.success
                        ? `Review request and email sent to ${student.name || student.email || "student"}.`
                        : `Review request activated for ${student.name || student.email || "student"}, but the email was not sent.`,
                    emailResult?.success ? "success" : "error"
                );
            }).catch((error) => {
                setStatus(els.teacherStudentsMsg, error.message || "Could not request review.", "error");
            });
            return;
        }

        const invitationBtn = event.target.closest("[data-student-action='send-booking-invitation']");
        if (invitationBtn) {
            const studentId = invitationBtn.dataset.studentId;
            if (!studentId) return;
            const student = state.studentCache.get(studentId) || {};
            studentInvitationTargetId = studentId;
            studentInvitationReturnFocus = invitationBtn;
            const modal = document.getElementById("studentInvitationModal");
            document.getElementById("studentInvitationSubtitle").textContent = "Choose the email to send to " + (student.name || student.email || "this student") + ".";
            setStatus(document.getElementById("studentInvitationMsg"), "");
            modal?.classList.add("modal--open");
            modal?.setAttribute("aria-hidden", "false");
            window.setTimeout(() => modal?.querySelector("[data-invitation-template]")?.focus(), 0);
            return;
        }

        const resetTrialBtn = event.target.closest("[data-student-action='reset-trial']");
        if (resetTrialBtn) {
            const studentId = resetTrialBtn.dataset.studentId;
            if (!studentId) return;
            const student = state.studentCache.get(studentId) || {};
            const label = student.name || student.email || "this student";
            if (!(await showAppConfirm(`Reset the free trial for ${label}?`, { title: "Reset Free Trial", confirmText: "Reset" }))) return;
            withButtonLoading(resetTrialBtn, "Resetting...", async () => {
                await resetStudentFreeTrial(studentId);
                await refreshTeacherStudents();
                setStatus(els.teacherStudentsMsg, `Free trial is available again for ${label}.`, "success");
            }).catch((error) => {
                setStatus(els.teacherStudentsMsg, error.message || "Could not reset the free trial.", "error");
            });
            return;
        }

        const markTrialUsedBtn = event.target.closest("[data-student-action='mark-trial-used']");
        if (markTrialUsedBtn) {
            const studentId = markTrialUsedBtn.dataset.studentId;
            if (!studentId) return;
            const student = state.studentCache.get(studentId) || {};
            const label = student.name || student.email || "this student";
            if (!(await showAppConfirm(`Mark the free trial as used for ${label}?`, { title: "Mark Trial as Used", confirmText: "Mark Used" }))) return;
            withButtonLoading(markTrialUsedBtn, "Saving...", async () => {
                await markStudentTrialUsed(studentId);
                await refreshTeacherStudents();
                setStatus(els.teacherStudentsMsg, `Free trial marked as used for ${label}.`, "success");
            }).catch((error) => {
                setStatus(els.teacherStudentsMsg, error.message || "Could not update free-trial status.", "error");
            });
            return;
        }

        const deleteButton = event.target.closest("[data-student-action='delete']");
        if (!deleteButton) return;
        const item = deleteButton.closest("[data-student-id]");
        const studentId = item?.dataset.studentId || "";
        if (!studentId) return;
        const student = state.studentCache.get(studentId) || {};
        const label = student.name || student.email || "this student";
        const confirmed = await showAppConfirm(`Delete ${label} from Students & Balances? This removes the student profile, but existing bookings stay in the booking history.`, { title: "Delete Student", confirmText: "Delete Student", danger: true });
        if (!confirmed) return;
        withButtonLoading(deleteButton, "Deleting...", async () => {
            await deleteStudentProfile(studentId);
            await refreshTeacherStudents();
            setStatus(els.teacherStudentsMsg, "Student deleted.", "success");
        }).catch((error) => {
            setStatus(els.teacherStudentsMsg, error.message || "Could not delete student.", "error");
        });
    });

    els.teacherStudentsList?.addEventListener("submit", async (event) => {
        const form = event.target.closest("[data-student-editor]");
        if (!form) return;
        event.preventDefault();
        const item = form.closest("[data-student-id]");
        const studentId = item?.dataset.studentId || "";
        if (!studentId) return;
        const submitter = event.submitter;
        const existingStudent = state.studentCache.get(studentId) || {};
        const courseAccessChecked = !!form.querySelector("[data-student-course-access]")?.checked;
        const allowOverdraftChecked = !!form.querySelector("[data-student-allow-overdraft]")?.checked;
        try {
            await withButtonLoading(submitter, "Saving...", async () => {
                await saveStudentFinance(
                    studentId,
                    form.querySelector("[data-student-balance]")?.value,
                    form.querySelector("[data-student-price]")?.value,
                    {
                        courseAccess: courseAccessChecked,
                        accessType: form.querySelector("[data-student-access-type]")?.value || "none",
                        paymentStatus: form.querySelector("[data-student-payment-status]")?.value || "none",
                        paymentNote: form.querySelector("[data-student-payment-note]")?.value || "",
                        courseAccessRequested: !courseAccessChecked && existingStudent.courseAccessRequested === true,
                        allowOverdraft: allowOverdraftChecked,
                        reviewRequested: existingStudent.reviewRequested === true,
                        lessonCredits: Math.max(0, Math.floor(Number(form.querySelector("[data-student-lesson-credits]")?.value || 0))),
                        assignedPackage: (() => {
                            const lessons = Math.floor(Number(form.querySelector("[data-student-package-lessons]")?.value || 0));
                            const price = toMoneyValue(form.querySelector("[data-student-package-price]")?.value);
                            return lessons > 0 && price > 0 ? { label: (form.querySelector("[data-student-package-label]")?.value || "").trim() || `${lessons} Lessons`, lessons, price, unitPrice: price / lessons } : null;
                        })(),
                    }
                );
                await refreshTeacherStudents();
            });
            setStatus(els.teacherStudentsMsg, "Student settings saved.", "success");
        } catch (error) {
            setStatus(els.teacherStudentsMsg, error.message || "Could not save student settings.", "error");
        }
    });

    els.clearBookingsBtn?.addEventListener("click", async () => {
        const confirmed = await showAppConfirm("Delete all bookings from both private and public collections?", { title: "Clear All Bookings", confirmText: "Delete All", danger: true });
        if (!confirmed) return;
        try {
            await withButtonLoading(els.clearBookingsBtn, "Clearing...", async () => {
                await clearAllBookings({ db: window.db });
                await refreshTeacherBookings();
                await renderBookingCalendar();
            });
            setStatus(els.teacherBookingMsg, "All bookings deleted.", "success");
        } catch (error) {
            setStatus(els.teacherBookingMsg, error.message || "Could not delete bookings.", "error");
        }
    });

    els.teacherBookingList?.addEventListener("click", async (event) => {
        const button = event.target.closest("[data-action]");
        if (!button) return;
        const item = button.closest("[data-booking-id]");
        const bookingId = item?.getAttribute("data-booking-id");
        const booking = bookingId ? state.bookingCache.get(bookingId) : null;
        if (!booking || !item) return;

        const action = button.getAttribute("data-action");
        const teacherBookingLoadingText = {
            cancel: "Canceling...",
            reschedule: "Loading times...",
            "confirm-reschedule": "Rescheduling...",
        };
        const shouldShowLoading = Boolean(teacherBookingLoadingText[action]);
        try {
            if (shouldShowLoading) {
                setAppLoading(true, teacherBookingLoadingText[action]);
                setButtonLoading(button, true, teacherBookingLoadingText[action]);
                if (action === "reschedule") {
                    setStatus(els.teacherBookingMsg, "Loading available times...");
                    await waitForLoadingPaint();
                }
            }
            if (action === "classroom") {
                openClassroomDirectly({ ...booking, id: bookingId });
                return;
            }

            if (action === "whatsapp-reminder") {
                sendWhatsAppReminder({ ...booking, id: bookingId });
                return;
            }

            if (action === "complete") {
                await markBookingCompleted(bookingId, booking);
                setStatus(els.teacherBookingMsg, "Lesson marked as completed! Hours taught incremented (+1).", "success");
                await refreshTeacherBookings();
                return;
            }

            if (action === "cancel") {
                await cancelBooking({ db: window.db, firebase: window.firebase, bookingId });
                const deleteResult = await deleteCalendarEventForBooking(bookingId, booking);
                const calendarDeletePending = deleteResult?.success === false && !isAlreadyDeletedCalendarEvent(deleteResult);
                if (!calendarDeletePending) {
                    await window.db.collection("bookings").doc(bookingId).set({
                        calendarDeletePending: false,
                        calendarSyncState: "synced",
                        calendarLastSyncedAt: Date.now(),
                        calendarSyncLastError: "",
                        updatedAt: Date.now(),
                    }, { merge: true });
                }
                setStatus(
                    els.teacherBookingMsg,
                    calendarDeletePending
                        ? "Booking canceled. Calendar removal will be retried."
                        : "Booking canceled.",
                    "success"
                );
                await refreshTeacherBookings();
                await renderBookingCalendar();
                return;
            }

            if (action === "reschedule") {
                await openRescheduleModal({
                    role: "teacher",
                    bookingId,
                    booking: { ...booking, id: bookingId },
                    allowCustom: true,
                });
                return;
            }

            if (action === "close-reschedule") {
                const panel = item.querySelector(".booking-item__resched");
                if (panel) panel.innerHTML = "";
                return;
            }

            if (action === "confirm-reschedule") {
                const select = item.querySelector(".booking-resched-select");
                const selectedSlot = Number(select?.value || 0);
                const customSlot = getCustomTeacherSlotMs(item);
                const newSlot = selectedSlot || customSlot;
                if (!newSlot) {
                    setStatus(els.teacherBookingMsg, "Choose an available slot or enter a custom date and time.", "error");
                    return;
                }
                if (newSlot <= Date.now()) {
                    setStatus(els.teacherBookingMsg, "Choose a future time.", "error");
                    return;
                }
                await rescheduleTeacherBooking(bookingId, booking, newSlot);
                setStatus(els.teacherBookingMsg, "Booking rescheduled.", "success");
                await refreshTeacherBookings();
                await renderBookingCalendar();
            }
        } catch (error) {
            setStatus(els.teacherBookingMsg, error.message || "Booking update failed.", "error");
        } finally {
            if (shouldShowLoading) {
                setAppLoading(false);
                setButtonLoading(button, false);
            }
        }
    });

    els.googleConnectBtn?.addEventListener("click", async (event) => {
        if (!state.teacherUser) {
            setStatus(els.googleCalendarStatus, "Sign in as a teacher first.", "error");
            return;
        }
        const ok = await withButtonLoading(event.currentTarget, "Connecting...", async () => {
            await ensureGoogleCalendarModuleLoaded();
            return window.connectToGoogleCalendar?.((success, message) => {
                state.googleCalendarMessage = success ? "Connection saved." : (message || "Connection failed.");
            });
        });
        if (ok) {
            state.googleCalendarMessage = "Connection saved.";
        }
        await refreshGoogleCalendarStatus();
    });

    els.googleDisconnectBtn?.addEventListener("click", async (event) => {
        await withButtonLoading(event.currentTarget, "Disconnecting...", async () => {
            await ensureGoogleCalendarModuleLoaded();
            return window.disconnectFromGoogleCalendar?.();
        });
        state.googleCalendarMessage = "Google Calendar disconnected.";
        await refreshGoogleCalendarStatus();
    });

    els.googleImportBtn?.addEventListener("click", async (event) => {
        let removedCount = 0;
        await withButtonLoading(event.currentTarget, "Importing...", async () => {
            await refreshRuntimeBusyBlocks({ force: true, minDays: 31 });
            if (!state.busySyncReady) {
                throw new Error(state.busySyncMessage || "Could not load Google Calendar busy times.");
            }
            removedCount = await removeImportedCalendarExceptions();
            await renderBookingCalendar();
        }).then(async () => {
            const count = state.runtimeBusyBlocks.length;
            state.googleCalendarMessage = `Busy times refreshed through Apps Script (${count} event${count === 1 ? "" : "s"})${removedCount ? `; removed ${removedCount} stale imported block${removedCount === 1 ? "" : "s"}` : ""}.`;
            await refreshGoogleCalendarStatus();
        }).catch((error) => {
            setStatus(els.googleCalendarStatus, error?.message || "Import failed.", "error");
        });
    });

    els.googleTestPreplyBtn?.addEventListener("click", async (event) => {
        const result = await withButtonLoading(event.currentTarget, "Testing...", async () => {
            await ensureGoogleCalendarModuleLoaded();
            return window.testPreplyCalendarAccess?.();
        });
        setStatus(els.googleCalendarStatus, result?.message || "Test finished.", result?.success ? "success" : "error");
    });

    els.savePreplyBtn?.addEventListener("click", (event) => {
        withButtonLoading(event.currentTarget, "Saving...", () => savePreplyCalendarId()).catch((error) => {
            setStatus(els.googleCalendarStatus, error.message || "Could not save Preply calendar ID.", "error");
        });
    });

    const teacherDashboardEl = document.getElementById("teacherDashboard");
    if (teacherDashboardEl) {
        teacherDashboardEl.addEventListener("click", (event) => {
            const tabBtn = event.target.closest("[data-teacher-tab]");
            if (tabBtn && tabBtn.dataset.teacherTab) {
                switchTeacherTab(tabBtn.dataset.teacherTab);
                return;
            }
            const gotoBtn = event.target.closest("[data-goto-tab]");
            if (gotoBtn && gotoBtn.dataset.gotoTab) {
                switchTeacherTab(gotoBtn.dataset.gotoTab);
                return;
            }
        });
    }
}
