function ensureToastStack() {
    let stack = document.getElementById("appToastStack");
    if (!stack) {
        stack = document.createElement("div");
        stack.id = "appToastStack";
        stack.className = "app-toast-stack";
        stack.setAttribute("role", "region");
        stack.setAttribute("aria-live", "polite");
        stack.setAttribute("aria-label", "Notifications");
        document.body.appendChild(stack);
    }
    return stack;
}

export function showAppToast(message, type = "info", durationMs = 4500) {
    const text = String(message || "").trim();
    if (!text) return;
    const stack = ensureToastStack();
    const toast = document.createElement("div");
    toast.className = `app-toast app-toast--${type}`;
    const body = document.createElement("span");
    body.className = "app-toast__text";
    body.textContent = text;
    const closeBtn = document.createElement("button");
    closeBtn.type = "button";
    closeBtn.className = "app-toast__close";
    closeBtn.setAttribute("aria-label", "Dismiss");
    closeBtn.textContent = "×";
    const dismiss = () => {
        toast.classList.add("is-leaving");
        window.setTimeout(() => toast.remove(), 200);
    };
    closeBtn.addEventListener("click", dismiss);
    toast.append(body, closeBtn);
    stack.appendChild(toast);
    if (durationMs > 0) {
        window.setTimeout(dismiss, durationMs);
    }
}

export function showAppConfirm(message, {
    title = "Please confirm",
    confirmText = "Confirm",
    cancelText = "Cancel",
    danger = false,
} = {}) {
    return new Promise((resolve) => {
        const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
        const backdrop = document.createElement("div");
        backdrop.className = "app-dialog-backdrop";
        backdrop.setAttribute("role", "dialog");
        backdrop.setAttribute("aria-modal", "true");

        const card = document.createElement("div");
        card.className = "app-dialog-card";

        const heading = document.createElement("h3");
        heading.className = "app-dialog-title";
        heading.textContent = title;

        const desc = document.createElement("p");
        desc.className = "app-dialog-message";
        desc.textContent = String(message || "");

        const actions = document.createElement("div");
        actions.className = "app-dialog-actions";

        const cancelBtn = document.createElement("button");
        cancelBtn.type = "button";
        cancelBtn.className = "btn btn--outline";
        cancelBtn.textContent = cancelText;

        const confirmBtn = document.createElement("button");
        confirmBtn.type = "button";
        confirmBtn.className = danger ? "btn btn--danger" : "btn btn--primary";
        confirmBtn.textContent = confirmText;

        let settled = false;
        const finish = (answer) => {
            if (settled) return;
            settled = true;
            document.removeEventListener("keydown", onKeyDown);
            backdrop.remove();
            if (previousFocus && document.body.contains(previousFocus)) {
                previousFocus.focus();
            }
            resolve(answer);
        };

        const onKeyDown = (event) => {
            if (event.key === "Escape") {
                event.preventDefault();
                finish(false);
            }
        };

        cancelBtn.addEventListener("click", () => finish(false));
        confirmBtn.addEventListener("click", () => finish(true));
        backdrop.addEventListener("click", (event) => {
            if (event.target === backdrop) finish(false);
        });
        document.addEventListener("keydown", onKeyDown);

        actions.append(cancelBtn, confirmBtn);
        card.append(heading, desc, actions);
        backdrop.appendChild(card);
        document.body.appendChild(backdrop);
        confirmBtn.focus();
    });
}

export function showAppPrompt(message, defaultValue = "", {
    title = "Enter value",
    confirmText = "Continue",
    cancelText = "Cancel",
    inputType = "text",
    min = null,
    max = null,
} = {}) {
    return new Promise((resolve) => {
        const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
        const backdrop = document.createElement("div");
        backdrop.className = "app-dialog-backdrop";
        backdrop.setAttribute("role", "dialog");
        backdrop.setAttribute("aria-modal", "true");

        const form = document.createElement("form");
        form.className = "app-dialog-card";

        const heading = document.createElement("h3");
        heading.className = "app-dialog-title";
        heading.textContent = title;

        const desc = document.createElement("p");
        desc.className = "app-dialog-message";
        desc.textContent = String(message || "");

        const input = document.createElement("input");
        input.className = "app-dialog-input";
        input.type = inputType;
        input.value = String(defaultValue ?? "");
        if (min !== null) input.min = String(min);
        if (max !== null) input.max = String(max);

        const actions = document.createElement("div");
        actions.className = "app-dialog-actions";

        const cancelBtn = document.createElement("button");
        cancelBtn.type = "button";
        cancelBtn.className = "btn btn--outline";
        cancelBtn.textContent = cancelText;

        const confirmBtn = document.createElement("button");
        confirmBtn.type = "submit";
        confirmBtn.className = "btn btn--primary";
        confirmBtn.textContent = confirmText;

        let settled = false;
        const finish = (value) => {
            if (settled) return;
            settled = true;
            document.removeEventListener("keydown", onKeyDown);
            backdrop.remove();
            if (previousFocus && document.body.contains(previousFocus)) {
                previousFocus.focus();
            }
            resolve(value);
        };

        const onKeyDown = (event) => {
            if (event.key === "Escape") {
                event.preventDefault();
                finish(null);
            }
        };

        cancelBtn.addEventListener("click", () => finish(null));
        form.addEventListener("submit", (event) => {
            event.preventDefault();
            finish(input.value);
        });
        backdrop.addEventListener("click", (event) => {
            if (event.target === backdrop) finish(null);
        });
        document.addEventListener("keydown", onKeyDown);

        actions.append(cancelBtn, confirmBtn);
        form.append(heading, desc, input, actions);
        backdrop.appendChild(form);
        document.body.appendChild(backdrop);
        input.focus();
        input.select();
    });
}
