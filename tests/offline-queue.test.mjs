import test from "node:test";
import assert from "node:assert/strict";
import {
  sortForSync,
  tempNumber,
  resolveTempIds,
  pendingStockDelta,
  localStock,
  searchSnapshot,
  browseSnapshot,
} from "../lib/offline-queue.js";

test("sync order: master data first, documents by sale time", () => {
  const entries = [
    { kind: "sale", createdAt: "2027-01-02T10:05:00Z", localSeq: 3 },
    { kind: "product", createdAt: "2027-01-02T10:04:00Z", localSeq: 2 },
    { kind: "purchase", createdAt: "2027-01-02T10:01:00Z", localSeq: 1 },
    { kind: "customer", createdAt: "2027-01-02T10:03:00Z", localSeq: 4 },
    { kind: "sale", createdAt: "2027-01-02T10:02:00Z", localSeq: 5 },
  ];
  assert.deepEqual(
    sortForSync(entries).map((e) => `${e.kind}:${e.localSeq}`),
    ["customer:4", "product:2", "purchase:1", "sale:5", "sale:3"],
  );
});

test("temp number is clearly offline", () => {
  assert.equal(tempNumber("device-abc123", 7), "OFF-abc123-7");
});

test("temp ids resolve through mapping, missing reported", () => {
  const payload = {
    customerId: -2,
    items: [
      { productId: -1, qty: 1 },
      { productId: 9, qty: 2 },
      { productId: -3, qty: 1 },
    ],
  };
  const { payload: next, missing } = resolveTempIds(payload, {
    "-1": 101,
    "-2": 55,
  });
  assert.equal(next.customerId, 55);
  assert.equal(next.items[0].productId, 101);
  assert.equal(next.items[1].productId, 9);
  assert.deepEqual(missing, [-3]);
});

test("local stock = snapshot + pending sale/purchase/opening", () => {
  const entries = [
    { kind: "sale", payload: { items: [{ productId: 1, qty: 2, factor: 12 }] } },
    { kind: "purchase", payload: { items: [{ productId: 1, qty: 5, factor: 1 }] } },
    { kind: "product", tempId: -1, payload: { startStock: 10 } },
    { kind: "sale", payload: { items: [{ productId: -1, qty: 3 }] } },
  ];
  const delta = pendingStockDelta(entries);
  assert.equal(localStock(30, 1, delta), 11);
  assert.equal(localStock(0, -1, delta), 7);
});

test("snapshot search: exact barcode first with unit", () => {
  const products = [
    { id: 1, code: "100", arName: "سكر", enName: "Sugar", units: [{ barcode: "100", unit: { id: 1 } }] },
    { id: 2, code: "200", arName: "سكر بني", enName: "Brown", units: [{ barcode: "628", unit: { id: 1 } }, { barcode: "629", unit: { id: 2 } }] },
  ];
  const exact = searchSnapshot(products, "629");
  assert.equal(exact[0].id, 2);
  assert.equal(exact[0].exactUnitId, 2);
  assert.equal(searchSnapshot(products, "سكر").length, 2);
});

test("snapshot browse filters category and pages", () => {
  const products = Array.from({ length: 30 }, (_, i) => ({
    id: i + 1,
    categoryId: i < 10 ? 5 : 6,
  }));
  const page = browseSnapshot(products, { categoryId: 6, page: 1, pageSize: 5 });
  assert.equal(page.total, 20);
  assert.equal(page.rows.length, 5);
});

import { offlineStockViolations } from "../lib/offline-queue.js";

test("offline stock is a hard cap: 10 available, 10 sold, no more", () => {
  const products = [{ id: 1, arName: "سكر", stock: 0 }];
  assert.equal(offlineStockViolations(products, [{ productId: 1, qty: 1 }]).length, 1);
  const afterPurchase = [{ id: 1, arName: "سكر", stock: 5 }];
  assert.equal(offlineStockViolations(afterPurchase, [{ productId: 1, qty: 5 }]).length, 0);
  assert.equal(offlineStockViolations(afterPurchase, [{ productId: 1, qty: 6 }])[0].available, 5);
  // خدمة من غير مخزون
  assert.equal(
    offlineStockViolations([{ id: 2, isService: true, stock: 0 }], [{ productId: 2, qty: 99 }]).length,
    0,
  );
});

test("returns move local stock: sale return in, purchase return out", () => {
  const delta = pendingStockDelta([
    { kind: "saleReturn", payload: { items: [{ productId: 1, qty: 3 }] } },
    { kind: "purchaseReturn", payload: { items: [{ productId: 1, qty: 1 }] } },
  ]);
  assert.equal(localStock(10, 1, delta), 12);
});

import { offlinePayments, repairOfflineSalePayload } from "../lib/offline-queue.js";

test("cash chosen with no amount entered pays the full total (Mohamed case)", () => {
  const methods = [{ id: 1, type: "cash" }, { id: 2, type: "card" }];
  assert.deepEqual(
    offlinePayments({ methods, total: 115, methodId: 1, paid: 0 }),
    [{ paymentMethodId: 1, amount: 115 }],
  );
  assert.deepEqual(
    offlinePayments({ methods, total: 115, methodId: 1, paid: 50 }),
    [{ paymentMethodId: 1, amount: 50 }],
  );
  assert.deepEqual(offlinePayments({ methods, total: 115 }), []);
});

test("stuck old cash sale without payments is repaired to paid cash", () => {
  const methods = [{ id: 1, type: "cash" }];
  const fixed = repairOfflineSalePayload(
    { customerId: null, payments: [], items: [{ qty: 1, price: 100 }] },
    { methods, total: 115 },
  );
  assert.deepEqual(fixed.payments, [{ paymentMethodId: 1, amount: 115 }]);
  // آجل حقيقي بعميل ما يتلمسش
  const credit = { customerId: 5, payments: [] };
  assert.equal(repairOfflineSalePayload(credit, { methods, total: 115 }), credit);
});
