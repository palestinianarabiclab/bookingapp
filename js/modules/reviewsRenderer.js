import { escapeHtml, getReviewTimestamp } from "./formatters.js?v=20261224-modular";

export function sortReviews(list, sortMode = "newest") {
    const sortedList = [...(Array.isArray(list) ? list : [])];
    if (sortMode === "highest_rated") {
        sortedList.sort((a, b) => {
            const ratingA = Number(a.rating || 5);
            const ratingB = Number(b.rating || 5);
            if (ratingB !== ratingA) return ratingB - ratingA;
            return getReviewTimestamp(b) - getReviewTimestamp(a);
        });
    } else {
        sortedList.sort((a, b) => getReviewTimestamp(b) - getReviewTimestamp(a));
    }
    return sortedList;
}

export function buildPublicReviewCardHtml(r, teacherName = "Farouq Murtaja") {
    const rating = Number(r.rating || 5);
    const stars = "⭐".repeat(Math.min(5, Math.max(1, rating)));
    const avatarText = escapeHtml(r.avatar || (r.name ? r.name.substring(0, 2).toUpperCase() : "ST"));
    const safeTeacher = escapeHtml(teacherName);
    return `
        <div class="review-item" id="review-${escapeHtml(r.id)}" itemscope itemtype="https://schema.org/Review">
            <span itemprop="itemReviewed" itemscope itemtype="https://schema.org/Course" hidden>
                <meta itemprop="name" content="Private Online Palestinian Arabic Lessons with ${safeTeacher}" />
                <meta itemprop="description" content="One-on-one online Palestinian and Levantine Arabic conversation lessons." />
                <span itemprop="provider" itemscope itemtype="https://schema.org/Person">
                    <meta itemprop="name" content="${safeTeacher}" />
                </span>
            </span>
            <div class="review-top">
                <div class="reviewer-info" itemprop="author" itemscope itemtype="https://schema.org/Person">
                    <span class="reviewer-avatar">${avatarText}</span>
                    <div>
                        <strong itemprop="name">${escapeHtml(r.name || "Student")}</strong>
                        <span class="reviewer-country">${escapeHtml(r.country || "🌐 Student")}</span>
                    </div>
                </div>
                <span class="review-date">${escapeHtml(r.date || "Recent")}</span>
            </div>
            <div class="review-stars" itemprop="reviewRating" itemscope itemtype="https://schema.org/Rating">
                <meta itemprop="ratingValue" content="${rating}" />
                <meta itemprop="bestRating" content="5" />
                <meta itemprop="worstRating" content="1" />
                ${stars}
            </div>
            <p class="review-text" itemprop="reviewBody">"${escapeHtml(r.text || "")}"</p>
            <span class="review-tag">${escapeHtml(r.tag || "Arabic Lesson")}</span>
        </div>
    `;
}

export function buildAdminReviewCardHtml(r) {
    const showSource = r.source && !/preply/i.test(String(r.source));
    return `
        <div class="review-admin-card" data-review-id="${escapeHtml(r.id)}">
            <div class="review-admin-card__main">
                <div class="review-admin-card__author">${escapeHtml(r.name || "Student")} (${escapeHtml(r.country || "Country")}) - ⭐ ${Number(r.rating || 5)}/5</div>
                <div class="review-admin-card__meta">Tag: ${escapeHtml(r.tag || "Lesson")} | Date: ${escapeHtml(r.date || "Recent")}${showSource ? " | " + escapeHtml(r.source) : ""}</div>
                <div class="review-admin-card__text">"${escapeHtml(r.text || "")}"</div>
            </div>
            <button type="button" class="btn btn--ghost btn--small" data-action="delete-review" data-id="${escapeHtml(r.id)}">Delete</button>
        </div>
    `;
}
