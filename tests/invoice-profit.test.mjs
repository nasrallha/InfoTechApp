// اختبارات ربح الفاتورة (lib/invoice-profit.js)
import { test } from "node:test";
import assert from "node:assert/strict";
import { calcInvoiceProfit, docProfit, lineCost } from "../lib/invoice-profit.js";

test("فاتورة بسيطة: الإيراد بدون ضريبة ناقص التكلفة", () => {
  const p = calcInvoiceProfit({
    revenue: 1000,
    lines: [{ qty: 10, cost: 60 }],
  });
  assert.equal(p.cost, 600);
  assert.equal(p.profit, 400);
  assert.equal(p.margin, 40);
});

test("خسارة لما التكلفة أكبر من الإيراد بعد الخصم", () => {
  const p = calcInvoiceProfit({
    revenue: 450,
    lines: [{ qty: 10, cost: 60 }],
  });
  assert.equal(p.profit, -150);
  assert.equal(p.margin, -33.33);
});

test("وحدة إضافية (كرتونة): تكلفة الوحدة المكتوبة لو موجودة", () => {
  const line = {
    qty: 2,
    cost: 10,
    unitId: 2,
    units: [
      { unit: { id: 1 }, factor: 1, cost: 10 },
      { unit: { id: 2 }, factor: 12, cost: 110 },
    ],
  };
  assert.equal(lineCost(line), 220);
});

test("وحدة من غير تكلفة مكتوبة: تكلفة الأساسية × عامل التحويل", () => {
  const line = {
    qty: 3,
    cost: 10,
    unitId: 2,
    units: [
      { unit: { id: 1 }, factor: 1, cost: 10 },
      { unit: { id: 2 }, factor: 12, cost: 0 },
    ],
  };
  assert.equal(lineCost(line), 360);
});

test("سطور متعددة وبند حر من غير تكلفة", () => {
  const p = calcInvoiceProfit({
    revenue: 500,
    lines: [
      { qty: 2, cost: 100 },
      { qty: 1, cost: 0 },
      { qty: 0.5, cost: 40 },
    ],
  });
  assert.equal(p.cost, 220);
  assert.equal(p.profit, 280);
});

test("فاتورة فاضية: هامش صفر من غير قسمة على صفر", () => {
  const p = calcInvoiceProfit({ revenue: 0, lines: [] });
  assert.deepEqual(p, { revenue: 0, cost: 0, profit: 0, margin: 0 });
});

test("مستند محفوظ: فاتورة ومرتجع وإشعارات بالإشارات الصح", () => {
  assert.deepEqual(docProfit({ type: "sale", netAmount: 1000, costAmount: 600 }), {
    revenue: 1000, cost: 600, profit: 400, margin: 40,
  });
  assert.deepEqual(docProfit({ type: "return", netAmount: 200, costAmount: 120 }), {
    revenue: -200, cost: -120, profit: -80, margin: 40,
  });
  assert.equal(docProfit({ type: "credit", netAmount: 100, costAmount: 0 }).profit, -100);
  assert.equal(docProfit({ type: "debit", netAmount: 100, costAmount: 0 }).profit, 100);
});
