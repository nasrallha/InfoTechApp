import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { onlineSlots, isValidSlot } from "../lib/restaurant-slots.js";

const settings = { open: "10:00", close: "23:00", prepMin: 20, slotMin: 15 };

test("online slots are bookable arrival times today", () => {
  const now = new Date("2026-12-27T09:00:00+03:00");
  const slots = onlineSlots(settings, now);
  assert.ok(slots.length > 0);
  assert.equal(isValidSlot(settings, slots[0].at, now), true);
  assert.equal(isValidSlot(settings, "2026-12-27T09:05:00+03:00", now), false);
});

test("table booking option follows the restaurant setting, shown from the menu", () => {
  const page = readFileSync(new URL("../components/restaurant/PublicOrder.jsx", import.meta.url), "utf8");
  const service = readFileSync(new URL("../services/restaurant-online.service.js", import.meta.url), "utf8");
  // visible on menu step and checkout, only when the setting is on
  assert.equal(page.match(/settings\.dineIn && <ModeSelector/g)?.length, 2);
  assert.match(service, /dineIn: settings\.dineIn,/);
  // server still rejects dine-in booking when the setting is off
  assert.match(service, /if \(!settings\.dineIn\) throw new AppError\("RestaurantDineInOff"\)/);
});
