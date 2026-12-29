import test from "node:test";
import assert from "node:assert/strict";
import { normalizeRange } from "../lib/list-range.js";

test("period alone: normal and reversed ranges", () => {
  assert.deepEqual(normalizeRange("2026-12-01", "2026-12-31"), { from: "2026-12-01", to: "2026-12-31" });
  assert.deepEqual(normalizeRange("2026-12-31", "2026-12-01"), { from: "2026-12-01", to: "2026-12-31" });
  assert.deepEqual(normalizeRange("2026-12-01", null), { from: "2026-12-01", to: null });
  assert.deepEqual(normalizeRange(null, null), { from: null, to: null });
});
