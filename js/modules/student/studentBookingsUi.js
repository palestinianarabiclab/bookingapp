export function createStudentBookingsUiModule(ctx) {
    const {
        MIN_BOOKING_LEAD_MINUTES,
        STUDENT_CHANGE_CUTOFF_MS,
        addDaysToDateKey,
        bookingDeps,
        els,
        escapeHtml,
        formatDateKey,
        formatMoney,
        formatSlotTime,
        formatTimezoneGmt,
        formatWeekRangeLabel,
        getAvailableSlots,
        getConfiguredLessonPrice,
        getDateKey,
        getDisplayTimezone,
        getLessonAccessState,
        getLessonEntryLabel,
        getSchedulableSlots,
        getScheduleStartDateKey,
        getStudentTotalLessonCredits,
        getUpcomingRelativeTime,
        isLessonHistorical,
        isStudentSignedIn,
        isUnchargedPaidBooking,
        normalizePayPalLink,
        openClassroomDirectly,
        refreshRuntimeBusyBlocks,
        setRescheduleSelectedSlot,
        setSelectedSlot,
        setStatus,
        state,
        syncBookingGridSelection,
        syncLessonFeedbackPrompt,
        updateBookingDayControls,
        validPrice,
        zonedDateTimeToUtcMs,
    } = ctx;

    let upcomingBannerInterval = null;

    function updateStudentBalanceUi() {
        const signedIn = isStudentSignedIn();
        if (els.studentBalanceCard) {
            els.studentBalanceCard.hidden = !signedIn;
        }
        if (!signedIn) return;
        
        if (els.studentBalanceValue) {
            els.studentBalanceValue.textContent = "Lesson credits";
        }

        if (els.studentLessonPriceValue) {
            const lessonRate = validPrice(state.studentProfile?.lessonUnitPrice);
            els.studentLessonPriceValue.textContent = lessonRate ? `Your lesson rate: ${formatMoney(lessonRate)}` : "";
            els.studentLessonPriceValue.hidden = !lessonRate;
            els.studentLessonPriceValue.style.display = lessonRate ? "block" : "none";
        }

        const remainingBadge = document.getElementById("studentRemainingLessonsBadge");
        if (remainingBadge) {
            const ownedLessons = getStudentTotalLessonCredits();
            const reservedLessons = Math.max(0, Number(state.studentEntitlement?.reservedLessonCredits || 0));
            const availableLessons = Math.max(0, ownedLessons - reservedLessons);
            if (availableLessons > 0) {
                remainingBadge.innerHTML = `<span><small>Total</small><strong>${ownedLessons}</strong></span><span><small>Reserved</small><strong>${reservedLessons}</strong></span><span class="is-available"><small>Available</small><strong>${availableLessons}</strong></span>`;
            } else {
                remainingBadge.innerHTML = `<span><small>Total</small><strong>${ownedLessons}</strong></span><span><small>Reserved</small><strong>${reservedLessons}</strong></span><span class="is-empty"><small>Available</small><strong>0</strong></span>`;
            }
        }

        const trialNotice = document.getElementById("studentTrialNotice");
        if (trialNotice) {
            const profile = state.studentProfile || {};
            if (profile.trialUsed !== true) {
                trialNotice.hidden = false;
                trialNotice.style.display = "block";
            } else {
                trialNotice.hidden = true;
                trialNotice.style.display = "none";
            }
        }

        const transactionsList = document.getElementById("studentTransactionsList");
        if (transactionsList) {
            transactionsList.hidden = true;
            transactionsList.replaceChildren();
            return;
            const profile = state.studentProfile || {};
            const txs = profile.transactions || [];
            if (!txs.length) {
                transactionsList.innerHTML = `<div class="small-note" style="text-align: center; color: var(--ink-light); padding: 10px 0;">No financial transactions recorded yet.</div>`;
            } else {
                const sortedTxs = [...txs].sort((a, b) => b.at - a.at);
                transactionsList.innerHTML = sortedTxs.map((tx) => {
                    const isCredit = tx.amount > 0;
                    const amountSign = isCredit ? `+$${tx.amount.toFixed(2)}` : (tx.amount === 0 ? "Free" : `-$${Math.abs(tx.amount).toFixed(2)}`);
                    const amountStyle = isCredit 
                        ? "color: #059669; font-weight: 700;" 
                        : (tx.amount === 0 ? "color: #2563eb; font-weight: 700;" : "color: #dc2626; font-weight: 700;");
                    const dateStr = new Date(tx.at).toLocaleString("en-US", {
                        weekday: "short",
                        year: "numeric",
                        month: "short",
                        day: "numeric",
                        hour: "2-digit",
                        minute: "2-digit",
                        hour12: true
                    });
                    const timeActionLabel = isCredit ? "Added on" : "Charged on";
                    return `
                        <div style="display: flex; justify-content: space-between; align-items: center; border-bottom: 1px solid var(--line); padding: 8px 0; gap: 8px;">
                            <div>
                               <div style="font-weight: 600; color: var(--ink); text-align: left;">${escapeHtml(tx.description)}</div>
                               <div style="font-size: 0.75rem; color: var(--muted); margin-top: 2px;">📅 ${timeActionLabel}: ${dateStr}</div>
                            </div>
                            <div style="text-align: right; min-width: 90px;">
                               <span style="${amountStyle}">${amountSign}</span>
                               <div style="font-size: 0.75rem; color: var(--muted); font-weight: 500; margin-top: 2px;">Balance: $${tx.newBalance.toFixed(2)}</div>
                            </div>
                        </div>
                    `;
                }).join("");
            }
        }
    }

    function updateStudentOfferUi() {
        const offers = state.bookingSettings.courseOffers || {};
        const lessonPrice = getConfiguredLessonPrice();
        const customLessonPrice = isStudentSignedIn() ? validPrice(state.studentProfile?.lessonUnitPrice) : 0;
        const effectiveLessonPrice = customLessonPrice || lessonPrice;
        const rateText = customLessonPrice
            ? `Your rate: ${formatMoney(customLessonPrice)} / lesson`
            : (state.profileSettings?.rateText ? `Regular rate: ${state.profileSettings.rateText}` : "Rate set by teacher");
        const lessonRateDisplay = document.getElementById("lessonRateDisplay");
        if (lessonRateDisplay) lessonRateDisplay.textContent = rateText;
        if (els.preplyRateDisplay && !state.profileSettings?.rateText) {
            els.preplyRateDisplay.textContent = rateText;
        }
        if (els.studentPaypalReminder) {
            const reminder = offers.paypalReminder ||
                "Just a quick reminder: when you choose to pay through PayPal, please choose Goods and Services. Choosing another option may affect my PayPal account.";
            const paypalLink = normalizePayPalLink(offers.paypalPaymentLink);
            els.studentPaypalReminder.textContent = reminder;
            if (els.studentPaypalLink) {
                els.studentPaypalLink.dataset.paypalBase = paypalLink;
                els.studentPaypalLink.hidden = !paypalLink;
                els.studentPaypalLink.disabled = !paypalLink || !state.selectedPackage;
            }
        }

        const studentPackages = Array.isArray(state.studentProfile?.assignedPackages) && state.studentProfile.assignedPackages.length
            ? state.studentProfile.assignedPackages
            : (state.studentProfile?.assignedPackage ? [state.studentProfile.assignedPackage] : []);
        let pkgs = studentPackages.length
            ? studentPackages.filter((pkg) => Number(pkg?.lessons) > 0 && Number(pkg?.price) > 0).map((pkg) => ({
                ...pkg,
                label: pkg.label || pkg.badge || `${pkg.lessons} Lessons ($${pkg.price})`,
                badge: pkg.badge || pkg.label || "",
            }))
            : (Array.isArray(offers.packages) ? offers.packages : []);
        pkgs = pkgs.map((pkg) => {
            const lessons = Math.max(1, Math.floor(Number(pkg?.lessons || 1)));
            if (lessons === 1 && effectiveLessonPrice > 0) return { ...pkg, price: effectiveLessonPrice };
            if (!studentPackages.length && customLessonPrice > 0 && lessonPrice > 0) {
                return { ...pkg, price: Math.round((Number(pkg.price || 0) / lessonPrice) * customLessonPrice * 100) / 100 };
            }
            return pkg;
        });
        const stillExists = pkgs.some(p => p.lessons === state.selectedPackage?.lessons && p.price === state.selectedPackage?.price);
        if (!stillExists) state.selectedPackage = null;

        const packagesGrid = document.getElementById("packagesGrid");
        if (packagesGrid) {
            packagesGrid.innerHTML = pkgs.map(p => {
                const isSelected = state.selectedPackage && state.selectedPackage.lessons === p.lessons && state.selectedPackage.price === p.price;
                const popularClass = p.popular ? " package-card--popular" : "";
                const selectedClass = isSelected ? " is-selected" : "";
                const popularLabelStyle = p.popular ? "background: #059669; color: #fff;" : "background: var(--accent); color: #fff;";
                return `
                    <div class="package-card${popularClass}${selectedClass}" style="cursor: pointer;" data-package-lessons="${p.lessons}" data-package-price="${p.price}" data-package-label="${escapeHtml(p.lessons + " Lessons ($" + p.price + ")")}">
                        ${p.badge ? `<span style="font-size: 0.75rem; ${popularLabelStyle} padding: 2px 6px; border-radius: 12px; font-weight: 700;">${escapeHtml(p.badge)}</span>` : ""}
                        <h4 style="margin: 6px 0 2px;">${p.lessons} Lesson${p.lessons === 1 ? "" : "s"}</h4>
                        <strong style="${p.popular ? "color: #047857;" : "color: var(--ink);"} font-size: 1.1rem;">$${p.price}</strong>
                    </div>
                `;
            }).join("");
        }
        const paymentPackagesGrid = document.getElementById("paymentPackagesGrid");
        if (paymentPackagesGrid) paymentPackagesGrid.innerHTML = packagesGrid?.innerHTML || "";

        const sidebarContainer = document.getElementById("sidebarPackagesContainer");
        if (sidebarContainer) {
            sidebarContainer.innerHTML = pkgs.map(p => {
                const badgeText = p.popular ? (p.badge || "Popular") : p.badge;
                return `
                    <div class="sidebar-package-item">
                        <span class="sidebar-package-label">
                            ${p.lessons} Lesson${p.lessons === 1 ? "" : "s"}
                            ${badgeText ? `<span class="sidebar-package-badge">${escapeHtml(badgeText)}</span>` : ""}
                        </span>
                        <strong class="sidebar-package-price">$${p.price}</strong>
                    </div>
                `;
            }).join("");
        }
    }

    async function renderBookingCalendar() {
        if (!window.db) return;
        const timezone = getDisplayTimezone();
        if (els.bookingTimezoneLabel) {
            els.bookingTimezoneLabel.textContent = `Showing times in ${timezone}`;
        }

        if (!state.busySyncReady) {
            setSelectedSlot(null);
            if (els.bookingWeeklyGrid) els.bookingWeeklyGrid.innerHTML = "";
            if (els.bookingEmptyState) {
                els.bookingEmptyState.hidden = false;
                els.bookingEmptyState.textContent = state.busySyncMessage
                    || "Calendar sync is unavailable. Please refresh in a moment.";
            }
            return;
        }

        const weekStartDateKey = getScheduleStartDateKey(state.bookingWeekOffset, timezone);
        const weekEndDateKey = addDaysToDateKey(weekStartDateKey, 7);
        const [startYear, startMonth, startDay] = weekStartDateKey.split("-").map(Number);
        const [endYear, endMonth, endDay] = weekEndDateKey.split("-").map(Number);
        const weekStart = new Date(zonedDateTimeToUtcMs(timezone, startYear, startMonth, startDay, 0, 0));
        const weekEnd = new Date(zonedDateTimeToUtcMs(timezone, endYear, endMonth, endDay, 0, 0));
        const schedule = await getSchedulableSlots(7, bookingDeps(), {
            rangeStartMs: weekStart.getTime(),
            rangeEndMs: weekEnd.getTime(),
            minimumLeadMinutes: MIN_BOOKING_LEAD_MINUTES,
        });
        const slotsByDate = new Map();
        schedule.forEach((slot) => {
            if (!slot.available) return;
            const slotDateKey = getDateKey(new Date(slot.startMs), timezone);
            if (!slotsByDate.has(slotDateKey)) {
                slotsByDate.set(slotDateKey, []);
            }
            slotsByDate.get(slotDateKey).push(slot);
        });
        const days = [];

        for (let i = 0; i < 7; i += 1) {
            const dateKey = addDaysToDateKey(weekStartDateKey, i);
            const slots = slotsByDate.get(dateKey) || [];
            days.push({
                dateKey,
                slots,
                firstSlotMs: slots[0]?.startMs || null,
            });
        }

        const fallbackVisibleDate = days.find((day) => day.dateKey === state.visibleDateKey)
            ? state.visibleDateKey
            : (days.find((day) => day.slots.length)?.dateKey || days[0]?.dateKey || "");
        state.visibleDateKey = fallbackVisibleDate;

        if (els.bookingWeekLabel) {
            const weekLabelEndKey = addDaysToDateKey(weekStartDateKey, 6);
            els.bookingWeekLabel.textContent = formatWeekRangeLabel(state.bookingWeekOffset, weekStartDateKey, weekLabelEndKey);
        }
        updateBookingDayControls();

        if (!els.bookingWeeklyGrid) return;
        els.bookingWeeklyGrid.innerHTML = "";
        let hasAny = false;
        let anyDayHasMoreThan5 = false;

        days.forEach((day, dayIndex) => {
            const column = document.createElement("div");
            column.className = `booking-day-column${day.slots.length ? "" : " is-empty"}${day.dateKey === state.visibleDateKey ? " is-focused" : ""}`;
            column.dataset.dateKey = day.dateKey;
            column.style.setProperty("--col-index", String(dayIndex));
            
            const weekdayShort = formatDateKey(day.dateKey, { weekday: "short" });
            const dayNumber = formatDateKey(day.dateKey, { day: "numeric" });
            
            const header = document.createElement("div");
            header.className = "booking-day-header";
            
            // Accent bar color: first day gets gray (#9ca3af), other days get pink (#f43f5e)
            const accentColor = dayIndex === 0 ? "#9ca3af" : "#f43f5e";
            
            header.innerHTML = `
                <div class="booking-day-accent-bar" style="background-color: ${accentColor};"></div>
                <div class="booking-day-label">${escapeHtml(weekdayShort)}</div>
                <div class="booking-day-date">${escapeHtml(dayNumber)}</div>
            `;
            column.appendChild(header);

            const body = document.createElement("div");
            body.className = "booking-day-slots";

            if (!day.slots.length) {
                const empty = document.createElement("div");
                empty.className = "booking-day-empty";
                empty.textContent = "No open times";
                body.appendChild(empty);
            } else {
                hasAny = true;
                const sortedSlots = [...day.slots].sort((a, b) => a.startMs - b.startMs);
                if (sortedSlots.length > 5) {
                    anyDayHasMoreThan5 = true;
                }
                const visibleSlots = (!state.showAllSlots) ? sortedSlots.slice(0, 5) : sortedSlots;
                
                visibleSlots.forEach((slot) => {
                    const btn = document.createElement("button");
                    btn.type = "button";
                    btn.className = `slot-btn${state.selectedSlotMs === slot.startMs ? " is-selected" : ""}`;
                    btn.dataset.slotStart = String(slot.startMs);
                    btn.textContent = new Date(slot.startMs).toLocaleTimeString([], {
                        hour: "2-digit",
                        minute: "2-digit",
                        hour12: false,
                        timeZone: timezone,
                    });
                    btn.addEventListener("click", () => {
                        state.visibleDateKey = day.dateKey;
                        setSelectedSlot(slot.startMs);
                        syncBookingGridSelection();
                    });
                    body.appendChild(btn);
                });
            }

            column.appendChild(body);
            els.bookingWeeklyGrid.appendChild(column);
        });

        // Generate mobile day selector tabs dynamically
        const mobileTabsContainer = document.getElementById("bookingMobileDayTabs");
        if (mobileTabsContainer) {
            mobileTabsContainer.innerHTML = "";
            days.forEach((day) => {
                const tabBtn = document.createElement("button");
                tabBtn.type = "button";
                tabBtn.className = `mobile-day-tab${day.dateKey === state.visibleDateKey ? " is-active" : ""}${day.slots.length ? "" : " is-empty"}`;
                
                const weekdayShort = formatDateKey(day.dateKey, { weekday: "short" });
                const dayNumber = formatDateKey(day.dateKey, { day: "numeric" });
                
                // Show first 2 characters of weekday name (e.g., Mo, Tu, We)
                const narrowDayName = weekdayShort ? weekdayShort.substring(0, 2) : "";
                
                tabBtn.innerHTML = `
                    <span class="mobile-day-tab-name">${escapeHtml(narrowDayName)}</span>
                    <span class="mobile-day-tab-num">${escapeHtml(dayNumber)}</span>
                    ${day.slots.length ? '<span class="mobile-day-tab-dot"></span>' : ''}
                `;
                
                tabBtn.addEventListener("click", () => {
                    state.visibleDateKey = day.dateKey;
                    renderBookingCalendar().catch(console.error);
                });
                mobileTabsContainer.appendChild(tabBtn);
            });
        }

        if (els.bookingEmptyState) {
            els.bookingEmptyState.hidden = hasAny;
        }

        if (els.viewFullScheduleRow) {
            if (anyDayHasMoreThan5) {
                els.viewFullScheduleRow.style.display = "flex";
                if (els.viewFullScheduleBtn) {
                    els.viewFullScheduleBtn.textContent = state.showAllSlots ? "View simple schedule" : "View full schedule";
                }
            } else {
                els.viewFullScheduleRow.style.display = "none";
            }
        }

        if (state.selectedSlotMs) {
            const stillAvailable = schedule.some((slot) => slot.available && slot.startMs === state.selectedSlotMs);
            if (!stillAvailable) setSelectedSlot(null);
        }
    }

    function renderUpcomingLessonBanner(bookings) {
        const bannerEl = document.getElementById("upcomingLessonBanner");
        if (!bannerEl) return;

        if (upcomingBannerInterval) {
            clearInterval(upcomingBannerInterval);
            upcomingBannerInterval = null;
        }

        if (!bookings || !bookings.length) {
            bannerEl.style.display = "none";
            bannerEl.innerHTML = "";
            return;
        }

        const now = Date.now();
        const activeAndFuture = bookings.filter((b) => {
            const status = (b.status || "").toLowerCase();
            if (status === "canceled" || status === "completed") return false;
            
            const slotStart = Number(b.slot || 0);
            const slotEnd = slotStart + Number(b.durationMinutes || 50) * 60 * 1000;
            
            // Show if active now or starting in less than 15 hours
            if (now >= slotStart && now < slotEnd) return true;
            if (slotStart > now && (slotStart - now) <= 15 * 60 * 60 * 1000) return true;
            
            return false;
        });

        if (!activeAndFuture.length) {
            bannerEl.style.display = "none";
            bannerEl.innerHTML = "";
            return;
        }

        // Sort ascending to get the closest one
        activeAndFuture.sort((a, b) => Number(a.slot) - Number(b.slot));
        const nextBooking = activeAndFuture[0];
        const slotStart = Number(nextBooking.slot);
        const slotEnd = slotStart + Number(nextBooking.durationMinutes || 50) * 60 * 1000;

        bannerEl.style.display = "block";

        const updateBannerContent = () => {
            const currentNow = Date.now();
            if (currentNow >= slotEnd) {
                renderUpcomingLessonBanner(bookings);
                return;
            }
            const isLive = currentNow >= slotStart && currentNow < slotEnd;
            const accessState = getLessonAccessState(slotStart, currentNow);
            let titleHtml = "";
            let countdownText = "";
            let buttonLabel = getLessonEntryLabel(accessState);
            let pulseClass = "";

            const timezone = getDisplayTimezone();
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

            if (isLive) {
                const minsActive = Math.floor((currentNow - slotStart) / 60000);
                titleHtml = `<span style="color: #ef4444; font-weight: 800; display: inline-flex; align-items: center; gap: 6px;">🔴 Arabic Lesson is LIVE NOW!</span>`;
                countdownText = `Active lesson started ${minsActive} min${minsActive === 1 ? "" : "s"} ago.`;
                pulseClass = "pulse-active";
            } else {
                titleHtml = `Arabic Lesson`;
                countdownText = getUpcomingRelativeTime(slotStart);
                const timeToStart = slotStart - currentNow;
                if (timeToStart <= 15 * 60 * 1000) {
                    pulseClass = "pulse-active";
                }
            }

            const studentDisplayName = state.currentUser?.displayName || state.currentUser?.name || nextBooking?.studentName || "Student";
            const studentInitial = (studentDisplayName.trim()[0] || "S").toUpperCase();
            const motivationalQuotes = [
                "Ready for your next Arabic lesson? Every step brings you closer to fluency! 🌟",
                "Get ready! Consistency is the secret to mastering a new language 🚀",
                "Welcome! Let's build your Arabic skills step by step today ✨",
                "Ready to learn? Great progress happens one lesson at a time 🎓"
            ];
            const quoteIndex = (nextBooking?.slot || 0) % motivationalQuotes.length;
            const motivationalPhrase = motivationalQuotes[quoteIndex];

            bannerEl.innerHTML = `
                <div class="upcoming-banner-card">
                    <div class="upcoming-banner-main" style="display: flex; flex-direction: column; gap: 8px;">
                        <div style="display: flex; align-items: center; gap: 12px; margin-bottom: 4px;">
                            <div style="width: 46px; height: 46px; background: var(--primary); color: #fff; display: flex; align-items: center; justify-content: center; font-weight: 800; font-size: 1.3rem; border-radius: var(--radius-sm); flex-shrink: 0; box-shadow: 0 4px 12px rgba(15,118,110,0.22);">
                                ${escapeHtml(studentInitial)}
                            </div>
                            <div>
                                <div style="font-weight: 800; font-size: 1.2rem; color: var(--ink); line-height: 1.2;">Welcome, ${escapeHtml(studentDisplayName)} 👋</div>
                                <div style="font-size: 0.82rem; color: var(--primary-dark); font-weight: 600; margin-top: 2px;">${escapeHtml(motivationalPhrase)}</div>
                            </div>
                        </div>
                        <div>
                            <div class="upcoming-banner-time" style="font-size: 1.12rem; font-weight: 800; color: var(--ink);">${escapeHtml(fullTimeStr)}</div>
                            <div style="font-size: 0.82rem; color: var(--primary); font-weight: 700; margin-top: -2px; text-transform: uppercase; letter-spacing: 0.4px;">${escapeHtml(dateStr)}</div>
                            <div style="font-size: 0.76rem; color: var(--muted); font-weight: 700; margin-top: 2px;">Timezone: ${escapeHtml(timezone)} (${escapeHtml(formatTimezoneGmt(timezone))})</div>
                            <div class="upcoming-banner-countdown" style="margin: 6px 0 12px 0; font-size: 0.92rem; font-weight: 700; color: var(--muted); display: flex; align-items: center; gap: 6px;">
                                <span style="display: inline-block; width: 8px; height: 8px; border-radius: 50%; background: var(--primary);"></span>
                                ${countdownText}
                            </div>
                        </div>
                        <div>
                            <button class="btn upcoming-banner-btn ${pulseClass}" id="bannerJoinBtn" ${accessState.canEnter ? "" : "disabled"} aria-disabled="${accessState.canEnter ? "false" : "true"}">
                                🎓 ${buttonLabel}
                            </button>
                        </div>
                    </div>
                    <!-- Custom Stacked retro clock Illustration SVG themed to site colors -->
                    <svg width="125" height="125" viewBox="0 0 130 130" fill="none" xmlns="http://www.w3.org/2000/svg" style="align-self: flex-end; margin-left: auto; flex-shrink: 0;">
                        <!-- Base Amber Radio/Clock -->
                        <rect x="25" y="80" width="85" height="40" rx="8" fill="#F59E0B" stroke="var(--ink)" stroke-width="2.5" />
                        <rect x="35" y="105" width="30" height="8" rx="2" fill="#D97706" />
                        <circle cx="80" cy="100" r="6" fill="#0F766E" stroke="var(--ink)" stroke-width="2" />
                        <circle cx="95" cy="100" r="6" fill="#0F766E" stroke="var(--ink)" stroke-width="2" />
                        
                        <!-- Middle Terracotta Clock -->
                        <rect x="35" y="55" width="60" height="30" rx="6" fill="#C2410C" stroke="var(--ink)" stroke-width="2.5" />
                        <rect x="42" y="60" width="46" height="20" rx="3" fill="#FFFDF9" stroke="var(--ink)" stroke-width="2" />
                        <!-- Hands of middle clock -->
                        <path d="M65 70 L75 70" stroke="var(--ink)" stroke-width="2.5" stroke-linecap="round" />
                        <path d="M65 70 L65 63" stroke="#C2410C" stroke-width="2" stroke-linecap="round" />
                        <circle cx="65" cy="70" r="2.5" fill="var(--ink)" />

                        <!-- Top Teal Alarm Clock -->
                        <!-- Legs -->
                        <line x1="45" y1="52" x2="40" y2="58" stroke="var(--ink)" stroke-width="3" stroke-linecap="round" />
                        <line x1="85" y1="52" x2="90" y2="58" stroke="var(--ink)" stroke-width="3" stroke-linecap="round" />
                        <!-- Bells -->
                        <circle cx="45" cy="18" r="7" fill="#5F6875" stroke="var(--ink)" stroke-width="2" />
                        <path d="M42 22 L48 28" stroke="var(--ink)" stroke-width="3" />
                        <circle cx="85" cy="18" r="7" fill="#5F6875" stroke="var(--ink)" stroke-width="2" />
                        <path d="M88 22 L82 28" stroke="var(--ink)" stroke-width="3" />
                        <!-- Bell handle -->
                        <path d="M55 12 H75" stroke="var(--ink)" stroke-width="3" stroke-linecap="round" />
                        <!-- Body -->
                        <circle cx="65" cy="35" r="20" fill="#0F766E" stroke="var(--ink)" stroke-width="2.5" />
                        <circle cx="65" cy="35" r="15" fill="#FFFDF9" stroke="var(--ink)" stroke-width="2" />
                        <!-- Hands -->
                        <path d="M65 35 L73 38" stroke="var(--ink)" stroke-width="2" stroke-linecap="round" />
                        <path d="M65 35 L60 28" stroke="var(--ink)" stroke-width="2" stroke-linecap="round" />
                        <circle cx="65" cy="35" r="2" fill="var(--ink)" />
                    </svg>
                </div>
            `;

            // Wire button action
            const btn = bannerEl.querySelector("#bannerJoinBtn");
            if (accessState.canEnter) {
                btn?.addEventListener("click", () => {
                    openClassroomDirectly(nextBooking);
                });
            }
        };

        updateBannerContent();
        
        // Update every 30 seconds to keep countdown accurate
        upcomingBannerInterval = setInterval(() => {
            if (!document.hidden) updateBannerContent();
        }, 30000);
    }

    async function loadStudentBookings({ includeHistory = false, expandHistory = false } = {}) {
        if (!els.bookingStatusList) return;
        els.bookingStatusList.innerHTML = "";
        if (!state.currentUser || state.currentRole !== "student") {
            state.reservedPaidLessons = 0;
            els.bookingStatusList.innerHTML = "<div class=\"small-note\">Sign in to see your bookings.</div>";
            return;
        }
        try {
            const email = state.currentUser.email || "";
            let snapUid = null;
            let snapEmail = null;

            // 1. Query bookings by studentUid
            try {
                let uidQuery = window.db
                    .collection("bookings")
                    .where("studentUid", "==", state.currentUser.uid);
                if (!includeHistory) uidQuery = uidQuery.where("slot", ">=", Date.now() - 60 * 24 * 60 * 60 * 1000);
                snapUid = await uidQuery.orderBy("slot", "desc").limit(includeHistory ? 100 : 40).get();
            } catch (e) {
                console.warn("Failed querying bookings by studentUid:", e);
            }

            // 2. Query bookings by email
            if (email && (!snapUid || snapUid.empty)) {
                try {
                    let emailQuery = window.db
                        .collection("bookings")
                        .where("email", "==", email);
                    if (!includeHistory) emailQuery = emailQuery.where("slot", ">=", Date.now() - 60 * 24 * 60 * 60 * 1000);
                    snapEmail = await emailQuery.orderBy("slot", "desc").limit(includeHistory ? 100 : 40).get();
                } catch (e) {
                    console.warn("Failed querying bookings by email:", e);
                }
            }

            const rowsMap = new Map();

            if (snapUid) {
                snapUid.forEach((doc) => {
                    const data = doc.data() || {};
                    const existing = rowsMap.get(doc.id) || {};
                    rowsMap.set(doc.id, { ...existing, id: doc.id, ...data });
                });
            }
            if (snapEmail) {
                snapEmail.forEach((doc) => {
                    const data = doc.data() || {};
                    const existing = rowsMap.get(doc.id) || {};
                    rowsMap.set(doc.id, { ...existing, id: doc.id, ...data });
                });
            }

            const rows = Array.from(rowsMap.values());
            rows.sort((a, b) => (b.slot || 0) - (a.slot || 0));
            state.reservedPaidLessons = rows.filter(isUnchargedPaidBooking).length;
            updateStudentBalanceUi();
            await syncLessonFeedbackPrompt(rows);

            const now = Date.now();
            let upcomingBookings = rows.filter((b) => {
                const status = (b.status || "booked").toLowerCase();
                if (status === "canceled" || status === "completed") return false;
                return !isLessonHistorical(b, now);
            });

            // Update the upcoming lesson countdown banner
            renderUpcomingLessonBanner(rows);

            const takenBookings = rows.filter((b) => {
                const status = (b.status || "booked").toLowerCase();
                if (status === "canceled") return false;
                return status === "completed" || isLessonHistorical(b, now);
            });

            const canceledBookings = rows.filter((b) => {
                return (b.status || "booked").toLowerCase() === "canceled";
            });

            // Generate Upcoming HTML
            let upcomingHtml = "";
            if (!upcomingBookings.length) {
                upcomingHtml = `<div class="small-note" style="padding: 10px 0; text-align: center;">No upcoming lessons booked.</div>`;
            } else {
                upcomingHtml = upcomingBookings.map((b) => {
                    const status = (b.status || "booked").toLowerCase();
                    const label = status === "rescheduled" ? "Rescheduled" : "Booked";
                    const canReschedule = Number(b.slot || 0) - Date.now() >= STUDENT_CHANGE_CUTOFF_MS;
                    const isLateWindow = Number(b.slot || 0) - Date.now() < STUDENT_CHANGE_CUTOFF_MS;

                    const deadlineMs = Number(b.slot || 0) - STUDENT_CHANGE_CUTOFF_MS;
                    const formattedDeadline = formatSlotTime(deadlineMs);
                    const msLeft = deadlineMs - Date.now();
                    let deadlineText = "";
                    let deadlineStyle = "";

                    if (msLeft > 0) {
                        const hrsLeft = Math.floor(msLeft / 3600000);
                        const minsLeft = Math.floor((msLeft % 3600000) / 60000);
                        let timeLeftStr = "";
                        if (hrsLeft >= 24) {
                            const daysLeft = Math.floor(hrsLeft / 24);
                            const remainingHrs = hrsLeft % 24;
                            timeLeftStr = `${daysLeft}d ${remainingHrs}h left`;
                        } else {
                            timeLeftStr = `${hrsLeft}h ${minsLeft}m left`;
                        }
                        deadlineText = `Reschedule Deadline: <strong>${escapeHtml(formattedDeadline)}</strong> (${timeLeftStr} left to change without penalty)`;
                        deadlineStyle = "background-color: rgba(15, 118, 110, 0.08); border: 1px solid rgba(15, 118, 110, 0.22); color: var(--primary-dark); font-weight: 600;";
                    } else {
                        deadlineText = `⚠️ Late cancellation window: Reschedule Deadline Passed on <strong>${escapeHtml(formattedDeadline)}</strong>. Free modification is locked.`;
                        deadlineStyle = "background-color: #fef2f2; border: 1px solid #fee2e2; color: #991b1b; font-weight: 500;";
                    }

                    const cutoffNote = `
                        <div class="reschedule-deadline-warning" style="margin-top: 8px; font-size: 0.78rem; border-radius: var(--radius-sm); padding: 8px 12px; display: flex; align-items: center; gap: 6px; ${deadlineStyle}">
                            <span style="line-height: 1.4;">${deadlineText}</span>
                        </div>
                    `;
                    const teacherNotice = b.studentNotice
                        ? `<div class="student-booking-notice"><strong>Schedule updated by teacher</strong><span>${escapeHtml(b.studentNotice)}</span></div>`
                        : "";
                    
                    return `
                        <div class="booking-status-item-card" data-student-booking-id="${escapeHtml(b.id)}">
                            <div>
                                <strong style="font-size: 0.95rem; color: var(--ink);">${escapeHtml(formatSlotTime(b.slot))}</strong>
                                <div style="font-size: 0.8rem; margin-top: 4px; display: flex; align-items: center; gap: 6px;">
                                    <span style="background: rgba(15, 118, 110, 0.12); color: var(--primary-dark); padding: 3px 8px; border-radius: 6px; font-weight: 700; font-size: 0.72rem; border: 1px solid rgba(15, 118, 110, 0.2);">${escapeHtml(label)}</span>
                                </div>
                            </div>
                            ${teacherNotice}
                            ${cutoffNote}
                            <div class="booking-item__actions" style="display: flex; flex-wrap: wrap; gap: 6px; margin-top: 8px;">
                                <button class="btn btn--primary btn--small" data-student-action="classroom" data-student-booking-id="${escapeHtml(b.id)}">🎓 Enter Classroom</button>
                                <button class="btn btn--ghost btn--small" data-student-action="cancel">Cancel</button>
                                <button class="btn btn--outline btn--small" data-student-action="reschedule" ${canReschedule ? "" : "disabled"}>Reschedule</button>
                            </div>
                            <div class="booking-item__resched"></div>
                        </div>
                    `;
                }).join("");
            }

            // Generate Taken HTML
            let takenHtml = "";
            if (!takenBookings.length) {
                takenHtml = `<div class="small-note" style="padding: 10px 0; text-align: center;">No completed lessons recorded yet.</div>`;
            } else {
                takenHtml = takenBookings.map((b) => {
                    const isCompleted = b.status === "completed";
                    const label = isCompleted ? "Completed & Attended" : "Taken";
                    return `
                        <div class="booking-status-item-card" style="opacity: 0.85;">
                            <div>
                                <strong style="font-size: 0.9rem; color: var(--ink);">${escapeHtml(formatSlotTime(b.slot))}</strong>
                                <div style="font-size: 0.8rem; margin-top: 2px; display: flex; align-items: center; gap: 6px;">
                                    <span style="background: #dcfce7; color: #15803d; padding: 2px 6px; border-radius: 4px; font-weight: 700; font-size: 0.72rem;">${label}</span>
                                    <span style="color: var(--muted); font-size: 0.75rem;">Lesson completed successfully</span>
                                </div>
                            </div>
                        </div>
                    `;
                }).join("");
            }

            // Generate Canceled HTML
            let canceledHtml = "";
            if (canceledBookings.length) {
                canceledHtml = canceledBookings.map((b) => {
                    return `
                        <div class="booking-status-item-card" style="opacity: 0.65; background: #fafafa;">
                            <div>
                                <strong style="font-size: 0.9rem; color: var(--muted); text-decoration: line-through;">${escapeHtml(formatSlotTime(b.slot))}</strong>
                                <div style="font-size: 0.8rem; margin-top: 2px;">
                                    <span style="background: #f1f5f9; color: #475569; padding: 2px 6px; border-radius: 4px; font-weight: 700; font-size: 0.72rem;">Canceled</span>
                                </div>
                            </div>
                        </div>
                    `;
                }).join("");
            }

            // Output collapsible HTML structure
            els.bookingStatusList.innerHTML = `
                <div class="booking-status-section">
                    <div class="booking-section-header" id="upcomingSectionHeader">
                        <h4 class="booking-section-title">
                            <span>📅 Upcoming Lessons</span>
                            <span class="section-badge-count accent">${upcomingBookings.length}</span>
                        </h4>
                        <button class="btn-toggle-section" id="toggleUpcomingBtn">Hide ▲</button>
                    </div>
                    <div class="booking-section-content" id="upcomingSectionContent">
                        ${upcomingHtml}
                    </div>
                </div>

                <div class="booking-status-section" style="margin-top: 16px;">
                    <div class="booking-section-header" id="completedSectionHeader">
                        <h4 class="booking-section-title">
                            <span>🎓 Lessons You've Taken</span>
                            <span class="section-badge-count">${takenBookings.length}</span>
                        </h4>
                        <button class="btn-toggle-section" id="toggleCompletedBtn">${expandHistory ? "Hide ▲" : "Show ▼"}</button>
                    </div>
                    <div class="booking-section-content" id="completedSectionContent" style="display: ${expandHistory ? "block" : "none"};">
                        ${takenHtml}
                        ${canceledBookings.length ? `
                            <div style="margin: 16px 0 8px 0; border-top: 1px dashed var(--line); padding-top: 12px; font-weight: 700; font-size: 0.85rem; color: var(--muted);">
                                ❌ Canceled Bookings History
                            </div>
                            ${canceledHtml}
                        ` : ""}
                    </div>
                </div>
            `;

            const upContent = document.getElementById("upcomingSectionContent");
            const upToggleBtn = document.getElementById("toggleUpcomingBtn");
            const compContent = document.getElementById("completedSectionContent");
            const compToggleBtn = document.getElementById("toggleCompletedBtn");

            const toggleUpcoming = () => {
                if (upContent.style.display === "none") {
                    upContent.style.display = "block";
                    upToggleBtn.textContent = "Hide ▲";
                } else {
                    upContent.style.display = "none";
                    upToggleBtn.textContent = "Show ▼";
                }
            };

            const toggleCompleted = async () => {
                if (compContent.style.display === "none") {
                    if (!includeHistory) {
                        await loadStudentBookings({ includeHistory: true, expandHistory: true });
                        return;
                    }
                    compContent.style.display = "block";
                    compToggleBtn.textContent = "Hide ▲";
                } else {
                    compContent.style.display = "none";
                    compToggleBtn.textContent = "Show ▼";
                }
            };

            document.getElementById("upcomingSectionHeader")?.addEventListener("click", (e) => {
                if (!e.target.closest("button") && !e.target.closest(".booking-item__actions")) {
                    toggleUpcoming();
                }
            });
            upToggleBtn?.addEventListener("click", (e) => {
                e.stopPropagation();
                toggleUpcoming();
            });

            document.getElementById("completedSectionHeader")?.addEventListener("click", (e) => {
                if (!e.target.closest("button") && !e.target.closest(".booking-item__actions")) {
                    toggleCompleted();
                }
            });
            compToggleBtn?.addEventListener("click", async (e) => {
                e.stopPropagation();
                await toggleCompleted();
            });

        } catch (error) {
            console.error("Could not load student bookings.", error);
            els.bookingStatusList.innerHTML = "<div class=\"small-note\">Unable to load your bookings right now.</div>";
        }
    }

    async function renderRescheduleModalSlots() {
        if (!els.rescheduleGrid) return;
        setStatus(els.rescheduleMsg, "");
        els.rescheduleGrid.innerHTML = "<div class=\"small-note\">Loading available times...</div>";
        const offset = Math.max(0, state.rescheduleModal.weekOffset || 0);
        state.rescheduleModal.weekOffset = offset;
        if (els.rescheduleWeekPrev) els.rescheduleWeekPrev.disabled = offset === 0;
        const timezone = getDisplayTimezone();
        const startKey = getScheduleStartDateKey(offset, timezone);
        const endKey = addDaysToDateKey(startKey, 6);
        if (els.rescheduleWeekLabel) {
            els.rescheduleWeekLabel.textContent = formatWeekRangeLabel(offset, startKey, endKey);
        }

        await refreshRuntimeBusyBlocks({ minDays: (offset + 1) * 7 + 1 });
        const [startYear, startMonth, startDay] = startKey.split("-").map(Number);
        const weekEndKey = addDaysToDateKey(startKey, 7);
        const [endYear, endMonth, endDay] = weekEndKey.split("-").map(Number);
        const rangeStartMs = zonedDateTimeToUtcMs(timezone, startYear, startMonth, startDay, 0, 0);
        const rangeEndMs = zonedDateTimeToUtcMs(timezone, endYear, endMonth, endDay, 0, 0);
        const slots = await getAvailableSlots(7, bookingDeps(), {
            excludeBookingId: state.rescheduleModal.bookingId,
            rangeStartMs,
            rangeEndMs,
        });
        const days = Array.from({ length: 7 }, (_, index) => {
            const dateKey = addDaysToDateKey(startKey, index);
            return { dateKey, slots: [] };
        });
        const dayMap = new Map(days.map((day) => [day.dateKey, day]));
        slots.forEach((slotDate) => {
            const dateKey = getDateKey(slotDate, timezone);
            if (dayMap.has(dateKey)) {
                dayMap.get(dateKey).slots.push(slotDate);
            }
        });

        const html = days.map((day) => {
            const daySlots = day.slots
                .sort((a, b) => a.getTime() - b.getTime())
                .map((slotDate) => {
                    const ts = slotDate.getTime();
                    const label = slotDate.toLocaleTimeString([], {
                        hour: "2-digit",
                        minute: "2-digit",
                        timeZone: timezone,
                    });
                    return `<button type="button" class="slot-btn reschedule-slot-btn" data-reschedule-slot="${ts}">${escapeHtml(label)}</button>`;
                })
                .join("");
            return `
                <div class="booking-day-column ${daySlots ? "" : "is-empty"}">
                    <div class="booking-day-header">
                        <div class="booking-day-label">${escapeHtml(formatDateKey(day.dateKey, { weekday: "short" }))}</div>
                        <div class="booking-day-date">${escapeHtml(formatDateKey(day.dateKey, { month: "short", day: "numeric" }))}</div>
                    </div>
                    <div class="booking-day-slots">
                        ${daySlots || "<div class=\"booking-day-empty\">No times</div>"}
                    </div>
                </div>
            `;
        }).join("");
        els.rescheduleGrid.innerHTML = html;
        setRescheduleSelectedSlot(state.rescheduleModal.selectedSlot);
    }

    function clearUpcomingBannerInterval() {
        if (upcomingBannerInterval) {
            clearInterval(upcomingBannerInterval);
            upcomingBannerInterval = null;
        }
    }

    return {
        updateStudentBalanceUi,
        updateStudentOfferUi,
        renderBookingCalendar,
        renderUpcomingLessonBanner,
        loadStudentBookings,
        renderRescheduleModalSlots,
        clearUpcomingBannerInterval,
    };
}
