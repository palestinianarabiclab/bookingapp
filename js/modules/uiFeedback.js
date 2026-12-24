export function setStatus(element, message, tone = "") {
    if (!element) return;
    element.classList.remove("is-appearing", "is-error", "is-success");
    element.textContent = message || "";
    if (message) {
        void element.offsetWidth;
        element.classList.add("is-appearing");
    }
    if (tone === "error") element.classList.add("is-error");
    if (tone === "success") element.classList.add("is-success");
}

let appLoadingCount = 0;

export function setAppLoading(loading, message = "Loading...") {
    const overlay = document.getElementById("appLoadingOverlay");
    const textEl = document.getElementById("appLoadingText");
    if (!overlay) return;
    appLoadingCount = Math.max(0, appLoadingCount + (loading ? 1 : -1));
    if (loading && textEl) {
        textEl.textContent = message || "Loading...";
    }
    const isActive = appLoadingCount > 0;
    overlay.classList.toggle("is-active", isActive);
    overlay.setAttribute("aria-hidden", isActive ? "false" : "true");
}

export function waitForLoadingPaint() {
    return new Promise((resolve) => {
        window.requestAnimationFrame(() => window.requestAnimationFrame(resolve));
    });
}

export async function withAppLoading(message, task) {
    try {
        setAppLoading(true, message);
        await waitForLoadingPaint();
        return await task();
    } finally {
        setAppLoading(false);
    }
}

export function setButtonLoading(button, loading, loadingText = "") {
    if (!button) return;
    const label = button.querySelector(".btn__label");
    if (loading) {
        if (!button.dataset.loadingWasDisabled) {
            button.dataset.loadingWasDisabled = button.disabled ? "true" : "false";
        }
        button.dataset.idleLabel = label?.textContent || button.textContent || "";
        if (label && loadingText) label.textContent = loadingText;
        if (!label && loadingText) {
            button.textContent = loadingText;
        }
        if (!button.querySelector(".btn__spinner")) {
            const spinner = document.createElement("span");
            spinner.className = "btn__spinner";
            spinner.setAttribute("aria-hidden", "true");
            button.appendChild(spinner);
        }
        button.disabled = true;
        button.classList.add("is-loading");
        return;
    }
    if (label) label.textContent = button.dataset.idleLabel || label.textContent;
    if (!label && button.dataset.idleLabel) button.textContent = button.dataset.idleLabel;
    button.disabled = button.dataset.loadingWasDisabled === "true";
    delete button.dataset.loadingWasDisabled;
    button.classList.remove("is-loading");
}

export async function withButtonLoading(button, loadingText, task) {
    return withAppLoading(loadingText || "Loading...", async () => {
        try {
            setButtonLoading(button, true, loadingText);
            return await task();
        } finally {
            setButtonLoading(button, false);
        }
    });
}

export function normalizeAppsScriptStudentError(result, fallbackMessage) {
    const message = String(result?.message || "");
    if (message.toLowerCase().includes("unknown action")) {
        return "Apps Script needs a new deployment before students can cancel or reschedule.";
    }
    return message || fallbackMessage;
}

export function isAlreadyDeletedCalendarEvent(result) {
    const message = [
        result?.message,
        result?.error,
        result?.ignoredError,
    ].filter(Boolean).join(" ").toLowerCase();
    return Boolean(result?.alreadyDeleted)
        || message.includes("already removed")
        || message.includes("already been deleted")
        || message.includes("does not exist");
}
