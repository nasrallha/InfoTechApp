import { test } from "node:test";
import assert from "node:assert/strict";
import {
  normalizeShiftSettings,
  periodInstanceAt,
  validateShiftPeriods,
} from "../lib/shift-settings.js";

const P = (arName, start, end) => ({ arName, enName: arName, start, end });

test("restaurant 12:00-03:00 crosses midnight, business day = start day", () => {
  const periods = [P("day", "12:00", "03:00")];
  const evening = periodInstanceAt(periods, new Date("2026-12-27T20:00:00+03:00"));
  assert.equal(evening.businessDay, "2026-12-27");
  assert.equal(evening.endAt.toISOString(), new Date("2026-12-28T03:00:00+03:00").toISOString());
  const afterMidnight = periodInstanceAt(periods, new Date("2026-12-28T01:30:00+03:00"));
  assert.equal(afterMidnight.businessDay, "2026-12-27");
  assert.equal(periodInstanceAt(periods, new Date("2026-12-28T04:00:00+03:00")), null);
});

test("two shifts 06-18 / 18-00 and three shifts 08/16/00 tile the day", () => {
  const two = [P("a", "06:00", "18:00"), P("b", "18:00", "00:00")];
  assert.equal(validateShiftPeriods(two).gapMinutes, 360);
  assert.equal(periodInstanceAt(two, new Date("2026-12-27T18:00:00+03:00")).period.arName, "b");
  assert.equal(periodInstanceAt(two, new Date("2026-12-27T05:59:00+03:00")), null);
  const three = [P("a", "08:00", "16:00"), P("b", "16:00", "00:00"), P("c", "00:00", "08:00")];
  assert.deepEqual(validateShiftPeriods(three), { ok: true, gapMinutes: 0 });
  const night = periodInstanceAt(three, new Date("2026-12-28T02:00:00+03:00"));
  assert.equal(night.period.arName, "c");
  assert.equal(night.businessDay, "2026-12-28");
  assert.equal(night.endAt.toISOString(), new Date("2026-12-28T08:00:00+03:00").toISOString());
});

test("overlaps rejected incl. crossing midnight; gaps allowed", () => {
  assert.equal(validateShiftPeriods([P("a", "08:00", "17:00"), P("b", "16:00", "00:00")]).ok, false);
  assert.equal(validateShiftPeriods([P("a", "22:00", "06:00"), P("b", "05:00", "09:00")]).ok, false);
  assert.equal(validateShiftPeriods([P("a", "08:00", "16:00")]).ok, true);
});

test("auto transition defaults off for existing settings", () => {
  assert.equal(normalizeShiftSettings({ periods: [P("a", "08:00", "16:00")] }).autoTransition, false);
  assert.equal(normalizeShiftSettings(null).autoTransition, false);
});
