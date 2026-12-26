// اختبارات حساب الفواتير (lib/invoice-calc.js)
// بتثبّت السلوك الحالي للحساب: ضريبة شاملة/غير شاملة، خصومات، كوبون،
// كاش باك، ومرتجعات — عشان أي تعديل مستقبلي يكسر حساب يبان فورًا.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  round,
  discountOf,
  calcInvoice,
  couponDiscountOf,
  totalsOf,
  sameQty,
  qtyMinus,
  calcReturnLine,
} from "../lib/invoice-calc.js";

test("round: تقريب لخانتين افتراضيًا", () => {
  assert.equal(round(1.005), 1.01);
  assert.equal(round(1.004), 1);
  assert.equal(round(2.675), 2.68);
  assert.equal(round(10.1234, 3), 10.123);
});

test("discountOf: نسبة ومبلغ ثابت وحدود", () => {
  assert.equal(discountOf(200, "percent", 10), 20);
  assert.equal(discountOf(200, "amount", 30), 30);
  // النسبة لا تتجاوز 100% والمبلغ لا يتجاوز الأساس
  assert.equal(discountOf(200, "percent", 150), 200);
  assert.equal(discountOf(200, "amount", 500), 200);
  // قيم سالبة أو غير صالحة = صفر
  assert.equal(discountOf(200, "percent", -5), 0);
  assert.equal(discountOf(200, "amount", "x"), 0);
});

test("فاتورة بضريبة غير شاملة (exclusive)", () => {
  const { totals } = calcInvoice({
    items: [{ qty: 2, price: 100, taxRate: 15 }],
  });
  assert.deepEqual(totals, {
    subtotal: 200, itemsDiscount: 0, invoiceDiscount: 0,
    net: 200, tax: 30, total: 230, couponDiscount: 0, cashbackDiscount: 0,
  });
});

test("فاتورة بضريبة شاملة (inclusive): الضريبة تُستخرج من الإجمالي", () => {
  const { lines, totals } = calcInvoice({
    items: [{ qty: 1, price: 115, taxRate: 15 }],
    taxMode: "inclusive",
  });
  assert.equal(lines[0].net, 100);
  assert.equal(lines[0].tax, 15);
  assert.equal(totals.total, 115);
});

test("بدون ضريبة (none): النسبة صفر مهما كانت نسبة الصنف", () => {
  const { totals } = calcInvoice({
    items: [{ qty: 3, price: 50, taxRate: 15 }],
    taxMode: "none",
  });
  assert.equal(totals.tax, 0);
  assert.equal(totals.total, 150);
});

test("وضع ضريبة خاص بالسطر يغلب وضع الفاتورة", () => {
  const { lines } = calcInvoice({
    items: [
      { qty: 1, price: 115, taxRate: 15, taxMode: "inclusive" },
      { qty: 1, price: 100, taxRate: 15 },
    ],
    taxMode: "exclusive",
  });
  assert.equal(lines[0].net, 100);
  assert.equal(lines[0].total, 115);
  assert.equal(lines[1].net, 100);
  assert.equal(lines[1].total, 115);
});

test("خصم الصنف قبل الضريبة", () => {
  const { lines, totals } = calcInvoice({
    items: [{ qty: 1, price: 200, taxRate: 15, discountType: "percent", discountValue: 10 }],
  });
  assert.equal(lines[0].itemDiscount, 20);
  assert.equal(lines[0].net, 180);
  assert.equal(lines[0].tax, 27);
  assert.equal(totals.total, 207);
});

test("خصم الفاتورة يتوزع على السطور حسب قيمة كل سطر", () => {
  const { lines, totals } = calcInvoice({
    items: [
      { qty: 1, price: 100, taxRate: 0 },
      { qty: 1, price: 50, taxRate: 0 },
    ],
    discountType: "percent",
    discountValue: 10,
  });
  assert.equal(lines[0].invoiceDiscount, 10);
  assert.equal(lines[1].invoiceDiscount, 5);
  assert.equal(totals.invoiceDiscount, 15);
  assert.equal(totals.total, 135);
});

test("سطر noInvoiceDiscount لا يأخذ نصيبًا من خصم الفاتورة (رسوم المطعم)", () => {
  const { lines, totals } = calcInvoice({
    items: [
      { qty: 1, price: 100, taxRate: 0 },
      { qty: 1, price: 20, taxRate: 0, noInvoiceDiscount: true },
    ],
    discountType: "amount",
    discountValue: 10,
  });
  assert.equal(lines[0].invoiceDiscount, 10);
  assert.equal(lines[1].invoiceDiscount, 0);
  assert.equal(totals.total, 110);
});

test("الكوبون: نسبة بحد أقصى maxDiscount", () => {
  assert.equal(
    couponDiscountOf({ discountType: "percent", value: 50, maxDiscount: 30 }, 200),
    30,
  );
  assert.equal(
    couponDiscountOf({ discountType: "amount", value: 25 }, 200),
    25,
  );
  const { totals } = calcInvoice({
    items: [{ qty: 1, price: 200, taxRate: 0 }],
    coupon: { discountType: "percent", value: 10 },
  });
  assert.equal(totals.couponDiscount, 20);
  assert.equal(totals.total, 180);
});

test("الكاش باك محدود بنسبة قصوى من الفاتورة", () => {
  const { totals } = calcInvoice({
    items: [{ qty: 1, price: 200, taxRate: 0 }],
    cashback: 100,
    cashbackMaxPercent: 10,
  });
  assert.equal(totals.cashbackDiscount, 20);
  assert.equal(totals.total, 180);
});

test("totalsOf: الإجماليات مجموع السطور", () => {
  const t = totalsOf([
    { gross: 100, itemDiscount: 10, invoiceDiscount: 5, net: 85, tax: 12.75, total: 97.75 },
    { gross: 50, itemDiscount: 0, invoiceDiscount: 0, net: 50, tax: 7.5, total: 57.5 },
  ]);
  assert.deepEqual(t, {
    subtotal: 150, itemsDiscount: 10, invoiceDiscount: 5,
    net: 135, tax: 20.25, total: 155.25,
  });
});

test("الكميات بثلاث خانات عشرية", () => {
  assert.equal(sameQty(1.5, 1.5004), true);
  assert.equal(sameQty(1.5, 1.501), false);
  assert.equal(qtyMinus(2, 0.75), 1.25);
});

test("مرتجع جزئي: بنسبة الكمية من السطر الأصلي", () => {
  const original = {
    qty: 4, price: 100, itemDiscount: 40, invoiceDiscount: 0,
    net: 360, tax: 54, total: 414,
  };
  const r = calcReturnLine(original, {}, 1);
  assert.equal(r.gross, 100);
  assert.equal(r.itemDiscount, 10);
  assert.equal(r.net, 90);
  assert.equal(r.tax, 13.5);
  assert.equal(r.total, 103.5);
});

test("مرتجع كل الباقي: يأخذ الباقي بالضبط بدون فروق تقريب", () => {
  const original = {
    qty: 3, price: 33.33, itemDiscount: 0, invoiceDiscount: 0,
    net: 99.99, tax: 15, total: 114.99,
  };
  const returned = { qty: 1, itemDiscount: 0, invoiceDiscount: 0, net: 33.33, tax: 5, total: 38.33 };
  const r = calcReturnLine(original, returned, 2);
  assert.equal(r.net, 66.66);
  assert.equal(r.tax, 10);
  assert.equal(r.total, 76.66);
});
