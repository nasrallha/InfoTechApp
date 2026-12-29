import { test } from "node:test";
import assert from "node:assert/strict";
import { formatDay } from "../lib/dates.js";

test("formatDay accepts day string, Date and ISO string", () => {
  assert.equal(formatDay("2026-12-29"), "29/12/2026");
  // Sale.date (DateTime) as delivered by Prisma / RSC
  assert.equal(formatDay(new Date("2026-12-29T10:00:00+03:00")), "29/12/2026");
  assert.equal(formatDay("2026-12-29T10:00:00.000Z"), "29/12/2026");
  assert.equal(formatDay(null), "");
  assert.equal(formatDay(undefined), "");
});
