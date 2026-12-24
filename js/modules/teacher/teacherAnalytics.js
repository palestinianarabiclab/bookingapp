import { escapeHtml } from "../formatters.js?v=20261224-modular";

function formatDuration(seconds) {
    const sec = Math.max(0, Math.round(Number(seconds || 0)));
    if (sec < 60) return `${sec}s`;
    const mins = Math.floor(sec / 60);
    const rem = sec % 60;
    if (mins < 60) return rem > 0 ? `${mins}m ${rem}s` : `${mins}m`;
    const hrs = Math.floor(mins / 60);
    const remMins = mins % 60;
    return `${hrs}h ${remMins}m`;
}

function countryCodeToFlag(code) {
    const clean = String(code || "").trim().toUpperCase();
    if (!/^[A-Z]{2}$/.test(clean)) return "🌍";
    return String.fromCodePoint(...[...clean].map((ch) => 127397 + ch.charCodeAt(0)));
}

function formatVisitTime(ms) {
    const stamp = Number(ms || 0);
    if (!stamp) return "—";
    try {
        return new Date(stamp).toLocaleString(undefined, {
            month: "short",
            day: "numeric",
            hour: "2-digit",
            minute: "2-digit",
        });
    } catch {
        return "—";
    }
}

function renderBarList(entries, emptyMessage) {
    if (!entries.length) {
        return `<div class="small-note">${escapeHtml(emptyMessage)}</div>`;
    }
    const maxVal = Math.max(1, entries[0].count);
    return entries.map((item) => {
        const pct = Math.max(4, Math.round((item.count / maxVal) * 100));
        return `
            <div class="analytics-bar-row">
                <div class="analytics-bar-row__head">
                    <span class="analytics-bar-row__label">${escapeHtml(item.label)}</span>
                    <strong class="analytics-bar-row__value">${item.count}${item.suffix ? ` <small>${escapeHtml(item.suffix)}</small>` : ""}</strong>
                </div>
                <div class="analytics-bar-track">
                    <div class="analytics-bar-fill" style="width:${pct}%"></div>
                </div>
            </div>
        `;
    }).join("");
}

export function createTeacherAnalyticsController() {
    let cachedSessions = [];
    let wired = false;

    function getRangeCutoff(rangeKey) {
        const now = Date.now();
        if (rangeKey === "today") {
            const d = new Date();
            d.setHours(0, 0, 0, 0);
            return d.getTime();
        }
        if (rangeKey === "7d") return now - 7 * 24 * 60 * 60 * 1000;
        if (rangeKey === "30d") return now - 30 * 24 * 60 * 60 * 1000;
        return 0;
    }

    function render() {
        const rangeSelect = document.getElementById("analyticsRangeSelect");
        const rangeKey = rangeSelect?.value || "7d";
        const cutoff = getRangeCutoff(rangeKey);
        const sessions = cachedSessions.filter((s) => Number(s.startedAt || 0) >= cutoff);

        const totalVisits = sessions.length;
        const uniqueVisitors = new Set(sessions.map((s) => s.visitorId || s.sessionId)).size;
        const totalDuration = sessions.reduce((sum, s) => sum + Math.max(0, Number(s.durationSec || 0)), 0);
        const avgDuration = totalVisits > 0 ? Math.round(totalDuration / totalVisits) : 0;

        const countryMap = new Map();
        const clickMap = new Map();
        const deviceMap = new Map();
        const referrerMap = new Map();
        const allErrors = [];

        sessions.forEach((s) => {
            const countryName = String(s.country || "Unknown").trim() || "Unknown";
            const flag = countryCodeToFlag(s.countryCode);
            const cKey = `${flag} ${countryName}`;
            countryMap.set(cKey, (countryMap.get(cKey) || 0) + 1);

            const dev = String(s.device || "Desktop");
            deviceMap.set(dev, (deviceMap.get(dev) || 0) + 1);

            const ref = String(s.referrer || "Direct");
            referrerMap.set(ref, (referrerMap.get(ref) || 0) + 1);

            if (s.clicks && typeof s.clicks === "object") {
                Object.entries(s.clicks).forEach(([label, count]) => {
                    const n = Math.max(0, Number(count || 0));
                    if (n > 0) clickMap.set(label, (clickMap.get(label) || 0) + n);
                });
            }

            if (Array.isArray(s.errors)) {
                s.errors.forEach((err) => {
                    if (!err || !err.message) return;
                    allErrors.push({
                        at: Number(err.at || s.lastActiveAt || s.startedAt || 0),
                        source: err.source || "runtime",
                        message: err.message,
                        country: cKey,
                        device: dev,
                    });
                });
            }
        });

        const topCountries = [...countryMap.entries()]
            .sort((a, b) => b[1] - a[1])
            .slice(0, 10)
            .map(([label, count]) => ({
                label,
                count,
                suffix: totalVisits > 0 ? `(${Math.round((count / totalVisits) * 100)}%)` : "",
            }));

        const topClicks = [...clickMap.entries()]
            .sort((a, b) => b[1] - a[1])
            .slice(0, 12)
            .map(([label, count]) => ({ label, count, suffix: "clicks" }));

        const devicesAndRefs = [
            ...[...deviceMap.entries()].sort((a, b) => b[1] - a[1]).map(([label, count]) => ({ label: `📱 ${label}`, count })),
            ...[...referrerMap.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([label, count]) => ({ label: `🔗 ${label}`, count })),
        ];

        const visitsVal = document.getElementById("analyticsTotalVisitsVal");
        const uniqueSub = document.getElementById("analyticsUniqueSub");
        const avgTimeVal = document.getElementById("analyticsAvgDurationVal");
        const topCountryVal = document.getElementById("analyticsTopCountryVal");
        const errorsVal = document.getElementById("analyticsErrorsVal");

        if (visitsVal) visitsVal.textContent = totalVisits.toLocaleString();
        if (uniqueSub) uniqueSub.textContent = `${uniqueVisitors.toLocaleString()} unique visitors`;
        if (avgTimeVal) avgTimeVal.textContent = formatDuration(avgDuration);
        if (topCountryVal) topCountryVal.textContent = topCountries[0] ? topCountries[0].label : "—";
        if (errorsVal) {
            errorsVal.textContent = String(allErrors.length);
            errorsVal.style.color = allErrors.length > 0 ? "#b91c1c" : "#0f766e";
        }

        const countriesEl = document.getElementById("analyticsCountriesList");
        const clicksEl = document.getElementById("analyticsClicksList");
        const devicesEl = document.getElementById("analyticsDevicesList");
        const errorsEl = document.getElementById("analyticsErrorsList");
        const recentEl = document.getElementById("analyticsRecentVisitsList");

        if (countriesEl) countriesEl.innerHTML = renderBarList(topCountries, "No visits recorded in this period yet.");
        if (clicksEl) clicksEl.innerHTML = renderBarList(topClicks, "No button clicks recorded in this period yet.");
        if (devicesEl) devicesEl.innerHTML = renderBarList(devicesAndRefs, "No device or traffic source data yet.");

        if (errorsEl) {
            if (!allErrors.length) {
                errorsEl.innerHTML = `<div class="analytics-healthy-badge">✅ No visitor errors recorded in this period. Your site is running smoothly!</div>`;
            } else {
                allErrors.sort((a, b) => b.at - a.at);
                errorsEl.innerHTML = allErrors.slice(0, 25).map((err) => `
                    <div class="analytics-error-item">
                        <div class="analytics-error-item__meta">
                            <span><strong>${escapeHtml(err.source)}</strong> · ${escapeHtml(err.country)} · ${escapeHtml(err.device)}</span>
                            <span>${escapeHtml(formatVisitTime(err.at))}</span>
                        </div>
                        <div class="analytics-error-item__msg">${escapeHtml(err.message)}</div>
                    </div>
                `).join("");
            }
        }

        if (recentEl) {
            if (!sessions.length) {
                recentEl.innerHTML = `<div class="small-note">No recent visits yet.</div>`;
            } else {
                recentEl.innerHTML = sessions.slice(0, 25).map((s) => {
                    const flag = countryCodeToFlag(s.countryCode);
                    const clickTotal = s.clicks && typeof s.clicks === "object"
                        ? Object.values(s.clicks).reduce((sum, n) => sum + Number(n || 0), 0)
                        : 0;
                    const errCount = Array.isArray(s.errors) ? s.errors.length : Number(s.errorCount || 0);
                    return `
                        <div class="analytics-visit-row">
                            <div>
                                <strong>${flag} ${escapeHtml(s.country || "Unknown")}</strong>
                                <span class="small-note">${escapeHtml(s.device || "Desktop")} · ${escapeHtml(s.referrer || "Direct")}</span>
                            </div>
                            <div class="analytics-visit-row__stats">
                                <span>⏱ ${escapeHtml(formatDuration(s.durationSec))}</span>
                                <span>🖱️ ${clickTotal}</span>
                                ${errCount > 0 ? `<span class="analytics-visit-err">⚠️ ${errCount}</span>` : `<span class="analytics-visit-ok">✓ OK</span>`}
                                <span class="small-note">${escapeHtml(formatVisitTime(s.startedAt))}</span>
                            </div>
                        </div>
                    `;
                }).join("");
            }
        }
    }

    async function load() {
        const statusEl = document.getElementById("analyticsStatusMsg");
        if (!window.db) return;
        if (statusEl) statusEl.textContent = "Loading visitor analytics...";
        try {
            const snap = await window.db
                .collection("siteAnalytics")
                .orderBy("startedAt", "desc")
                .limit(500)
                .get();
            cachedSessions = snap.docs.map((doc) => ({ id: doc.id, ...(doc.data() || {}) }));
            render();
            if (statusEl) {
                statusEl.textContent = `Updated ${new Date().toLocaleTimeString()} · ${cachedSessions.length} sessions loaded`;
            }
        } catch (error) {
            console.warn("Could not load site analytics.", error);
            if (statusEl) {
                const isPerm = error?.code === "permission-denied" || /permission/i.test(String(error?.message || ""));
                statusEl.textContent = isPerm
                    ? "Deploy the updated firestore.rules in Firebase Console to enable visitor analytics."
                    : `Could not load analytics: ${error?.message || "Unknown error"}`;
            }
        }
    }

    function ensureWired() {
        if (wired) return;
        wired = true;
        document.getElementById("analyticsRangeSelect")?.addEventListener("change", () => render());
        document.getElementById("refreshAnalyticsBtn")?.addEventListener("click", () => load());
    }

    return {
        open() {
            ensureWired();
            return load();
        },
    };
}
