import "server-only";
import { prisma } from "@/lib/prisma";
import { normalizeCustomerDisplay } from "@/lib/customer-display";
import {
  getBranchSaleContext,
  saleProductSelect,
  toSaleProduct,
} from "./sale-catalog.service";

// ============================================================
// إعدادات شاشة الكاشير
// - showCatalog: عرض الأصناف بالأقسام والصور (الإيقاف ← وضع الباركود:
//   السلة بالعرض كله والبيع بالكود أو البحث بالاسم، زي السوبر ماركت)
// - quickIds: الأصناف السريعة (أصناف من غير باركود أو بتتباع كتير) بالترتيب
// ============================================================

export const MAX_QUICK_ITEMS = 24;

const cleanIds = (v) =>
  Array.isArray(v)
    ? [...new Set(v.map(Number))]
        .filter((x) => Number.isInteger(x) && x > 0)
        .slice(0, MAX_QUICK_ITEMS)
    : [];

export async function getPosSettings() {
  const s = await prisma.systemSettings.findUnique({
    where: { id: 1 },
    select: { posShowCatalog: true, posQuickItems: true, customerDisplay: true },
  });
  return {
    showCatalog: s?.posShowCatalog ?? true,
    quickIds: cleanIds(s?.posQuickItems),
    customerDisplay: normalizeCustomerDisplay(s?.customerDisplay),
  };
}

// شاشة الإعدادات: عرض الأصناف بس (الأصناف السريعة من الكاشير نفسه)
export async function getPosSettingsForm() {
  const s = await getPosSettings();
  return { showCatalog: s.showCatalog, customerDisplay: s.customerDisplay };
}

export async function savePosSettings({ showCatalog }) {
  await prisma.systemSettings.upsert({
    where: { id: 1 },
    create: { id: 1, posShowCatalog: showCatalog },
    update: { posShowCatalog: showCatalog },
  });
  return getPosSettingsForm();
}

// شاشة البيع: إعداد شاشة العميل بس (من غير إعدادات الكاشير)
export async function getCustomerDisplaySettings() {
  const s = await prisma.systemSettings.findUnique({
    where: { id: 1 },
    select: { customerDisplay: true },
  });
  return normalizeCustomerDisplay(s?.customerDisplay);
}

// شاشة العميل الخلفية الصغيرة (الإجمالي فقط): إعداد الشركة الافتراضي
export async function saveCustomerDisplay(settings) {
  const customerDisplay = normalizeCustomerDisplay(settings);
  await prisma.systemSettings.upsert({
    where: { id: 1 },
    create: { id: 1, customerDisplay },
    update: { customerDisplay },
  });
  return customerDisplay;
}

// من الكاشير نفسه: الأصناف السريعة بس ← ترجع بسعر ورصيد فرع المستخدم
export async function saveQuickItems(quickIds, user) {
  const ids = cleanIds(quickIds);
  const found = ids.length
    ? new Set(
        (
          await prisma.product.findMany({
            where: { id: { in: ids } },
            select: { id: true },
          })
        ).map((r) => r.id),
      )
    : new Set();
  const list = ids.filter((id) => found.has(id));
  await prisma.systemSettings.upsert({
    where: { id: 1 },
    create: { id: 1, posQuickItems: list },
    update: { posQuickItems: list },
  });
  return getPosQuickItems(user, list);
}

// الكاشير: الأصناف السريعة بسعر ورصيد فرع المستخدم (النشطة والمتاحة في الفرع بس)
export async function getPosQuickItems(user, quickIds) {
  if (!quickIds.length) return [];
  const ctx = await getBranchSaleContext(user.branch.id);
  const where = { id: { in: quickIds }, isActive: true };
  const rows = await prisma.product.findMany({
    where: ctx.available?.OR ? { AND: [where, ctx.available] } : where,
    select: saleProductSelect(ctx),
  });
  const byId = new Map(rows.map((p) => [p.id, toSaleProduct(p)]));
  return quickIds.map((id) => byId.get(id)).filter(Boolean);
}
