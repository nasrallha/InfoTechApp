import { test } from "node:test";
import assert from "node:assert/strict";
import { parseScaleBarcode, SCALE_FORMATS } from "../lib/scale-barcode.js";

// ملصقات حقيقية: شمر هندي، كود 10001، سعر الكيلو 28
// 0010001005256 ← 0.525 كجم، 0010001001302 ← 0.130 كجم
const byFlag00 = {
  scaleEnabled: true,
  scaleFormat: "2+5+5+1",
  scaleFlag: "00",
  scaleValueType: "weight",
  scaleWeightDecimals: 3,
  scaleMoneyDecimals: 2,
};
const byFlag0 = { ...byFlag00, scaleFormat: "1+6+5+1", scaleFlag: "0" };

test("2+5+5+1 is an offered format", () => {
  assert.ok(SCALE_FORMATS.includes("2+5+5+1"));
});

test("both real labels parse with flag 00 / 2+5+5+1", () => {
  assert.deepEqual(parseScaleBarcode("0010001005256", byFlag00), {
    itemCode: "10001",
    weight: 0.525,
    total: null,
  });
  assert.deepEqual(parseScaleBarcode("0010001001302", byFlag00), {
    itemCode: "10001",
    weight: 0.13,
    total: null,
  });
});

test("both real labels parse with flag 0 / 1+6+5+1", () => {
  assert.equal(parseScaleBarcode("0010001005256", byFlag0).itemCode, "010001");
  assert.equal(parseScaleBarcode("0010001005256", byFlag0).weight, 0.525);
  assert.equal(parseScaleBarcode("0010001001302", byFlag0).weight, 0.13);
});

test("12-digit scan with dropped leading zero still parses", () => {
  // اللي ظهر في خانة التجربة عند محمد
  assert.deepEqual(parseScaleBarcode("010001001302", byFlag00), {
    itemCode: "10001",
    weight: 0.13,
    total: null,
  });
  assert.equal(parseScaleBarcode("010001005256", byFlag0).weight, 0.525);
});

test("12-digit code that is not a padded scale barcode is rejected", () => {
  // علامة مش مطابقة بعد التكملة
  assert.equal(parseScaleBarcode("110001001302", byFlag00), null);
  // رقم تحقق غلط
  assert.equal(parseScaleBarcode("010001001303", byFlag00), null);
  assert.equal(parseScaleBarcode("0010001001303", byFlag00), null);
  // طول غلط خالص
  assert.equal(parseScaleBarcode("10001", byFlag00), null);
});
