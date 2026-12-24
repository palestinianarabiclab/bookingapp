const FALLBACK_TIMEZONES = [
    "Africa/Algiers", "Africa/Cairo", "Africa/Casablanca", "Africa/Harare", "Africa/Johannesburg", "Africa/Nairobi",
    "America/Anchorage", "America/Argentina/Buenos_Aires", "America/Bogota", "America/Caracas", "America/Chicago",
    "America/Denver", "America/Halifax", "America/Los_Angeles", "America/Mexico_City", "America/New_York",
    "America/Phoenix", "America/Santiago", "America/Sao_Paulo", "America/St_Johns", "America/Toronto", "America/Vancouver",
    "Asia/Almaty", "Asia/Amman", "Asia/Baghdad", "Asia/Baku", "Asia/Bangkok", "Asia/Beirut",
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
    "Pacific/Auckland", "Pacific/Chatham", "Pacific/Fiji", "Pacific/Honolulu", "Pacific/Kiritimati", "Pacific/Pago_Pago",
];

export function isValidTimezone(timeZone) {
    if (typeof timeZone !== "string" || !timeZone.trim()) return false;
    try {
        Intl.DateTimeFormat("en-US", { timeZone: timeZone.trim() }).format(new Date());
        return true;
    } catch {
        return false;
    }
}

export function getLocalTimezone() {
    try {
        const detected = Intl.DateTimeFormat().resolvedOptions().timeZone;
        if (isValidTimezone(detected)) return detected;
    } catch {}
    return "UTC";
}

export function formatTimezoneGmt(timeZone) {
    try {
        const parts = Intl.DateTimeFormat("en-US", {
            timeZone,
            timeZoneName: "longOffset",
        }).formatToParts(new Date());
        const offset = parts.find((p) => p.type === "timeZoneName")?.value || "GMT";
        if (offset === "GMT") return "GMT +0:00";
        return offset.replace("GMT", "GMT ").replace(/\+0/g, "+").replace(/-0/g, "-");
    } catch {
        return "GMT";
    }
}

export function getSupportedTimezones(extraTimezones = []) {
    let allTimezones = [];
    try {
        if (typeof Intl !== "undefined" && typeof Intl.supportedValuesOf === "function") {
            allTimezones = Intl.supportedValuesOf("timeZone");
        }
    } catch (e) {
        console.warn("Intl.supportedValuesOf is not supported, using fallback.", e);
    }
    if (!allTimezones || allTimezones.length === 0) {
        allTimezones = FALLBACK_TIMEZONES;
    }
    const uniqueTzSet = new Set(allTimezones);
    extraTimezones.forEach((tz) => {
        if (isValidTimezone(tz)) uniqueTzSet.add(tz.trim());
    });
    return Array.from(uniqueTzSet).sort((a, b) => a.localeCompare(b));
}

export function populateTimezoneSelect(selectEl, selectedTz) {
    if (!selectEl) return;
    const sortedTimezones = getSupportedTimezones([selectedTz, getLocalTimezone()]);
    selectEl.innerHTML = "";
    sortedTimezones.forEach((tz) => {
        const option = document.createElement("option");
        option.value = tz;
        option.textContent = `${tz.replace(/_/g, " ")} (${formatTimezoneGmt(tz)})`;
        if (tz === selectedTz) option.selected = true;
        selectEl.appendChild(option);
    });
}

export function formatCurrentClockInTimezone(timeZone) {
    try {
        return new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit", timeZone });
    } catch {
        return "";
    }
}
