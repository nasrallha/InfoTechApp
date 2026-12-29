import test from "node:test";
import assert from "node:assert/strict";
import { productImagePath } from "../lib/import-fields.js";

test("product image import path", () => {
  assert.equal(productImagePath(""), undefined);
  assert.equal(productImagePath(null), undefined);
  assert.equal(productImagePath("6941545616407.jpg"), "products/6941545616407.jpg");
  assert.equal(productImagePath("products/abc-1.PNG"), "products/abc-1.PNG");
  assert.equal(productImagePath("products\\abc.webp"), "products/abc.webp");
  assert.equal(productImagePath("../secret.jpg"), null);
  assert.equal(productImagePath("other/abc.jpg"), null);
  assert.equal(productImagePath("abc.exe"), null);
  assert.equal(productImagePath("https://example.com/abc.jpg"), null);
});
