import { test } from "node:test";
import assert from "node:assert/strict";
import { calcInvoice, priceFromLineTotal } from "../lib/invoice-calc.js";

const lineTotal = (args, price) =>
  calcInvoice({
    items: [{ qty: args.qty, price, discountType: args.discountType, discountValue: args.discountValue, taxRate: args.taxRate, taxMode: args.taxMode }],
    taxMode: "exclusive",
  }).lines[0].total;

test("inclusive: typed total preserved, price back-calculated", () => {
  const a = { total: 90, qty: 1, taxRate: 15, taxMode: "inclusive" };
  const r = priceFromLineTotal(a);
  assert.equal(r.price, 90);
  assert.equal(lineTotal(a, r.price), 90);
});

test("exclusive with qty>1: total preserved exactly", () => {
  const a = { total: 100, qty: 3, taxRate: 15, taxMode: "exclusive" };
  const r = priceFromLineTotal(a);
  assert.equal(r.drift, 0);
  assert.equal(lineTotal(a, r.price), 100);
});

test("percent line discount + no tax", () => {
  const a = { total: 50, qty: 2, discountType: "percent", discountValue: 10, taxRate: 0, taxMode: "none" };
  const r = priceFromLineTotal(a);
  assert.equal(lineTotal(a, r.price), 50);
});

test("amount line discount + exclusive tax", () => {
  const a = { total: 115, qty: 2, discountType: "amount", discountValue: 10, taxRate: 15, taxMode: "exclusive" };
  const r = priceFromLineTotal(a);
  assert.equal(lineTotal(a, r.price), 115);
});

test("invalid inputs rejected", () => {
  assert.equal(priceFromLineTotal({ total: 0, qty: 1 }), null);
  assert.equal(priceFromLineTotal({ total: -5, qty: 1 }), null);
  assert.equal(priceFromLineTotal({ total: 50, qty: 0 }), null);
  assert.equal(priceFromLineTotal({ total: 50, qty: 1, discountType: "percent", discountValue: 100 }), null);
});
