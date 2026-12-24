// اختبارات حساب المطعم (lib/restaurant-calc.js): أسعار القنوات والرسوم.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  channelPrice,
  linePrice,
  lineGross,
  restaurantFees,
  feeLinePrice,
} from "../lib/restaurant-calc.js";

test("channelPrice: زيادة نسبة أو مبلغ، وبدون قناة السعر كما هو", () => {
  assert.equal(channelPrice(100, null), 100);
  assert.equal(channelPrice(100, { markupType: "percent", markupValue: 10 }), 110);
  assert.equal(channelPrice(100, { markupType: "amount", markupValue: 5 }), 105);
  assert.equal(channelPrice(100, { markupType: "percent", markupValue: 0 }), 100);
});

test("linePrice: سعر الحجم + الإضافات، والسعر الخاص للقناة يغلب الزيادة", () => {
  const item = {
    price: 50,
    sizes: [{ sizeId: 1, price: 70 }],
    channelPrices: [{ channelId: 9, sizeId: 1, price: 80 }],
  };
  assert.equal(linePrice(item, null, [], null), 50);
  assert.equal(linePrice(item, 1, [{ price: 5 }, { price: 3 }], null), 78);
  assert.equal(linePrice(item, 1, [], { id: 9, markupType: "percent", markupValue: 10 }), 80);
  assert.equal(linePrice(item, null, [], { id: 9, markupType: "percent", markupValue: 10 }), 55);
});

test("lineGross: إجمالي السطر بالضريبة بعد الخصم", () => {
  // lineGross لا يقرّب (التقريب بيحصل بعد كده في حساب الفاتورة)
  assert.equal(Math.round(lineGross({ price: 100, qty: 2, taxRate: 15, inclusive: false }) * 100) / 100, 230);
  assert.equal(lineGross({ price: 115, qty: 1, taxRate: 15, inclusive: true }), 115);
  assert.equal(Math.round(lineGross({ price: 100, qty: 1, taxRate: 15, inclusive: false, discount: 20 }) * 100) / 100, 92);
});

test("restaurantFees: خدمة نسبة على المحلي، لا خدمة على التطبيقات", () => {
  const lines = [{ amount: 200, qty: 1, isTobacco: false }];
  const local = restaurantFees(lines, {
    orderType: "local", servicePercent: 10, deliveryFee: 15,
    tobaccoPercent: 0, serviceDineInOnly: true,
  });
  assert.equal(local.service, 20);
  assert.equal(local.delivery, 0);
  const app = restaurantFees(lines, {
    orderType: "app", servicePercent: 10, deliveryFee: 15, tobaccoPercent: 0,
  });
  assert.equal(app.service, 0);
  const delivery = restaurantFees(lines, {
    orderType: "delivery", servicePercent: 10, deliveryFee: 15,
    tobaccoPercent: 0, serviceDineInOnly: true,
  });
  assert.equal(delivery.service, 0);
  assert.equal(delivery.delivery, 15);
});

test("restaurantFees: التبغ نسبة من أصناف التبغ فقط أو مبلغ لكل وحدة", () => {
  const lines = [
    { amount: 100, qty: 2, isTobacco: true },
    { amount: 100, qty: 1, isTobacco: false },
  ];
  const percent = restaurantFees(lines, {
    orderType: "local", servicePercent: 0, tobaccoType: "percent", tobaccoPercent: 10,
  });
  assert.equal(percent.tobacco, 10);
  const amount = restaurantFees(lines, {
    orderType: "local", servicePercent: 0, tobaccoType: "amount", tobaccoPercent: 25,
  });
  assert.equal(amount.tobacco, 50);
});

test("feeLinePrice: مبلغ الرسوم شامل الضريبة كما هو", () => {
  assert.equal(feeLinePrice(125), 125);
  assert.equal(feeLinePrice(10.005), 10.01);
});
