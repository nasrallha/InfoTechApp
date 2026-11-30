import "server-only";
import { cache } from "react";
import { getSubscription } from "./subscription";
import { AppError } from "./errors";
import { prisma } from "./prisma";

// ============================================================
// الوحدات المفعّلة للشركة الحالية
// - وضع الشركات: من نسخة الاشتراك (اللوحة بتكتبها حسب النشاط + استثناءات الشركة)
// - وضع القاعدة الواحدة: من إعدادات النظام (كارت «الوحدات») + ERP_MODULES (اختياري، مفصولة بفواصل)
// - غير كده: مفيش وحدات (البرنامج الأساسي بس)
// ============================================================
export async function enabledModules() {
  const sub = await getSubscription();
  if (sub) return Array.isArray(sub.modules) ? sub.modules : [];
  const fromEnv = (process.env.ERP_MODULES ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  const saved = await savedModules();
  return [...new Set([...fromEnv, ...saved])];
}

// الوحدات المفعّلة من إعدادات النظام (مرة واحدة لكل طلب)
// (القاعدة لسه متحدّثتش ← مفيش العمود: فاضية)
export const savedModules = cache(async () => {
  try {
    const s = await prisma.systemSettings.findUnique({
      where: { id: 1 },
      select: { enabledModules: true },
    });
    return Array.isArray(s?.enabledModules) ? s.enabledModules.filter((x) => typeof x === "string") : [];
  } catch {
    return [];
  }
});

export async function hasModule(key) {
  return (await enabledModules()).includes(key);
}

// للخدمات: العملية تخص وحدة مقفولة
export async function assertModule(key) {
  if (!(await hasModule(key))) throw new AppError("ModuleDisabled");
}
