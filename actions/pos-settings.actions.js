"use server";

// إعدادات شاشة الكاشير (عرض الأصناف) + الأصناف السريعة من الكاشير نفسه

import { z } from "zod";
import { runAction } from "@/lib/action";
import {
  MAX_QUICK_ITEMS,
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

// الكاشير نفسه بيعدّل الأصناف السريعة (أي حد بيبيع من الكاشير)
export async function saveQuickItemsAction(ids) {
  return runAction(
    z.array(z.number().int().positive()).max(MAX_QUICK_ITEMS),
    ids,
    (list, user) => saveQuickItems(list, user),
    { permission: "sales.pos" },
  );
}
