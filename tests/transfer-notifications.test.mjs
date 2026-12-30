import test from "node:test";
import assert from "node:assert/strict";
import {
  isIncomingTransfer,
  transferNotification,
} from "../lib/transfer-notifications.js";

const base = { id: 7, status: "sent", toWarehouseId: 2, createdById: 10 };

test("incoming sent transfer to my warehouse notifies", () => {
  assert.equal(isIncomingTransfer(base, { warehouseIds: [2], userId: 11 }), true);
});

test("received/cancelled transfers do not notify", () => {
  for (const status of ["received", "cancelled"])
    assert.equal(
      isIncomingTransfer({ ...base, status }, { warehouseIds: [2], userId: 11 }),
      false,
    );
});

test("transfer to another warehouse does not notify", () => {
  assert.equal(isIncomingTransfer(base, { warehouseIds: [3], userId: 11 }), false);
  assert.equal(isIncomingTransfer(base, { warehouseIds: [], userId: 11 }), false);
});

test("creator does not get notified about own transfer", () => {
  assert.equal(isIncomingTransfer(base, { warehouseIds: [2], userId: 10 }), false);
});

test("notification item links to the transfer", () => {
  const n = transferNotification({
    ...base,
    number: 15,
    docCode: "DM",
    date: new Date("2026-12-30T10:00:00Z"),
    fromWarehouse: { arName: "الرئيسي", enName: "Main" },
    toWarehouse: { arName: "الخبر", enName: "Khobar" },
    createdBy: { name: "أحمد" },
  });
  assert.equal(n.kind, "transferIn");
  assert.equal(n.href, "/inventory/transfers/7");
  assert.equal(n.ref.kind, "transfer");
  assert.match(n.title.arName, /الخبر/);
});
