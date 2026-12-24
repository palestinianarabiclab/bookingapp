import test from "node:test";
import assert from "node:assert/strict";

import {
    createInitialBookingSettings,
    getDefaultBookingSettings,
    ensureBookingSettingsShape,
} from "../js/logic/bookingSettingsStore.js";
import {
    getZonedParts,
    zonedDateTimeToUtcMs,
} from "../js/logic/bookingAvailability.js";

test("booking settings have no hardcoded country timezone default and start in auto mode", () => {
    const initial = createInitialBookingSettings();
    assert.equal(initial.timezone, "");
    assert.equal(initial.timezoneMode, "auto");

    const defaults = getDefaultBookingSettings();
    assert.equal(defaults.timezone, "");
    assert.equal(defaults.timezoneMode, "auto");
});

test("ensureBookingSettingsShape normalizes timezoneMode", () => {
    assert.equal(ensureBookingSettingsShape({ timezoneMode: "manual" }).timezoneMode, "manual");
    assert.equal(ensureBookingSettingsShape({ timezoneMode: "auto" }).timezoneMode, "auto");
    assert.equal(ensureBookingSettingsShape({ timezone: "Europe/Istanbul" }).timezoneMode, "auto");
    assert.equal(ensureBookingSettingsShape({ timezoneMode: "unexpected" }).timezoneMode, "auto");
});

test("moving teacher from Cairo to Istanbul keeps 09:00 local and shifts UTC 1 hour earlier in winter", () => {
    const cairoMorningUtc = zonedDateTimeToUtcMs("Africa/Cairo", 2026, 12, 21, 9, 0);
    const istanbulMorningUtc = zonedDateTimeToUtcMs("Europe/Istanbul", 2026, 12, 21, 9, 0);

    assert.equal(cairoMorningUtc - istanbulMorningUtc, 60 * 60 * 1000);

    const inIstanbul = getZonedParts(new Date(istanbulMorningUtc), "Europe/Istanbul");
    assert.equal(inIstanbul.hour, 9);
    assert.equal(inIstanbul.minute, 0);

    const inCairoForStudent = getZonedParts(new Date(istanbulMorningUtc), "Africa/Cairo");
    assert.equal(inCairoForStudent.hour, 8);
    assert.equal(inCairoForStudent.minute, 0);
});
