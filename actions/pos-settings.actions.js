"use server";

// إعدادات شاشة الكاشير (عرض الأصناف + الأصناف السريعة)

import { z } from "zod";
import { runAction } from "@/lib/action";
import {
  MAX_QUICK_ITEMS,
  saveQuickItems,
  savePosSettings,
  searchQuickCandidates,
} from "@/services/pos-settings.service";

const posSettingsSchema = z.object({
  showCatalog: z.boolean(),
  quickIds: z.array(z.number().int().positive()).max(MAX_QUICK_ITEMS),
});

export async function savePosSettingsAction(input) {
  return runAction(posSettingsSchema, input, (d) => savePosSettings(d), {
    permission: "systemSettings.update",
    refresh: true,
  });
}

export async function searchQuickCandidatesAction(q) {
  return runAction(z.string().max(100), q, (s) => searchQuickCandidates(s), {
    permission: "systemSettings.update",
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
