"use server";

// بوابة الأوفلاين: لقطة آخر اتصال للجهاز + مزامنة طابور العمليات
// اللقطة والمزامنة لشاشات البيع (الكاشير/الفاتورة) - وكل عملية جوه
// المزامنة بتتفحص بصلاحية شاشتها الأصلية في الخدمة

import { z } from "zod";
import { runAction } from "@/lib/action";
import { AppError } from "@/lib/errors";
import { can } from "@/lib/permissions";
import { offlineSnapshot, syncOffline } from "@/services/offline.service";

// أي صلاحية من شاشات الأوفلاين تكفي للقطة/المزامنة، وكل عملية
// جوه المزامنة بتتفحص بصلاحية شاشتها الأصلية في الخدمة
const OFFLINE_PERMISSIONS = [
  "sales.pos", "sales.create", "purchases.create",
  "salesReturns.create", "purchaseReturns.create",
  "products.view", "products.create",
  "customers.view", "customers.create",
  "suppliers.view", "suppliers.create",
];
const assertSeller = (user) => {
  if (!OFFLINE_PERMISSIONS.some((p) => can(user, p))) {
    throw new AppError("Forbidden");
  }
};

export async function offlineSnapshotAction() {
  return runAction(null, null, (_, user) => {
    assertSeller(user);
    return offlineSnapshot(user);
  });
}

const entrySchema = z.object({
  uuid: z.string().uuid(),
  kind: z.enum(["product", "customer", "supplier", "sale", "purchase", "saleReturn", "purchaseReturn"]),
  tempId: z.number().int().negative().nullish(),
  tempNumber: z.string().max(40).nullish(),
  deviceId: z.string().max(64).nullish(),
  localSeq: z.number().int().min(0).default(0),
  shiftId: z.number().int().positive().nullish(),
  userId: z.number().int().positive().nullish(),
  branchId: z.number().int().positive().nullish(),
  createdAt: z.string().max(40),
  payload: z.record(z.string(), z.unknown()),
});

export async function syncOfflineAction(input) {
  return runAction(
    z.object({ entries: z.array(entrySchema).min(1).max(200) }),
    input,
    (d, user) => {
      assertSeller(user);
      return syncOffline(d.entries, user);
    },
  );
}
