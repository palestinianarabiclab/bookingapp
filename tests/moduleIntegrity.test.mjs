import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

import { fileURLToPath } from "node:url";

const rootDir = fileURLToPath(new URL("..", import.meta.url));
const appSrc = fs.readFileSync(path.join(rootDir, "js", "booking-app.js"), "utf8");

function getCtxKeys(fnName) {
    const re = new RegExp(`function ${fnName}\\(\\)\\s*\\{\\s*return\\s*\\{([\\s\\S]*?)\\};`);
    const m = appSrc.match(re);
    assert.ok(m, `${fnName} must exist in js/booking-app.js`);
    return new Set(
        m[1]
            .split(",")
            .map((entry) => entry.trim().split(":")[0].trim())
            .filter(Boolean)
    );
}

test("no extracted module reassigns a destructured const ctx variable", () => {
    const modulesDir = path.join(rootDir, "js", "modules");
    const issues = [];
    function walk(dir) {
        for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
            const full = path.join(dir, entry.name);
            if (entry.isDirectory()) walk(full);
            else if (entry.name.endsWith(".js")) {
                const src = fs.readFileSync(full, "utf8");
                const m = src.match(/const\s*\{([\s\S]*?)\}\s*=\s*ctx;/);
                if (!m) continue;
                const ctxNames = m[1].split(",").map((s) => s.trim()).filter(Boolean);
                const body = src.slice(m.index + m[0].length);
                for (const name of ctxNames) {
                    const re = new RegExp(`(?<![.\\w$])${name}\\s*(?:=(?!=)|\\+=|-=|\\+\\+|--)`);
                    if (re.test(body)) issues.push(`${path.relative(rootDir, full)}: reassigns ctx.${name}`);
                }
            }
        }
    }
    walk(modulesDir);
    assert.deepEqual(issues, []);
});

test("no mutable top-level let variable is passed by value in module contexts", () => {
    const topLets = new Set();
    for (const line of appSrc.split(/\r?\n/)) {
        const m = line.match(/^let\s+([A-Za-z_$][A-Za-z0-9_$]*)\b/);
        if (m) topLets.add(m[1]);
    }
    for (const fnName of ["getSharedModuleContext", "getTeacherActionsContext"]) {
        const re = new RegExp(`function ${fnName}\\(\\)\\s*\\{\\s*return\\s*\\{([\\s\\S]*?)\\};`);
        const m = appSrc.match(re);
        const byValue = m[1]
            .split(",")
            .map((s) => s.trim())
            .filter((s) => s && !s.includes(":") && topLets.has(s));
        assert.deepEqual(byValue, [], `${fnName} must not pass mutable let vars by value`);
    }
});

test("all extracted module ctx keys are provided by booking-app.js", () => {
    const sharedCtx = getCtxKeys("getSharedModuleContext");
    const teacherCtx = getCtxKeys("getTeacherActionsContext");
    const checks = [
        ["js/modules/teacher/teacherDashboardActions.js", teacherCtx],
        ["js/modules/teacher/teacherCalendar.js", sharedCtx],
        ["js/modules/student/studentActions.js", sharedCtx],
        ["js/modules/student/studentBookingsUi.js", sharedCtx],
    ];
    for (const [rel, ctxSet] of checks) {
        const src = fs.readFileSync(path.join(rootDir, rel), "utf8");
        const m = src.match(/const\s*\{([\s\S]*?)\}\s*=\s*ctx;/);
        const needed = m ? m[1].split(",").map((s) => s.trim()).filter(Boolean) : [];
        const missing = needed.filter((k) => !ctxSet.has(k));
        assert.deepEqual(missing, [], `${rel} references missing ctx keys`);
    }
});
