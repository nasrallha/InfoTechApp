import { test } from "node:test";
import assert from "node:assert/strict";
import {
  calcInvoice,
  priceFromLineTotal,
  round,
  solvePriceForLineTotal,
} from "../lib/invoice-calc.js";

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

// ------------------------------------------------------------
// مسح رقمي: تعديل إجمالي السطر مع خصم فاتورة (نسبة/مبلغ) وعدة سطور
// - الإجمالي المكتوب يتحقق بالظبط (أو هللة واحدة بالكتير لما خطوة
//   السعر 0.0001 × الكمية تعدّي المطلوب)
// - كل سطر: الصافي + الضريبة = الإجمالي، ومجموع السطور = إجماليات الفاتورة
//   (نفس calcInvoice في الشاشة والسيرفر، فالمعروض = المحفوظ)
// - XML الهيئة: ضريبة الفئة = الوعاء × النسبة (BR-CO-17) ممكن تفرق عن
//   مجموع ضريبة السطور بهللات، والفرق بيروح PayableRoundingAmount
//   عشان PayableAmount = إجمالي الفاتورة المحفوظ بالظبط
// ------------------------------------------------------------
test("sweep: edited line total exact with invoice discount redistribution", () => {
  let seed = 42;
  const rand = () => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return seed / 2147483648;
  };
  const pick = (arr) => arr[Math.floor(rand() * arr.length)];
  const qtys = [1, 2, 3, 7, 10, 33, 50, 0.5, 1.25, 2.375, 12.5];
  let cases = 0;
  let maxDrift = 0;
  for (let trial = 0; trial < 3000; trial++) {
    const mode = pick(["inclusive", "exclusive", "none"]);
    const rate = mode === "none" ? 0 : 15;
    const n = pick([1, 2, 3, 5]);
    const items = Array.from({ length: n }, () => ({
      qty: pick(qtys),
      price: round(0.5 + rand() * 500, 2),
      discountType: pick(["percent", "amount"]),
      discountValue: pick([0, 0, 5, 10, 2.5, 7.77]),
      taxRate: rate,
      taxMode: mode,
    }));
    const discountType = pick(["percent", "amount"]);
    const discountValue = pick([0, 5, 10, 15, 20, 13.37, 50]);
    const calc = (its) =>
      calcInvoice({ items: its, taxMode: "exclusive", discountType, discountValue });
    const before = calc(items);
    const index = Math.floor(rand() * n);
    const line = before.lines[index];
    const typed = round(line.total * (0.5 + rand()) + rand() * 5, 2);
    if (!(typed > 0)) continue;
    const estimate = priceFromLineTotal({
      total: typed,
      qty: line.qty,
      discountType: line.discountType,
      discountValue: line.discountValue,
      invoiceDiscount: line.invoiceDiscount,
      taxRate: rate,
      taxMode: mode,
    });
    if (!estimate) continue;
    const solved = solvePriceForLineTotal({
      total: typed,
      initialPrice: estimate.price,
      lineTotalAt: (price) =>
        calc(items.map((x, i) => (i === index ? { ...x, price } : x))).lines[index].total,
    });
    assert.ok(solved, "solver returns a price");
    const after = calc(items.map((x, i) => (i === index ? { ...x, price: solved.price } : x)));
    const drift = round(Math.abs(after.lines[index].total - typed), 2);
    maxDrift = Math.max(maxDrift, drift);
    assert.ok(drift <= 0.01, `typed ${typed} got ${after.lines[index].total}`);
    for (const l of after.lines) {
      assert.equal(round(l.net + l.tax, 2), l.total);
    }
    assert.equal(round(after.lines.reduce((s, l) => s + l.total, 0), 2), after.totals.total);
    assert.equal(round(after.lines.reduce((s, l) => s + l.net, 0), 2), after.totals.net);
    // XML: ضريبة الفئة من الوعاء، والفرق عن إجمالي الفاتورة هللات محدودة
    const groupTax = round((after.totals.net * rate) / 100, 2);
    const payableRounding = round(after.totals.total - round(after.totals.net + groupTax, 2), 2);
    assert.ok(Math.abs(payableRounding) <= 0.05, `rounding ${payableRounding}`);
    cases++;
  }
  assert.ok(cases > 2500, `cases ${cases}`);
  assert.ok(maxDrift <= 0.01);
});
