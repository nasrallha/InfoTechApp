"use server";

// إعدادات شاشة الكاشير (عرض الأصناف) + الأصناف السريعة من الكاشير نفسه

import { z } from "zod";
import { runAction } from "@/lib/action";
import {
  MAX_QUICK_ITEMS,
  saveCustomerDisplay,
  saveQuickItems,
  savePosSettings,
} from "@/services/pos-settings.service";

const posSettingsSchema = z.object({ showCatalog: z.boolean() });

export async function savePosSettingsAction(input) {
  return runAction(posSettingsSchema, input, (d) => savePosSettings(d), {
    permission: "systemSettings.update",
    refresh: true,
  });
}

const customerDisplaySchema = z.object({
  enabled: z.boolean(),
  type: z.enum(["led8", "vfd"]),
  protocol: z.enum(["led8", "led8-plain", "epson", "cd5220", "plain"]),
  baud: z.union([z.literal(2400), z.literal(9600), z.literal(19200)]),
});

export async function saveCustomerDisplayAction(input) {
  return runAction(
    customerDisplaySchema,
    input,
    (d) => saveCustomerDisplay(d),
    { permission: "systemSettings.update", refresh: true },
  );
}

// الكاشير نفسه بيعدّل الأصناف السريعة (أي حد بيبيع من الكاشير)
export async function saveQuickItemsAction(ids) {
  return runAction(
    z.array(z.number().int().positive()).max(MAX_QUICK_ITEMS),
    ids,
    (list, user) => saveQuickItems(list, user),
    { permission: "sales.pos" },
  );
}
