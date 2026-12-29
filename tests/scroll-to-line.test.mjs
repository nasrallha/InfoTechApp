import test from "node:test";
import assert from "node:assert/strict";
import { lineScrollTop } from "../lib/scroll-to-line.js";

const base = { scrollTop: 0, containerHeight: 200, rowHeight: 30 };

test("visible row: no scroll", () => {
  assert.equal(lineScrollTop({ ...base, rowTop: 100 }), null);
});

test("new last row below view: scrolls so its bottom shows", () => {
  // سطر جديد عند 500 في حاوية ارتفاعها 200 ← ينزل لحد ما آخره يبان
  assert.equal(lineScrollTop({ ...base, rowTop: 500 }), 334);
});

test("row above view (existing item qty incremented): scrolls up to it", () => {
  assert.equal(
    lineScrollTop({ ...base, scrollTop: 400, rowTop: 100 }),
    96,
  );
});

test("sticky table header offset is respected", () => {
  // السطر تحت رأس الجدول الثابت (36px) يعتبر مش باين
  assert.equal(
    lineScrollTop({ ...base, scrollTop: 100, rowTop: 120, topOffset: 36 }),
    80,
  );
  assert.equal(
    lineScrollTop({ ...base, scrollTop: 100, rowTop: 140, topOffset: 36 }),
    null,
  );
});
