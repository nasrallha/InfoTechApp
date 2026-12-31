import test from "node:test";
import assert from "node:assert/strict";
import {
  canMoveSaleBranch,
  pickTargetShift,
  saleMoveBlockReason,
} from "../lib/sale-move.js";

const sale = { branchId: 1, _count: {} };

test("move needs sales.update + allBranches.view", () => {
  assert.equal(canMoveSaleBranch({ permissions: ["sales.update"] }), false);
  assert.equal(canMoveSaleBranch({ permissions: ["allBranches.view"] }), false);
  assert.equal(
    canMoveSaleBranch({
      permissions: ["sales.update", "allBranches.view"],
    }),
    true,
  );
  assert.equal(canMoveSaleBranch({ isSuper: true }), true);
  assert.equal(canMoveSaleBranch(null), false);
});

test("same branch and linked documents block the move", () => {
  assert.equal(saleMoveBlockReason(sale, 1), "SaleMoveSameBranch");
  assert.equal(saleMoveBlockReason(sale, 2), null);
  assert.equal(
    saleMoveBlockReason({ ...sale, restaurantOrder: { id: 5 } }, 2),
    "SaleMoveLinked",
  );
  assert.equal(
    saleMoveBlockReason({ ...sale, _count: { laundryOrders: 1 } }, 2),
    "SaleMoveLinked",
  );
});

test("target shift: mover's drawer, else the only open one, else none", () => {
  const open = [
    { id: 10, userId: 7 },
    { id: 11, userId: 8 },
  ];
  assert.equal(pickTargetShift(open, 8), 11);
  assert.equal(pickTargetShift(open, 9), null);
  assert.equal(pickTargetShift([open[0]], 9), 10);
  assert.equal(pickTargetShift([], 9), null);
});
