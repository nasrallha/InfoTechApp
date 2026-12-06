import "server-only";
import { prisma } from "@/lib/prisma";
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
    select: { posShowCatalog: true, posQuickItems: true },
  });
  return {
    showCatalog: s?.posShowCatalog ?? true,
    quickIds: cleanIds(s?.posQuickItems),
  };
}

// شاشة الإعدادات: الإعدادات + أسماء الأصناف السريعة (الموقوف بيظهر عشان يتشال)
export async function getPosSettingsForm() {
  const s = await getPosSettings();
  const rows = s.quickIds.length
    ? await prisma.product.findMany({
        where: { id: { in: s.quickIds } },
        select: { id: true, code: true, arName: true, enName: true, isActive: true },
      })
    : [];
  const byId = new Map(rows.map((r) => [r.id, r]));
  return {
    showCatalog: s.showCatalog,
    quickItems: s.quickIds.map((id) => byId.get(id)).filter(Boolean),
  };
}

export async function savePosSettings({ showCatalog, quickIds }) {
  const ids = cleanIds(quickIds);
  // الأصناف الموجودة بس (رقم صنف اتمسح بيتشال)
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
  const data = {
    posShowCatalog: showCatalog,
    posQuickItems: ids.filter((id) => found.has(id)),
  };
  await prisma.systemSettings.upsert({
    where: { id: 1 },
    create: { id: 1, ...data },
    update: data,
  });
  return getPosSettingsForm();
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

// الشاشة: اختيار صنف سريع (بحث بالكود أو الاسم أو الباركود)
export async function searchQuickCandidates(q) {
  const s = q.trim();
  if (!s) return [];
  return prisma.product.findMany({
    where: {
      isActive: true,
      OR: [
        { code: { contains: s } },
        { arName: { contains: s } },
        { enName: { contains: s } },
        { productUnits: { some: { barcode: s } } },
      ],
    },
    orderBy: { arName: "asc" },
    take: 20,
    select: { id: true, code: true, arName: true, enName: true, isActive: true },
  });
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
