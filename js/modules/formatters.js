export function escapeHtml(value) {
    return String(value ?? "").replace(/[&<>"']/g, (char) => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;",
    }[char]));
}

export function toMoneyValue(value) {
    const number = Number(value || 0);
    return Number.isFinite(number) ? number : 0;
}

export function formatMoney(value) {
    const val = toMoneyValue(value);
    const absStr = Math.abs(val).toLocaleString([], {
        minimumFractionDigits: 0,
        maximumFractionDigits: 2,
    });
    return val < 0 ? `-$${absStr}` : `$${absStr}`;
}

export function normalizePayPalLink(value) {
    const raw = String(value || "").trim();
    if (!raw) return "";
    try {
        const url = new URL(raw);
        const host = url.hostname.toLowerCase();
        const isPayPalHost = host === "paypal.com"
            || host.endsWith(".paypal.com")
            || host === "paypal.me"
            || host.endsWith(".paypal.me");
        return url.protocol === "https:" && isPayPalHost ? url.href : "";
    } catch {
        return "";
    }
}

export function normalizeMeetingUrl(value) {
    const raw = String(value || "").trim();
    if (!raw) return "";
    try {
        const url = new URL(raw);
        return url.protocol === "https:" ? url.href : "";
    } catch {
        return "";
    }
}

export function resizeImageToDataUrl(file, maxDimension = 300) {
    return new Promise((resolve, reject) => {
        if (!file || !file.type.startsWith("image/")) {
            return reject(new Error("Selected file is not an image."));
        }
        const reader = new FileReader();
        reader.onload = (e) => {
            const img = new Image();
            img.onload = () => {
                const canvas = document.createElement("canvas");
                let width = img.width;
                let height = img.height;

                if (width > height) {
                    if (width > maxDimension) {
                        height = Math.round((height * maxDimension) / width);
                        width = maxDimension;
                    }
                } else if (height > maxDimension) {
                    width = Math.round((width * maxDimension) / height);
                    height = maxDimension;
                }

                canvas.width = width;
                canvas.height = height;
                const ctx = canvas.getContext("2d");
                ctx.drawImage(img, 0, 0, width, height);

                resolve(canvas.toDataURL("image/jpeg", 0.88));
            };
            img.onerror = () => reject(new Error("Failed to process image file."));
            img.src = e.target.result;
        };
        reader.onerror = () => reject(new Error("Failed to read file."));
        reader.readAsDataURL(file);
    });
}

export function buildProfileVideoHtml(rawUrl) {
    const url = (rawUrl || "").trim();
    if (!url) return "";

    let parsed;
    try {
        parsed = new URL(url);
    } catch {
        return "";
    }

    const host = parsed.hostname.replace(/^www\./, "");
    let embedUrl = "";

    if (host === "youtube.com" || host === "m.youtube.com" || host === "youtu.be" || host === "youtube-nocookie.com") {
        let videoId = "";
        if (host === "youtu.be") {
            videoId = parsed.pathname.split("/").filter(Boolean)[0] || "";
        } else if (parsed.pathname.startsWith("/watch")) {
            videoId = parsed.searchParams.get("v") || "";
        } else if (parsed.pathname.startsWith("/shorts/") || parsed.pathname.startsWith("/embed/")) {
            videoId = parsed.pathname.split("/").filter(Boolean)[1] || "";
        }
        if (!videoId) return "";
        embedUrl = `https://www.youtube-nocookie.com/embed/${encodeURIComponent(videoId)}`;
    } else if (host === "vimeo.com" || host === "player.vimeo.com") {
        const parts = parsed.pathname.split("/").filter(Boolean);
        const videoId = host === "player.vimeo.com" ? parts[1] : parts[0];
        if (!videoId || !/^\d+$/.test(videoId)) return "";
        embedUrl = `https://player.vimeo.com/video/${encodeURIComponent(videoId)}`;
    } else if (url.match(/\.(mp4|webm|ogg)(\?.*)?$/i)) {
        return `<video src="${escapeHtml(url)}" preload="metadata" style="width:100%;height:100%;border:none;border-radius:var(--radius-md);object-fit:cover;" controls playsinline></video>`;
    }

    if (!embedUrl) return "";
    return `<iframe src="${escapeHtml(embedUrl)}" title="Teacher Introduction Video" loading="lazy" style="width:100%;height:100%;border:none;border-radius:var(--radius-md);" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture" allowfullscreen></iframe>`;
}

export function getReviewTimestamp(r) {
    if (r?.createdAt) return r.createdAt;
    if (r?.date) {
        const parsed = Date.parse(r.date);
        if (!isNaN(parsed)) return parsed;
    }
    return 0;
}

export function getStudentRegisteredAtMs(student = {}) {
    const raw = student?.registeredAt ?? student?.createdAt;
    if (!raw) return 0;
    if (typeof raw?.toMillis === "function") return raw.toMillis();
    if (typeof raw?.toDate === "function") return raw.toDate().getTime();
    if (typeof raw === "object" && Number.isFinite(Number(raw.seconds))) {
        return Number(raw.seconds) * 1000;
    }
    if (typeof raw === "number" && Number.isFinite(raw)) {
        return raw < 1e11 ? raw * 1000 : raw;
    }
    const parsed = Date.parse(String(raw));
    return Number.isFinite(parsed) ? parsed : 0;
}

export function formatStudentRegistrationDate(student = {}, { includeTime = false } = {}) {
    const ms = getStudentRegisteredAtMs(student);
    if (!ms) return "Date not recorded";
    const date = new Date(ms);
    if (Number.isNaN(date.getTime())) return "Date not recorded";
    return date.toLocaleString("en-US", includeTime
        ? { year: "numeric", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }
        : { year: "numeric", month: "short", day: "numeric" });
}
