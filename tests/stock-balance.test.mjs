import { test } from "node:test";
import assert from "node:assert/strict";
import { stockBalance } from "../lib/stock-balance.js";

test("remaining after qty, unit conversion aware", () => {
  // رصيد 50 حبة، المطلوب كرتونة (12) + 3 = 15، الوحدة كرتونة
  const b = stockBalance({ stock: 50, neededBase: 15, factor: 12 });
  assert.equal(b.remainingBase, 35);
  assert.equal(b.remainingInUnit, 2.917);
  assert.equal(b.short, false);
});

test("short when needed exceeds stock; service has no stock", () => {
  assert.equal(stockBalance({ stock: 5, neededBase: 8 }).remainingBase, -3);
  assert.equal(stockBalance({ stock: 5, neededBase: 8 }).short, true);
  assert.equal(stockBalance({ stock: null, neededBase: 1 }), null);
});
