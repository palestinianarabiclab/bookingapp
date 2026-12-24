import {
    escapeHtml,
    formatMoney,
    toMoneyValue,
    formatStudentRegistrationDate,
} from "./formatters.js?v=20261224-modular";

export function buildTeacherStudentCardHtml(student, {
    availableLessons = 0,
    reservedLessons = 0,
    remainingLessons = 0,
    lessonPrice = "",
    priceHintHtml = "",
    packageRepairNeeded = false,
    creditedPackageLessons = 0,
    priceCardFirst = false,
} = {}) {
    const balance = formatMoney(student.balance);
    const courseAccess = student.courseAccess === true;
    const accessLabel = courseAccess ? "Course: unlocked" : "Course: locked";
    const requestedPkg = student.requestedPackage || "Lesson Package";
    const requestedAmt = Number(student.requestedAmount || 0);
    const requestedLessons = Number(student.requestedLessons || 0);
    const accessRequested = (student.courseAccessRequested === true || student.paymentStatus === "pending")
        && requestedAmt > 0
        && requestedLessons > 0;
    const requestLabel = accessRequested && !courseAccess ? " | Access requested" : "";
    const reviewRequested = student.reviewRequested === true;
    const hasSubmittedReview = student.hasSubmittedReview === true;
    const reviewStatus = hasSubmittedReview
        ? "Review submitted"
        : reviewRequested
            ? "Review requested"
            : "Review not requested";
    const trialUsed = student.trialUsed === true;
    const registeredFull = formatStudentRegistrationDate(student, { includeTime: true });
    const studentId = escapeHtml(student.id);

    const remainingCardHtml = `
        <label class="field student-finance-card student-finance-card--detail">
            <span>Remaining Lessons — set exact number</span>
            <input data-student-lesson-credits type="number" min="0" step="1" value="${escapeHtml(remainingLessons)}" />
            <small>${reservedLessons} reserved · ${availableLessons} currently available</small>
        </label>`;

    const priceCardHtml = `
        <label class="field student-finance-card student-finance-card--detail">
            <span>Custom Lesson Price ($, optional)</span>
            <input data-student-price type="number" min="0" step="0.01" value="${escapeHtml(lessonPrice)}" />
            <small>${priceHintHtml}</small>
        </label>`;

    const detailCardsHtml = priceCardFirst
        ? `${priceCardHtml}${remainingCardHtml}`
        : `${remainingCardHtml}${priceCardHtml}`;

    return `
        <div class="student-admin-item" data-student-id="${studentId}">
            <button class="student-admin-item__summary" type="button" data-student-action="toggle">
                <span class="student-admin-item__identity">
                    <span class="student-admin-item__avatar">${escapeHtml(String(student.name || student.email || "S").slice(0, 1).toUpperCase())}</span>
                    <span>
                        <strong>${escapeHtml(student.name || "Student")}</strong>
                        <span>${escapeHtml(student.email || "")}</span>
                        <span class="student-admin-item__joined">📅 Joined: ${escapeHtml(registeredFull)}</span>
                    </span>
                </span>
                <span class="student-admin-metrics">
                    <span class="student-admin-metric"><small>Available</small><strong>${availableLessons}</strong></span>
                    <span class="student-admin-metric"><small>Reserved</small><strong>${reservedLessons}</strong></span>
                    <span class="student-admin-metric"><small>Balance</small><strong>${balance}</strong></span>
                    <span class="student-admin-metric student-admin-metric--status"><small>Access</small><strong>${accessLabel.replace("Course: ", "")}${requestLabel}</strong></span>
                </span>
                <span class="student-admin-item__chevron" aria-hidden="true">⌄</span>
            </button>
            <form class="student-admin-editor" data-student-editor hidden>
                <div class="student-admin-editor__head">
                    <div><strong>Student account</strong><span>${escapeHtml(student.phone || "No phone number")} · 📅 Registered: ${escapeHtml(registeredFull)}</span></div>
                    <div class="student-admin-editor__actions">
                        <button class="btn btn--outline btn--small" type="button" data-student-action="send-booking-invitation" data-student-id="${studentId}">Send Lesson Invitation</button>
                        <button class="btn btn--outline btn--small" type="button" data-student-action="view-lessons" data-student-id="${studentId}">View Lessons & deductions</button>
                        <button class="btn btn--outline btn--small" type="button" data-student-action="edit-package" data-student-id="${studentId}">Edit Package</button>
                    </div>
                </div>
                ${accessRequested ? `
                    <div style="background: #fef3c7; border: 1px solid #f59e0b; color: #92400e; padding: 10px 12px; border-radius: 8px; font-weight: 600; margin-bottom: 12px; font-size: 0.9rem; display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 8px;">
                        <span>Payment Request: <strong>${escapeHtml(requestedPkg)}</strong> ${requestedAmt && !String(requestedPkg).includes("$") ? `($${requestedAmt})` : ""}</span>
                        <span style="display:flex; gap:6px; flex-wrap:wrap;"><button type="button" class="btn btn--primary btn--small" data-quick-credit="${requestedAmt}" data-package-lessons="${requestedLessons}" data-approve-package="true" data-student-id="${studentId}" ${requestedAmt > 0 && requestedLessons > 0 ? "" : "disabled"}>Confirm ${requestedLessons} lessons / ${formatMoney(requestedAmt)}</button><button type="button" class="btn btn--outline btn--small" data-student-action="cancel-payment-request" data-student-id="${studentId}">Cancel request</button></span>
                    </div>
                ` : ""}

                ${packageRepairNeeded ? `
                    <div style="background: #fff7ed; border: 1px solid #fed7aa; color: #9a3412; padding: 10px 12px; border-radius: 8px; font-weight: 600; margin-bottom: 12px; font-size: 0.9rem; display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 8px;">
                        <span>Approved package needs lesson-credit repair: <strong>${escapeHtml(requestedPkg)}</strong> · credited ${creditedPackageLessons}/${requestedLessons}</span>
                        <span style="display:flex; gap:6px; flex-wrap:wrap;"><button type="button" class="btn btn--outline btn--small" data-student-action="repair-package-credits" data-student-id="${studentId}">Repair ${requestedLessons - creditedPackageLessons} lesson${requestedLessons - creditedPackageLessons === 1 ? "" : "s"}</button><button type="button" class="btn btn--ghost btn--small" data-student-action="dismiss-package-repair" data-student-id="${studentId}">Mark as reviewed</button></span>
                    </div>
                ` : ""}

                <div class="student-admin-redundant-note" style="margin-bottom: 10px;">
                    <span style="font-size: 0.8rem; font-weight: 700; color: var(--ink-light); display: block; margin-bottom: 4px;">⚡ Quick Add Credit (1-Click):</span>
                    <div class="quick-credit-btn-group">
                        <span class="small-note">Use the balance and lesson-price fields below for manual adjustments.</span>
                    </div>
                </div>

                <div style="margin-bottom: 12px; background: #f8fafc; border: 1px solid var(--line); border-radius: 8px; padding: 10px 12px; display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap;">
                    <span style="font-size: 0.86rem; font-weight: 700; color: var(--ink);">Review status: ${escapeHtml(reviewStatus)}</span>
                    ${hasSubmittedReview ? "" : `
                        <button type="button" class="btn btn--outline btn--small" data-student-action="request-review" data-student-id="${studentId}" ${reviewRequested ? "disabled" : ""}>
                            ${reviewRequested ? "Review Requested" : "Ask for Review"}
                        </button>
                    `}
                </div>

                <div class="student-trial-control">
                    <span><strong>Free trial:</strong> ${trialUsed ? "Already used" : "Available"}</span>
                    <button type="button" class="btn btn--outline btn--small" data-student-action="${trialUsed ? "reset-trial" : "mark-trial-used"}" data-student-id="${studentId}">
                        ${trialUsed ? "Reset Free Trial" : "Mark Trial as Used"}
                    </button>
                </div>

                <div class="student-finance-grid">
                    <label class="field student-finance-card student-finance-card--payment">
                        <span>Payment Received (+$)<small>Paid money; adds balance and lessons.</small></span>
                        <input data-student-add-payment type="number" min="0" step="0.01" placeholder="100" />
                        <button class="btn btn--primary btn--small" type="button" data-student-action="add-payment" data-student-id="${studentId}">Add Payment</button>
                    </label>
                    <label class="field student-finance-card student-finance-card--refund">
                        <span>Return Credit / Refund (+$)<small>Returns value without recording a payment.</small></span>
                        <input data-student-add-refund type="number" min="0" step="0.01" placeholder="10" />
                        <button class="btn btn--outline btn--small" type="button" data-student-action="add-refund" data-student-id="${studentId}">Return Credit</button>
                    </label>
                    <label class="field student-finance-card student-finance-card--total">
                        <span>Total Balance ($) — set exact amount</span>
                        <input data-student-balance type="number" step="0.01" value="${escapeHtml(toMoneyValue(student.balance))}" />
                    </label>
                    ${detailCardsHtml}
                </div>
                <div style="display: flex; gap: 24px; margin-bottom: 12px; flex-wrap: wrap;">
                    <label class="field checkbox-field" style="margin: 0; flex: 1; min-width: 200px;">
                        <span>Course Access</span>
                        <label><input data-student-course-access type="checkbox" ${courseAccess ? "checked" : ""} /> Unlock full course for this student</label>
                    </label>
                    <label class="field checkbox-field" style="margin: 0; flex: 1; min-width: 250px;">
                        <span>Overdraft Booking</span>
                        <label><input data-student-allow-overdraft type="checkbox" ${student.allowOverdraft === true ? "checked" : ""} /> Allow booking with 0 or negative balance</label>
                    </label>
                </div>
                <div class="inline-fields">
                    <label class="field">
                        <span>Access Type</span>
                        <select data-student-access-type>
                            <option value="none" ${!courseAccess ? "selected" : ""}>No access</option>
                            <option value="lifetime" ${student.accessType === "lifetime" ? "selected" : ""}>Lifetime</option>
                            <option value="trial" ${student.accessType === "trial" ? "selected" : ""}>Trial</option>
                            <option value="manual" ${student.accessType === "manual" ? "selected" : ""}>Manual</option>
                        </select>
                    </label>
                    <label class="field">
                        <span>Payment Status</span>
                        <select data-student-payment-status>
                            <option value="none" ${!student.paymentStatus || student.paymentStatus === "none" ? "selected" : ""}>None</option>
                            <option value="pending" ${student.paymentStatus === "pending" ? "selected" : ""}>Pending</option>
                            <option value="approved" ${student.paymentStatus === "approved" ? "selected" : ""}>Approved</option>
                        </select>
                    </label>
                    <label class="field">
                        <span>Payment Note</span>
                        <input data-student-payment-note type="text" value="${escapeHtml(student.paymentNote || "")}" placeholder="PayPal email, transaction ID, offer..." />
                    </label>
                </div>
                <div class="action-row">
                    <button class="btn btn--primary btn--small" type="submit" data-student-action="save">Save Student</button>
                    <button class="btn btn--ghost btn--small" type="button" data-student-action="delete">Delete Student</button>
                </div>
            </form>
        </div>
    `;
}
