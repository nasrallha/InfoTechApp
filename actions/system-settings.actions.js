"use server";

// البوابة بين شاشة الإعدادات العامة والسيرفر

import { runAction } from "@/lib/action";
import { systemSettingsSchema } from "@/validations/system-settings.schema";
import { saveSystemSettings } from "@/services/system-settings.service";
import { z } from "zod";
import { AppError } from "@/lib/errors";
import { prisma } from "@/lib/prisma";
import { multiTenant } from "@/lib/tenant";
import { MODULE_CATALOG } from "@/lib/module-catalog";

export async function saveSystemSettingsAction(input) {
  return runAction(systemSettingsSchema, input, (d) => saveSystemSettings(d), {
    permission: "systemSettings.update",
    refresh: true,
  });
}

// ------------------------------------------------------------
// وحدات النشاط (وضع القاعدة الواحدة بس - من غير لوحة التحكم)
// مدير النظام / المالك يفعّل الوحدات (فواتير التصدير، المطعم ...) من إعدادات النظام
// (وضع الشركات: من اللوحة، والشاشة دي مش بتظهر)
// ------------------------------------------------------------
export async function saveEnabledModulesAction(input) {
  return runAction(z.array(z.string().max(40)).max(100), input, async (keys, user) => {
    if (multiTenant()) throw new AppError("Forbidden");
    if (!user.isSuper && !user.isOwner) throw new AppError("Forbidden");
    const known = new Set(MODULE_CATALOG.map((m) => m.key));
    const enabledModules = [...new Set(keys.filter((k) => known.has(k)))];
    await prisma.systemSettings.upsert({
      where: { id: 1 },
      create: { id: 1, enabledModules },
      update: { enabledModules },
    });
    return { enabledModules };
  }, { refresh: true });
}
