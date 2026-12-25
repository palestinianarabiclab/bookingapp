// Lightweight, quota-safe visitor analytics tracker.
// Writes at most 2 times per visitor session (initial settled visit + on exit/hide)
// and skips teacher sessions completely.

const TIMEZONE_COUNTRY_FALLBACK = {
    "America/New_York": ["United States", "US"],
    "America/Chicago": ["United States", "US"],
    "America/Denver": ["United States", "US"],
    "America/Los_Angeles": ["United States", "US"],
    "America/Phoenix": ["United States", "US"],
    "America/Toronto": ["Canada", "CA"],
    "America/Vancouver": ["Canada", "CA"],
    "Europe/London": ["United Kingdom", "GB"],
    "Europe/Paris": ["France", "FR"],
    "Europe/Berlin": ["Germany", "DE"],
    "Europe/Madrid": ["Spain", "ES"],
    "Europe/Rome": ["Italy", "IT"],
    "Europe/Amsterdam": ["Netherlands", "NL"],
    "Europe/Brussels": ["Belgium", "BE"],
    "Europe/Zurich": ["Switzerland", "CH"],
    "Europe/Vienna": ["Austria", "AT"],
    "Europe/Stockholm": ["Sweden", "SE"],
    "Europe/Oslo": ["Norway", "NO"],
    "Europe/Istanbul": ["Turkey", "TR"],
    "Asia/Gaza": ["Palestine", "PS"],
    "Asia/Hebron": ["Palestine", "PS"],
    "Asia/Jerusalem": ["Palestine", "PS"],
    "Asia/Amman": ["Jordan", "JO"],
    "Asia/Riyadh": ["Saudi Arabia", "SA"],
    "Asia/Dubai": ["United Arab Emirates", "AE"],
    "Asia/Qatar": ["Qatar", "QA"],
    "Asia/Kuwait": ["Kuwait", "KW"],
    "Africa/Cairo": ["Egypt", "EG"],
    "Australia/Sydney": ["Australia", "AU"],
    "Australia/Melbourne": ["Australia", "AU"],
};

function getOrCreateStorageId(storage, key, prefix) {
    try {
        let existing = storage.getItem(key);
        if (existing && existing.length <= 64) return existing;
        existing = `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
        storage.setItem(key, existing);
        return existing;
    } catch {
        return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
    }
}

function detectDeviceType() {
    const w = window.innerWidth || 0;
    const ua = navigator.userAgent || "";
    if (/iPad|Tablet/i.test(ua) || (w >= 640 && w <= 1024 && /Mobile|Android/i.test(ua))) return "Tablet";
    if (/Mobi|Android|iPhone|iPod/i.test(ua) || w < 640) return "Mobile";
    return "Desktop";
}

const LANDING_PAGE_LABELS = {
    "palestinian-arabic-phrases": "Landing: 20 Phrases",
    "palestinian-vs-levantine-arabic": "Landing: Dialect Guide",
    "learn-palestinian-arabic-beginners": "Landing: Beginner Roadmap",
};

function detectReferrerLabel() {
    try {
        const params = new URLSearchParams(window.location.search);
        const campaign = (params.get("utm_campaign") || params.get("from") || "").trim().toLowerCase();
        if (campaign && LANDING_PAGE_LABELS[campaign]) return LANDING_PAGE_LABELS[campaign];
        const utmSource = (params.get("utm_source") || "").trim();
        if (utmSource) return `Campaign: ${utmSource}`.slice(0, 60);

        const ref = document.referrer || "";
        if (!ref) return "Direct";
        const refUrl = new URL(ref);
        const refHost = refUrl.hostname.replace(/^www\./i, "");
        const currentHost = window.location.hostname.replace(/^www\./i, "");
        if (!refHost || refHost === currentHost) {
            const slug = refUrl.pathname.replace(/^\/+|\.html$/gi, "").toLowerCase();
            if (slug && LANDING_PAGE_LABELS[slug]) return LANDING_PAGE_LABELS[slug];
            return "Direct";
        }
        return refHost.slice(0, 60);
    } catch {
        return "Direct";
    }
}

function inferCountryFromTimezone() {
    try {
        const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || "";
        if (TIMEZONE_COUNTRY_FALLBACK[tz]) {
            return { country: TIMEZONE_COUNTRY_FALLBACK[tz][0], countryCode: TIMEZONE_COUNTRY_FALLBACK[tz][1], timezone: tz };
        }
        const region = tz.split("/")[0] || "Unknown";
        return { country: region === "Unknown" ? "Unknown" : `${region} (${tz.split("/")[1] || "Other"})`.replace(/_/g, " "), countryCode: "", timezone: tz };
    } catch {
        return { country: "Unknown", countryCode: "", timezone: "" };
    }
}

async function resolveVisitorCountry() {
    try {
        const cached = sessionStorage.getItem("site_analytics_geo_v1");
        if (cached) {
            const parsed = JSON.parse(cached);
            if (parsed && parsed.country) return parsed;
        }
    } catch {}

    const fallback = inferCountryFromTimezone();
    try {
        const controller = new AbortController();
        const timer = window.setTimeout(() => controller.abort(), 3000);
        const res = await fetch("https://ipapi.co/json/", { signal: controller.signal });
        window.clearTimeout(timer);
        if (res.ok) {
            const data = await res.json();
            if (data && data.country_name) {
                const geo = {
                    country: String(data.country_name).slice(0, 60),
                    countryCode: String(data.country_code || "").toUpperCase().slice(0, 4),
                    timezone: fallback.timezone,
                };
                try { sessionStorage.setItem("site_analytics_geo_v1", JSON.stringify(geo)); } catch {}
                return geo;
            }
        }
    } catch {}
    return fallback;
}

function describeClickedElement(target) {
    if (!target || typeof target.closest !== "function") return "";
    const el = target.closest("button, a, summary, [data-student-action], [data-package-id], .slot-btn, .mobile-day-tab");
    if (!el) return "";
    if (el.closest("#teacher-screen")) return ""; // Never track teacher dashboard clicks

    const idMap = {
        bookFreeTrialBtn: "Book Free Trial",
        openStudentGateBtn: "Sign In / Sign Up",
        openTeacherGateBtn: "Teacher Login",
        welcomeWhatsappBtn: "WhatsApp (Hero)",
        contactWhatsAppBtn: "WhatsApp (Contact)",
        contactEmailBtn: "Email Contact",
        studentPaymentOpenBtn: "Packages & Pricing",
        viewFullScheduleBtn: "View Full Schedule",
        studentReviewsToggleBtn: "Show All Reviews",
        bookingSubmit: "Confirm Booking",
        studentAuthSubmit: "Submit Sign In / Sign Up",
        studentLoginModeBtn: "Switch to Sign In",
        studentSignupModeBtn: "Switch to Sign Up",
        courseMaterialsBtn: "Course Materials",
    };
    if (el.id && idMap[el.id]) return idMap[el.id];
    if (el.classList.contains("slot-btn")) return "Select Time Slot";
    if (el.classList.contains("mobile-day-tab")) return "Select Day Tab";
    if (el.tagName === "SUMMARY") {
        const txt = (el.textContent || "").trim().slice(0, 42);
        return txt ? `FAQ: ${txt}` : "FAQ Item";
    }
    if (el.dataset?.packageId) return "Select Lesson Package";

    const label = (el.getAttribute("aria-label") || el.textContent || "").replace(/\s+/g, " ").trim();
    if (!label || label.length < 2) return "";
    return label.slice(0, 48);
}

export function initVisitorAnalytics({ isTeacherSession = () => false } = {}) {
    if (typeof window === "undefined" || typeof document === "undefined") return;
    if (window.__visitorAnalyticsInitialized) return;
    window.__visitorAnalyticsInitialized = true;

    // Skip tracking if opened directly in teacher mode
    if (new URLSearchParams(window.location.search).get("teacher") === "1") return;

    const sessionId = getOrCreateStorageId(sessionStorage, "site_analytics_sid_v1", "s");
    const visitorId = getOrCreateStorageId(localStorage, "site_analytics_vid_v1", "v");
    const startedAt = Date.now();
    const device = detectDeviceType();
    const referrer = detectReferrerLabel();

    let geo = inferCountryFromTimezone();
    let activeMs = 0;
    let activeSince = document.hidden ? 0 : Date.now();
    let dirty = true;
    let hasFlushedInitial = false;
    let flushCount = 0;
    const MAX_FLUSHES_PER_SESSION = 4;

    const clicks = {};
    const errors = [];

    resolveVisitorCountry().then((resolved) => {
        if (resolved && resolved.country) {
            geo = resolved;
            dirty = true;
        }
    }).catch(() => {});

    function getActiveDurationSec() {
        const current = activeSince ? (Date.now() - activeSince) : 0;
        return Math.min(86400, Math.max(0, Math.round((activeMs + current) / 1000)));
    }

    function recordClick(label) {
        if (!label || isTeacherSession()) return;
        const clean = String(label).replace(/[.~*/[\]]/g, " ").trim().slice(0, 48);
        if (!clean) return;
        if (!Object.prototype.hasOwnProperty.call(clicks, clean) && Object.keys(clicks).length >= 25) return;
        clicks[clean] = (clicks[clean] || 0) + 1;
        dirty = true;
    }

    function recordError(source, message) {
        if (isTeacherSession()) return;
        const cleanMsg = String(message || "Unknown error").replace(/\s+/g, " ").trim().slice(0, 220);
        if (!cleanMsg) return;
        // Deduplicate identical error messages in the same session
        if (errors.some((e) => e.message === cleanMsg)) return;
        if (errors.length >= 10) return;
        errors.push({
            at: Date.now(),
            source: String(source || "runtime").slice(0, 32),
            message: cleanMsg,
        });
        dirty = true;
    }

    window.trackSiteError = recordError;

    document.addEventListener("click", (event) => {
        if (isTeacherSession()) return;
        const label = describeClickedElement(event.target);
        if (label) recordClick(label);
    }, { passive: true, capture: true });

    window.addEventListener("error", (event) => {
        const msg = event?.message || event?.error?.message || "Script error";
        recordError("js-error", msg);
    });

    window.addEventListener("unhandledrejection", (event) => {
        const reason = event?.reason;
        const msg = reason?.message || String(reason || "Unhandled rejection");
        // Ignore harmless abort/network cancellation noise
        if (/AbortError|aborted/i.test(msg)) return;
        recordError("promise", msg);
    });

    function flushToFirestore() {
        if (!window.db || isTeacherSession()) return;
        if (!dirty && hasFlushedInitial) return;
        if (flushCount >= MAX_FLUSHES_PER_SESSION) return;

        dirty = false;
        hasFlushedInitial = true;
        flushCount += 1;

        const payload = {
            sessionId,
            visitorId,
            startedAt,
            lastActiveAt: Date.now(),
            durationSec: getActiveDurationSec(),
            country: String(geo.country || "Unknown").slice(0, 60),
            countryCode: String(geo.countryCode || "").slice(0, 4),
            timezone: String(geo.timezone || "").slice(0, 60),
            device,
            referrer,
            clicks: { ...clicks },
            errors: errors.slice(0, 10),
            errorCount: errors.length,
        };

        try {
            window.db.collection("siteAnalytics").doc(sessionId).set(payload, { merge: true }).catch(() => {});
        } catch {}
    }

    // Flush once after 6 seconds so normal visits are captured even if tab closes abruptly
    window.setTimeout(() => {
        if (!isTeacherSession()) flushToFirestore();
    }, 6000);

    document.addEventListener("visibilitychange", () => {
        if (document.hidden) {
            if (activeSince) {
                activeMs += Date.now() - activeSince;
                activeSince = 0;
            }
            dirty = true;
            flushToFirestore();
        } else {
            activeSince = Date.now();
        }
    });

    window.addEventListener("pagehide", () => {
        if (activeSince) {
            activeMs += Date.now() - activeSince;
            activeSince = 0;
        }
        dirty = true;
        flushToFirestore();
    });
}
