import test from "node:test";
import assert from "node:assert/strict";
import {
  parseProductsListState,
  productsListQuery,
  productsReturnUrl,
  pageForIndex,
} from "../lib/products-list-state.js";

test("round-trip: filters/sort/page survive the URL", () => {
  const state = {
    page: 3, pageSize: 20, code: "123", name: "سكر", category: "مواد",
    warehouseId: 2, serial: true, status: false,
    sortField: "name", sortOrder: "ascend", focusId: 77,
  };
  const parsed = parseProductsListState(
    Object.fromEntries(new URLSearchParams(productsListQuery(state))),
  );
  assert.deepEqual(parsed, state);
});

test("defaults stay out of the URL and parse back", () => {
  assert.equal(productsListQuery({ page: 1, pageSize: 50 }), "");
  assert.equal(productsReturnUrl({ page: 1, pageSize: 50 }, 5), "/products?focus=5");
  const s = parseProductsListState({});
  assert.deepEqual(
    [s.page, s.pageSize, s.focusId, s.sortField, s.status],
    [1, 50, null, null, null],
  );
});

test("junk params are sanitized", () => {
  const s = parseProductsListState({
    page: "-2", pageSize: "999", sortField: "hack", focus: "abc",
    warehouseId: "0", serial: "yes", status: "1",
  });
  assert.deepEqual(
    [s.page, s.pageSize, s.sortField, s.focusId, s.warehouseId, s.serial, s.status],
    [1, 50, null, null, null, null, true],
  );
});

test("pageForIndex locates the edited row's page", () => {
  assert.equal(pageForIndex(0, 50), 1);
  assert.equal(pageForIndex(49, 50), 1);
  assert.equal(pageForIndex(50, 50), 2);
  assert.equal(pageForIndex(1234, 20), 62);
});
