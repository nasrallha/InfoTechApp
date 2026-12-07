import "server-only";
import { prisma } from "@/lib/prisma";
import { AppError } from "@/lib/errors";
import { assertModule } from "@/lib/modules";
import { productTax } from "@/lib/zatca-tax";
import { findOrCreate, nextProductCode } from "./product.service";
import { getSystemSettings } from "./system-settings.service";
import {
  getBranchSaleContext,
  saleProductSelect,
  toSaleProduct,
} from "./sale-catalog.service";

// ============================================================
// الأكل الصحي والرجيم (وحدة mealPlans) - الباقات والإعدادات
// - الباقة = صنف خدمة (قسم «الباقات») بيتعمل ويتحدث مع الباقة:
//   الاسم والسعر والضريبة منه، وبيتباع بفاتورة بيع / الكاشير عادي
// - البنود: عدد على أقسام و/أو أصناف (الاتنين فاضيين = أي صنف)
// - تعديل الباقة مايأثرش على الاشتراكات اللي اتباعت (رصيدها نسخة)
// ============================================================

const n = (v) => (v == null ? 0 : Number(v));
const ids = (v) => (Array.isArray(v) ? v.filter((x) => Number.isInteger(x)) : []);

// ------------------------------------------------------------
// الإعدادات: سياسة انتهاء الباقة
// ------------------------------------------------------------
export async function getPlanSettings(db = prisma) {
  const s = await db.systemSettings.findUnique({
    where: { id: 1 },
    select: { mealPlanExpiry: true, mealPlanGraceDays: true },
  });
  return {
    expiry: s?.mealPlanExpiry ?? "end",
    graceDays: s?.mealPlanGraceDays ?? 0,
  };
}

export async function savePlanSettings({ expiry, graceDays }) {
  await assertModule("mealPlans");
  const data = {
    mealPlanExpiry: expiry,
    mealPlanGraceDays: expiry === "grace" ? graceDays : 0,
  };
  await prisma.systemSettings.upsert({
    where: { id: 1 },
    create: { id: 1, ...data },
    update: data,
  });
  return getPlanSettings();
}

// ------------------------------------------------------------
// قائمة الباقات (شاشة الباقات)
// ------------------------------------------------------------
const planSelect = {
  id: true,
  arName: true,
  enName: true,
  validDays: true,
  isActive: true,
  sortOrder: true,
  notes: true,
  productId: true,
  product: {
    select: {
      code: true,
      price: true,
      taxRate: true,
      isPriceIncludeTax: true,
    },
  },
  buckets: {
    orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
    select: {
      id: true,
      arName: true,
      enName: true,
      qty: true,
      categoryIds: true,
      productIds: true,
    },
  },
};

const toPlan = (p, counts = new Map()) => ({
  id: p.id,
  arName: p.arName,
  enName: p.enName,
  validDays: p.validDays,
  isActive: p.isActive,
  notes: p.notes,
  productId: p.productId,
  code: p.product.code,
  price: n(p.product.price),
  taxRate: n(p.product.taxRate),
  priceIncludesTax: Boolean(p.product.isPriceIncludeTax),
  totalQty: p.buckets.reduce((s, b) => s + b.qty, 0),
  buckets: p.buckets.map((b) => ({
    ...b,
    categoryIds: ids(b.categoryIds),
    productIds: ids(b.productIds),
  })),
  subscriptions: counts.get(p.id) ?? 0,
});

export async function listPlans() {
  await assertModule("mealPlans");
  const [plans, groups] = await Promise.all([
    prisma.mealPlan.findMany({
      orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
      select: planSelect,
    }),
    prisma.customerPlan.groupBy({
      by: ["planId"],
      where: { planStatus: { not: "cancelled" } },
      _count: { _all: true },
    }),
  ]);
  const counts = new Map(groups.map((g) => [g.planId, g._count._all]));
  return plans.map((p) => toPlan(p, counts));
}

// أسماء الأقسام والأصناف المختارة في البنود (للعرض والاختيار)
export async function planPickData() {
  await assertModule("mealPlans");
  const plans = await prisma.mealPlanBucket.findMany({
    select: { productIds: true },
  });
  const pids = [...new Set(plans.flatMap((b) => ids(b.productIds)))];
  const [categories, products] = await Promise.all([
    prisma.category.findMany({
      orderBy: { id: "asc" },
      select: { id: true, arName: true, enName: true, parentId: true },
    }),
    pids.length
      ? prisma.product.findMany({
          where: { id: { in: pids } },
          select: { id: true, code: true, arName: true, enName: true },
        })
      : [],
  ]);
  return { categories, products };
}

// ------------------------------------------------------------
// حفظ الباقة (جديدة / تعديل) + صنفها
// ------------------------------------------------------------
async function planCategoryId() {
  return findOrCreate("category", "الباقات", "Packages");
}

export async function savePlan(d) {
  await assertModule("mealPlans");
  // الأصناف والأقسام المختارة لازم تكون موجودة
  const allPids = [...new Set(d.buckets.flatMap((b) => b.productIds))];
  const allCids = [...new Set(d.buckets.flatMap((b) => b.categoryIds))];
  const [pCount, cCount] = await Promise.all([
    allPids.length
      ? prisma.product.count({ where: { id: { in: allPids } } })
      : 0,
    allCids.length
      ? prisma.category.count({ where: { id: { in: allCids } } })
      : 0,
  ]);
  if (pCount !== allPids.length) throw new AppError("ProductNotFound");
  if (cCount !== allCids.length) throw new AppError("CategoryNotFound");

  const settings = await getSystemSettings();
  const taxRate = Number(settings.taxRate ?? 15);
  const buckets = d.buckets.map((b, i) => ({
    arName: b.arName,
    enName: b.enName,
    qty: b.qty,
    categoryIds: b.categoryIds,
    productIds: b.productIds,
    sortOrder: i,
  }));
  const productData = {
    arName: d.arName,
    enName: d.enName,
    price: d.price,
    isPriceIncludeTax: d.priceIncludesTax,
    isActive: d.isActive,
  };

  if (d.id) {
    const plan = await prisma.mealPlan.findUnique({
      where: { id: d.id },
      select: { id: true, productId: true },
    });
    if (!plan) throw new AppError("MealPlanNotFound");
    await prisma.$transaction([
      prisma.product.update({ where: { id: plan.productId }, data: productData }),
      prisma.mealPlanBucket.deleteMany({ where: { planId: plan.id } }),
      prisma.mealPlan.update({
        where: { id: plan.id },
        data: {
          arName: d.arName,
          enName: d.enName,
          validDays: d.validDays,
          isActive: d.isActive,
          notes: d.notes,
          buckets: { create: buckets },
        },
      }),
    ]);
    return { id: plan.id };
  }

  const [unitId, categoryId, code, last] = await Promise.all([
    findOrCreate("unit", "خدمة", "Service"),
    planCategoryId(),
    nextProductCode(),
    prisma.mealPlan.aggregate({ _max: { sortOrder: true } }),
  ]);
  const created = await prisma.mealPlan.create({
    data: {
      arName: d.arName,
      enName: d.enName,
      validDays: d.validDays,
      isActive: d.isActive,
      notes: d.notes,
      sortOrder: (last._max.sortOrder ?? 0) + 1,
      product: {
        create: {
          ...productData,
          code,
          categoryId,
          baseUnitId: unitId,
          isService: true,
          cost: 0,
          taxRate,
          ...productTax({ taxRate, taxCategory: taxRate > 0 ? "S" : "O" }),
        },
      },
      buckets: { create: buckets },
    },
    select: { id: true },
  });
  return { id: created.id };
}

// الحذف: الباقة اللي اتباعت مرة ماتتمسحش (توقف بس)
export async function deletePlan(id) {
  await assertModule("mealPlans");
  const plan = await prisma.mealPlan.findUnique({
    where: { id },
    select: { id: true, productId: true, _count: { select: { subscriptions: true } } },
  });
  if (!plan) throw new AppError("MealPlanNotFound");
  if (plan._count.subscriptions) throw new AppError("MealPlanHasSubscriptions");
  await prisma.mealPlan.delete({ where: { id } });
  // الصنف: يتمسح لو مالوش حركات، وإلا يتوقف
  try {
    await prisma.product.delete({ where: { id: plan.productId } });
  } catch {
    await prisma.product.update({
      where: { id: plan.productId },
      data: { isActive: false },
    });
  }
  return { deleted: 1 };
}

// ------------------------------------------------------------
// الباقات المتاحة للبيع من الكاشير (بشكل أصناف الكاشير)
// ------------------------------------------------------------
export async function plansForSale(user) {
  await assertModule("mealPlans");
  const ctx = await getBranchSaleContext(user.branch.id);
  const plans = await prisma.mealPlan.findMany({
    where: { isActive: true, product: { isActive: true } },
    orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
    select: {
      id: true,
      arName: true,
      enName: true,
      validDays: true,
      buckets: {
        orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
        select: { arName: true, enName: true, qty: true },
      },
      product: { select: saleProductSelect(ctx) },
    },
  });
  return plans.map((p) => ({
    id: p.id,
    arName: p.arName,
    enName: p.enName,
    validDays: p.validDays,
    buckets: p.buckets,
    product: toSaleProduct(p.product),
  }));
}
