import { test } from "node:test";
import assert from "node:assert/strict";
import { cashierMethods, splitRows } from "../lib/pos-payments.js";

test("cashier hides bank transfer only", () => {
  const methods = [
    { id: 1, type: "cash" },
    { id: 2, type: "card" },
    { id: 3, type: "transfer" },
    { id: 4, type: "wallet" },
  ];
  assert.deepEqual(cashierMethods(methods).map((m) => m.id), [1, 2, 4]);
});

test("two-method split fills the remaining amount both ways", () => {
  const rows = [
    { key: 1, methodId: 1, amount: 117.9 },
    { key: 2, methodId: 2, amount: 0 },
  ];
  assert.deepEqual(splitRows(117.9, rows, 1, 100).map((r) => r.amount), [100, 17.9]);
  assert.deepEqual(splitRows(117.9, rows, 2, 17.9).map((r) => r.amount), [100, 17.9]);
});

test("split clamps to the exact total", () => {
  const rows = [
    { key: 1, amount: 50 },
    { key: 2, amount: 50 },
  ];
  assert.deepEqual(splitRows(100, rows, 1, 140).map((r) => r.amount), [100, 0]);
  assert.deepEqual(splitRows(100, rows, 1, -5).map((r) => r.amount), [0, 100]);
  assert.deepEqual(splitRows(100.01, rows, 1, 33.333).map((r) => r.amount), [33.33, 66.68]);
});
