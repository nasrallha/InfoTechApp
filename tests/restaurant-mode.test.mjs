import { test } from "node:test";
import assert from "node:assert/strict";
import { isRestaurantOnly, isRestaurantBlockedPath, resolveBranchPrice, isAvailableInBranch, resolveRestaurantFees, restaurantPalette, restaurantThemeCssVars } from "../lib/restaurant-mode.js";

test("restaurant-only detection", () => {
  assert.equal(isRestaurantOnly(["restaurant"]), true);
  assert.equal(isRestaurantOnly(["restaurant", "employees", "loyalty"]), true);
  assert.equal(isRestaurantOnly(["restaurant", "laundry"]), false);
  assert.equal(isRestaurantOnly(["laundry"]), false);
  assert.equal(isRestaurantOnly([]), false);
});

test("blocked paths keep purchases and categories", () => {
  for (const p of ["/ar/products", "/en/units", "/ar/inventory", "/ar/invoices/sales/new", "/ar/invoices/quotations/5/edit"]) assert.equal(isRestaurantBlockedPath(p), true, p);
  for (const p of ["/ar/invoices/purchases/new", "/ar/invoices/purchase-returns/new", "/ar/categories", "/ar/pos", "/ar/restaurant"]) assert.equal(isRestaurantBlockedPath(p), false, p);
});

test("branch price and availability fall back to general", () => {
  const prices = [{ productId: 1, branchId: 2, sizeId: 0, price: "42.5" }, { productId: 1, branchId: 2, sizeId: 7, price: 60 }];
  assert.equal(resolveBranchPrice(prices, 1, 2, 0, 40), 42.5);
  assert.equal(resolveBranchPrice(prices, 1, 2, 7, 55), 60);
  assert.equal(resolveBranchPrice(prices, 1, 3, 0, 40), 40);
  assert.equal(isAvailableInBranch([{ productId: 1, branchId: 2, isAvailable: false }], 1, 2), false);
  assert.equal(isAvailableInBranch([], 1, 2), true);
});

test("fees locked to settings without permission, clamped with it", () => {
  const settings = { servicePercent: 10, serviceDineInOnly: true, serviceType: "percent", deliveryFee: 15 };
  assert.deepEqual(resolveRestaurantFees({ settings, orderType: "dinein", servicePercent: 0, deliveryFee: 999, canFees: false }), { serviceType: "percent", servicePercent: 10, deliveryFee: 0 });
  assert.deepEqual(resolveRestaurantFees({ settings, orderType: "delivery", servicePercent: 50, deliveryFee: 0, canFees: false }), { serviceType: "percent", servicePercent: 0, deliveryFee: 15 });
  assert.deepEqual(resolveRestaurantFees({ settings, orderType: "delivery", serviceType: "percent", servicePercent: 500, deliveryFee: -5, canFees: true }), { serviceType: "percent", servicePercent: 100, deliveryFee: 0 });
});

test("palette fallback and navy base", () => {
  assert.equal(restaurantPalette(null).primary, "#5b6b2f");
  assert.equal(restaurantPalette({ palette: "unknown" }).primary, "#5b6b2f");
  assert.equal(restaurantPalette({ palette: "navy" }), null);
  assert.match(restaurantThemeCssVars({ palette: "ember" }), /--c-primary:#a63d22/);
  assert.equal(restaurantThemeCssVars({ palette: "navy" }), "");
});
