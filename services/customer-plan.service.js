import "server-only";
import { prisma } from "@/lib/prisma";
import { AppError } from "@/lib/errors";
import { assertModule, hasModule } from "@/lib/modules";
import { runTx } from "@/lib/transaction";
import { round } from "@/lib/invoice-calc";
import { saveOnce } from "@/lib/idempotency";
import { dayOf, dayToDbDate, dbDateToDay, today } from "@/lib/dates";
import {
  addDays,
  ageOn,
  bmiOf,
  bucketCovers,
  daysBetween,
  expandCategories,
  lastUseDay,
  planState,
  suggestCalories,
} from "@/lib/meal-plans";
import { nextBranchNumber } from "./sequence.service";
import { getPlanSettings } from "./meal-plan.service";
import { nextDailyNo, orderFields } from "./restaurant-link.service";

// ============================================================
// الأكل الصحي والرجيم (وحدة mealPlans) - الاشتراكات والاستهلاك
// - سطر الباقة في فاتورة البيع ← اشتراك لكل وحدة (رصيد كل بند نسخة من الباقة)
// - الصرف: بالأقرب انتهاءً، وجوه الاشتراك البند الأدق الأول (أصناف ← أقسام ← أي صنف)
// - الصرف بيعمل إيصال استهلاك (PU) قيمته = الكمية × قيمة الوحدة (الإيراد المؤجل)
// - الاشتراك اللي اتصرف منه: فاتورته ماتتعدلش ولا تتحذف ولا ترجع
// ============================================================

const n = (v) => (v == null ? 0 : Number(v));
const ids = (v) => (Array.isArray(v) ? v.filter((x) => Number.isInteger(x)) : []);
const nm = (x) => ({ arName: x.arName, enName: x.enName });

// ------------------------------------------------------------
// البيع: سطور الباقات في الفاتورة (قبل الحفظ)
// rows: سطور الفاتورة المحسوبة [{ productId, qty, netAmount }]
// ------------------------------------------------------------
export async function preparePlanSales(rows, customerId) {
  const pids = [...new Set(rows.map((r) => r.productId))];
  if (!pids.length || !(await hasModule("mealPlans"))) return [];
  const plans = await prisma.mealPlan.findMany({
    where: { productId: { in: pids } },
    select: {
      id: true,
      productId: true,
      arName: true,
      enName: true,
      validDays: true,
      buckets: {
        orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
        select: {
          arName: true,
          enName: true,
          qty: true,
          categoryIds: true,
          productIds: true,
          sortOrder: true,
        },
      },
    },
  });
  if (!plans.length) return [];
  // الاشتراك لازم له عميل (مش نقدي)
  if (!customerId)
    throw new AppError("MealPlanCustomerRequired", null, {
      customerId: "MealPlanCustomerRequired",
    });
  const byProduct = new Map(plans.map((p) => [p.productId, p]));
  const out = [];
  for (const r of rows) {
    const p = byProduct.get(r.productId);
    if (!p) continue;
    const qty = n(r.qty);
    if (!Number.isInteger(qty)) throw new AppError("MealPlanQtyWhole", [nm(p)]);
    out.push({
      planId: p.id,
      count: qty,
      validDays: p.validDays,
      // صافي الوحدة من غير ضريبة (بعد الخصم)
      netValue: round(n(r.netAmount) / qty, 4),
      totalQty: p.buckets.reduce((s, b) => s + b.qty, 0),
      buckets: p.buckets,
    });
  }
  return out;
}

// بعد حفظ الفاتورة (جوه الـ transaction): اشتراك لكل وحدة من تاريخ الفاتورة
export async function attachPlans(tx, saleId, prepared, { date, customerId, branchId, userId }) {
  if (!prepared?.length) return;
  const start = dayOf(date);
  for (const p of prepared) {
    for (let k = 0; k < p.count; k++) {
      await tx.customerPlan.create({
        data: {
          planId: p.planId,
          customerId,
          saleId,
          branchId,
          startDate: dayToDbDate(start),
          // 30 يوم: من يوم البيع لآخر يوم (البيع + 29)
          endDate: dayToDbDate(addDays(start, p.validDays - 1)),
          netValue: p.netValue,
          totalQty: p.totalQty,
          unitValue: p.totalQty ? round(p.netValue / p.totalQty, 6) : 0,
          createdById: userId,
          balances: {
            create: p.buckets.map((b) => ({
              arName: b.arName,
              enName: b.enName,
              qty: b.qty,
              categoryIds: ids(b.categoryIds),
              productIds: ids(b.productIds),
              sortOrder: b.sortOrder,
            })),
          },
        },
      });
    }
  }
}

// تعديل / حذف فاتورة البيع: اشتراكاتها تتشال (ممنوع لو اتصرف منها)
export async function releaseSalePlans(tx, saleId) {
  const subs = await tx.customerPlan.findMany({
    where: { saleId },
    select: { id: true, _count: { select: { usageLines: true } } },
  });
  if (!subs.length) return;
  if (subs.some((s) => s._count.usageLines)) throw new AppError("MealPlanUsed");
  await tx.customerPlan.deleteMany({ where: { saleId } });
}

// مرتجع سطر باقة: اشتراكات مااتصرفش منها تتلغي (بعدد المرتجع)
// lines: [{ productId, qty }]
export async function returnSalePlans(tx, saleId, returnId, lines) {
  const pids = [...new Set(lines.map((l) => l.productId))];
  const plans = await tx.mealPlan.findMany({
    where: { productId: { in: pids } },
    select: { id: true, productId: true, arName: true, enName: true },
  });
  if (!plans.length) return;
  const byProduct = new Map(plans.map((p) => [p.productId, p]));
  for (const l of lines) {
    const p = byProduct.get(l.productId);
    if (!p) continue;
    const need = Math.ceil(n(l.qty) - 1e-9);
    const subs = await tx.customerPlan.findMany({
      where: { saleId, planId: p.id, planStatus: { not: "cancelled" } },
      orderBy: { id: "desc" },
      select: { id: true, _count: { select: { usageLines: true } } },
    });
    const unused = subs.filter((s) => !s._count.usageLines).slice(0, need);
    if (unused.length < need) throw new AppError("MealPlanUsed", [nm(p)]);
    await tx.customerPlan.updateMany({
      where: { id: { in: unused.map((s) => s.id) } },
      data: { planStatus: "cancelled", returnId },
    });
  }
}

// حذف المرتجع: الاشتراكات اللي اتلغت بيه ترجع شغالة
export async function restoreReturnPlans(tx, returnId) {
  await tx.customerPlan.updateMany({
    where: { returnId },
    data: { planStatus: "active", returnId: null },
  });
}

// ------------------------------------------------------------
// الاشتراكات اللي ينفع الصرف منها النهارده (بالأقرب انتهاءً)
// ------------------------------------------------------------
// البند الأدق الأول: أصناف محددة ← أقسام ← أي صنف
const specificity = (b) =>
  ids(b.productIds).length ? 0 : ids(b.categoryIds).length ? 1 : 2;

async function usableSubs(db, customerId, day, settings) {
  const rows = await db.customerPlan.findMany({
    where: {
      customerId,
      planStatus: "active",
      startDate: { lte: dayToDbDate(day) },
    },
    orderBy: [{ endDate: "asc" }, { id: "asc" }],
    select: {
      id: true,
      endDate: true,
      unitValue: true,
      plan: { select: { arName: true, enName: true } },
      balances: {
        orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
        select: {
          id: true,
          arName: true,
          enName: true,
          qty: true,
          used: true,
          categoryIds: true,
          productIds: true,
        },
      },
    },
  });
  return rows
    .map((s) => ({ ...s, endDay: dbDateToDay(s.endDate) }))
    .filter((s) => {
      const last = lastUseDay(s.endDay, settings);
      return (!last || last >= day) && s.balances.some((b) => b.used < b.qty);
    });
}

const categoryTree = (db = prisma) =>
  db.category.findMany({ select: { id: true, parentId: true } });

// ------------------------------------------------------------
// رصيد العميل في الكاشير + الممنوعات (التنبيه)
// ------------------------------------------------------------
export async function customerPlanSummary(customerId) {
  await assertModule("mealPlans");
  const day = today();
  const [settings, categories, health, frozen] = await Promise.all([
    getPlanSettings(),
    categoryTree(),
    prisma.customerHealth.findUnique({
      where: { customerId },
      select: {
        targetCalories: true,
        excludedProductIds: true,
        excludedCategoryIds: true,
        allergies: true,
      },
    }),
    prisma.customerPlan.count({ where: { customerId, planStatus: "frozen" } }),
  ]);
  const subs = await usableSubs(prisma, customerId, day, settings);
  return {
    plans: subs.map((s) => ({
      id: s.id,
      arName: s.plan.arName,
      enName: s.plan.enName,
      endDate: s.endDay,
      lastDay: lastUseDay(s.endDay, settings),
      balances: [...s.balances]
        .sort((a, b) => specificity(a) - specificity(b))
        .map((b) => ({
          id: b.id,
          arName: b.arName,
          enName: b.enName,
          qty: b.qty,
          used: b.used,
          remaining: b.qty - b.used,
          productIds: ids(b.productIds),
          categoryIds: [...expandCategories(ids(b.categoryIds), categories)],
        })),
    })),
    frozen,
    health: health
      ? {
          targetCalories: health.targetCalories,
          excludedProductIds: ids(health.excludedProductIds),
          excludedCategoryIds: [
            ...expandCategories(ids(health.excludedCategoryIds), categories),
          ],
          allergies: health.allergies,
        }
      : null,
  };
}

// ------------------------------------------------------------
// توزيع سطور الصرف على البنود (من غير حفظ)
// lines: [{ productId, qty, name?, note? }] ← [{ customerPlanId, balanceId, productId, qty, ... }]
// ------------------------------------------------------------
async function allocate(db, customerId, lines, day) {
  const settings = await getPlanSettings(db);
  const [subs, categories, products] = await Promise.all([
    usableSubs(db, customerId, day, settings),
    categoryTree(db),
    db.product.findMany({
      where: { id: { in: [...new Set(lines.map((l) => l.productId))] } },
      select: { id: true, arName: true, enName: true, categoryId: true, calories: true },
    }),
  ]);
  const productById = new Map(products.map((p) => [p.id, p]));
  // الرصيد المتاح لكل بند (بيقل مع كل سطر)
  const pools = subs.map((s) => ({
    id: s.id,
    unitValue: n(s.unitValue),
    balances: [...s.balances]
      .sort((a, b) => specificity(a) - specificity(b))
      .map((b) => ({
        ...b,
        productIds: ids(b.productIds),
        catSet: expandCategories(ids(b.categoryIds), categories),
        avail: b.qty - b.used,
      })),
  }));
  const out = [];
  for (const l of lines) {
    const p = productById.get(l.productId);
    if (!p) throw new AppError("ProductNotFound");
    let left = l.qty;
    for (const s of pools) {
      for (const b of s.balances) {
        if (left <= 0) break;
        if (b.avail <= 0 || !bucketCovers(b, p.id, p.categoryId)) continue;
        const take = Math.min(left, b.avail);
        b.avail -= take;
        left -= take;
        out.push({
          customerPlanId: s.id,
          balanceId: b.id,
          productId: p.id,
          arName: l.name || p.arName,
          enName: l.name || p.enName,
          note: l.note ?? null,
          qty: take,
          calories: p.calories != null ? p.calories * take : null,
          unitValue: s.unitValue,
        });
      }
      if (left <= 0) break;
    }
    if (left > 0) throw new AppError("MealPlanNoBalance", [nm(p)]);
  }
  return out;
}

// ------------------------------------------------------------
// الصرف (جوه الـ transaction): الرصيد يقل + إيصال الاستهلاك
// ------------------------------------------------------------
export async function consumePlan(
  tx,
  { customerId, lines, saleId = null, restaurantOrderId = null, branchId, user, requestId = null },
) {
  const alloc = await allocate(tx, customerId, lines, today());
  // الرصيد يقل بشرط إنه لسه مكفّي (صرف تاني في نفس اللحظة)
  for (const a of alloc) {
    const count = await tx.$executeRaw`UPDATE customer_plan_balances SET used = used + ${a.qty} WHERE id = ${a.balanceId} AND used + ${a.qty} <= qty`;
    if (!count) throw new AppError("MealPlanBalanceChanged");
  }
  // القيمة: الكمية × قيمة الوحدة، والاشتراك اللي رصيده خلص: آخر سطر ياخد الباقي بالظبط
  const values = alloc.map((a) => round(a.qty * a.unitValue, 4));
  for (const subId of [...new Set(alloc.map((a) => a.customerPlanId))]) {
    const sub = await tx.customerPlan.findUnique({
      where: { id: subId },
      select: { netValue: true, totalQty: true, balances: { select: { used: true } } },
    });
    const usedAll = sub.balances.reduce((s, b) => s + b.used, 0);
    if (usedAll < sub.totalQty) continue;
    const before = await tx.planUsageLine.aggregate({
      where: { customerPlanId: subId, usage: { isCancelled: false } },
      _sum: { lineValue: true },
    });
    const mine = alloc.map((a, i) => (a.customerPlanId === subId ? i : -1)).filter((i) => i >= 0);
    const last = mine[mine.length - 1];
    const others = mine.slice(0, -1).reduce((s, i) => s + values[i], 0);
    values[last] = Math.max(0, round(n(sub.netValue) - n(before._sum.lineValue) - others, 4));
  }
  const { number, docCode } = await nextBranchNumber(tx, "planUsage", branchId);
  return tx.planUsage.create({
    data: {
      number,
      docCode,
      branchId,
      customerId,
      saleId,
      restaurantOrderId,
      requestId,
      createdById: user.id,
      lines: {
        create: alloc.map((a, i) => ({
          customerPlanId: a.customerPlanId,
          balanceId: a.balanceId,
          productId: a.productId,
          arName: a.arName,
          enName: a.enName,
          note: a.note,
          qty: a.qty,
          lineValue: values[i],
          calories: a.calories,
        })),
      },
    },
    select: { id: true, number: true, docCode: true },
  });
}

// فحص قبل الحفظ (برّه الـ transaction): رسالة واضحة بدل ما الفاتورة تفشل في النص
export async function assertPlanLines(customerId, lines) {
  if (!lines?.length) return;
  await assertModule("mealPlans");
  if (!customerId) throw new AppError("MealPlanCustomerRequired");
  await allocate(prisma, customerId, lines, today());
}

// الرصيد يرجع (جوه الـ transaction)
async function restoreUsage(tx, usageId) {
  const lines = await tx.planUsageLine.findMany({
    where: { usageId },
    select: { balanceId: true, qty: true },
  });
  for (const l of lines)
    await tx.$executeRaw`UPDATE customer_plan_balances SET used = GREATEST(0, used - ${l.qty}) WHERE id = ${l.balanceId}`;
}

// حذف فاتورة الإضافات: إيصال الاستهلاك اللي معاها يتمسح والرصيد يرجع
export async function releaseSaleUsages(tx, saleId) {
  const usages = await tx.planUsage.findMany({
    where: { saleId },
    select: { id: true, isCancelled: true },
  });
  for (const u of usages) {
    if (!u.isCancelled) await restoreUsage(tx, u.id);
    await tx.planUsage.delete({ where: { id: u.id } });
  }
}

// إلغاء إيصال استهلاك (الرصيد يرجع، والإيصال يفضل ملغي)
export async function cancelUsage(id, user) {
  await assertModule("mealPlans");
  return runTx(async (tx) => {
    const { count } = await tx.planUsage.updateMany({
      where: { id, isCancelled: false },
      data: { isCancelled: true },
    });
    if (!count) throw new AppError("MealPlanUsageNotFound");
    await restoreUsage(tx, id);
    return { id, by: user.id };
  });
}

// ------------------------------------------------------------
// الكاشير: كل السطور من الباقة ← إيصال استهلاك بس (من غير فاتورة)
// ------------------------------------------------------------
export async function planOnlyCheckout(d, user) {
  await assertModule("mealPlans");
  return saveOnce(
    "planUsage",
    d.requestId,
    user,
    { id: true, number: true, docCode: true },
    () =>
      runTx((tx) =>
        consumePlan(tx, {
          customerId: d.customerId,
          lines: d.lines,
          branchId: user.branch.id,
          user,
          requestId: d.requestId ?? null,
        }),
      ),
  );
}

// كاشير المطعم: الطلب كله من الباقة ← طلب (للمطبخ والتوصيل) + إيصال استهلاك
// order: بيانات الطلب (نوعه والعميل والعنوان والسطور) | planLines: سطور الصرف
export async function restaurantPlanCheckout(order, planLines, user) {
  await assertModule("mealPlans");
  return saveOnce(
    "planUsage",
    order.requestId,
    user,
    { id: true, number: true, docCode: true, restaurantOrderId: true },
    () =>
      runTx(async (tx) => {
        const data = {
          ...orderFields(order),
          status: "paid",
          orderLines: order.lines,
          total: 0,
          saleId: null,
        };
        let orderId = order.orderId ?? null;
        if (orderId) {
          const { count } = await tx.restaurantOrder.updateMany({
            where: { id: orderId, status: "open", branchId: user.branch.id },
            data,
          });
          if (!count) throw new AppError("RestaurantOrderNotOpen");
        } else {
          const no = await nextDailyNo(tx, user.branch.id);
          const created = await tx.restaurantOrder.create({
            data: { ...data, branchId: user.branch.id, ...no, createdById: user.id },
            select: { id: true },
          });
          orderId = created.id;
        }
        const usage = await consumePlan(tx, {
          customerId: order.customerId,
          lines: planLines,
          restaurantOrderId: orderId,
          branchId: user.branch.id,
          user,
          requestId: order.requestId ?? null,
        });
        return { ...usage, restaurantOrderId: orderId };
      }),
  );
}

// ------------------------------------------------------------
// إيصال الاستهلاك للطباعة: السطور + الرصيد الباقي بعده
// ------------------------------------------------------------
export async function usageForPrint(id) {
  const u = await prisma.planUsage.findUnique({
    where: { id },
    select: {
      id: true,
      number: true,
      docCode: true,
      branchId: true,
      usageDate: true,
      isCancelled: true,
      createdById: true,
      customer: { select: { id: true, code: true, arName: true, enName: true, phone: true } },
      lines: {
        orderBy: { id: "asc" },
        select: {
          arName: true,
          enName: true,
          note: true,
          qty: true,
          calories: true,
          customerPlanId: true,
          balance: { select: { arName: true, enName: true } },
        },
      },
    },
  });
  if (!u) return null;
  const subIds = [...new Set(u.lines.map((l) => l.customerPlanId))];
  const [branch, user, subs] = await Promise.all([
    prisma.branch.findUnique({
      where: { id: u.branchId },
      select: { arName: true, enName: true, logo: true },
    }),
    prisma.user.findUnique({
      where: { id: u.createdById },
      select: { arFullname: true, enFullname: true },
    }),
    prisma.customerPlan.findMany({
      where: { id: { in: subIds } },
      select: {
        id: true,
        endDate: true,
        plan: { select: { arName: true, enName: true } },
        balances: {
          orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
          select: { arName: true, enName: true, qty: true, used: true },
        },
      },
    }),
  ]);
  const calories = u.lines.reduce((s, l) => s + n(l.calories), 0);
  return {
    id: u.id,
    number: u.number,
    docCode: u.docCode,
    date: u.usageDate,
    isCancelled: u.isCancelled,
    branch,
    createdBy: user,
    customer: u.customer,
    lines: u.lines.map((l) => ({
      arName: l.arName,
      enName: l.enName,
      note: l.note,
      qty: l.qty,
      calories: l.calories,
      bucketAr: l.balance.arName,
      bucketEn: l.balance.enName,
    })),
    calories: calories || null,
    plans: subs.map((s) => ({
      id: s.id,
      arName: s.plan.arName,
      enName: s.plan.enName,
      endDate: dbDateToDay(s.endDate),
      balances: s.balances.map((b) => ({
        arName: b.arName,
        enName: b.enName,
        remaining: b.qty - b.used,
        qty: b.qty,
      })),
    })),
  };
}

// إيصال الاستهلاك اللي مع فاتورة الإضافات (طباعة الفاتورة: الاتنين في ورقة واحدة)
export async function usageForSale(saleId) {
  const u = await prisma.planUsage.findFirst({
    where: { saleId, isCancelled: false },
    select: { id: true },
  });
  return u ? usageForPrint(u.id) : null;
}

// ------------------------------------------------------------
// الاشتراكات (شاشة المشتركين) + الفلاتر
// ------------------------------------------------------------
const subSelect = {
  id: true,
  planId: true,
  startDate: true,
  endDate: true,
  planStatus: true,
  frozenAt: true,
  frozenDays: true,
  extendDays: true,
  netValue: true,
  totalQty: true,
  createdAt: true,
  plan: { select: { id: true, arName: true, enName: true } },
  customer: { select: { id: true, code: true, arName: true, enName: true, phone: true } },
  sale: { select: { id: true, number: true, docCode: true } },
  balances: {
    orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
    select: { id: true, arName: true, enName: true, qty: true, used: true },
  },
};

const toSub = (s, settings, day) => {
  const total = s.balances.reduce((a, b) => a + b.qty, 0);
  const used = s.balances.reduce((a, b) => a + b.used, 0);
  const base = {
    ...s,
    startDate: dbDateToDay(s.startDate),
    endDate: dbDateToDay(s.endDate),
    frozenAt: s.frozenAt ? dbDateToDay(s.frozenAt) : null,
    netValue: n(s.netValue),
    total,
    used,
    remaining: total - used,
  };
  const last = lastUseDay(base.endDate, settings);
  return {
    ...base,
    lastDay: last,
    daysLeft: last ? daysBetween(day, last) : null,
    state: planState(base, settings, day),
  };
};

export async function listSubscriptions(f) {
  await assertModule("mealPlans");
  const day = today();
  const settings = await getPlanSettings();
  const text = f.q.trim();
  const rows = await prisma.customerPlan.findMany({
    where: {
      ...(f.planId ? { planId: f.planId } : {}),
      ...(text
        ? {
            customer: {
              OR: [
                { arName: { contains: text } },
                { enName: { contains: text } },
                { phone: { contains: text } },
                ...(/^\d+$/.test(text) ? [{ code: Number(text) }] : []),
              ],
            },
          }
        : {}),
    },
    orderBy: [{ endDate: "asc" }, { id: "asc" }],
    take: 3000,
    select: subSelect,
  });
  const all = rows.map((s) => toSub(s, settings, day));
  const match = {
    all: () => true,
    active: (s) => s.state === "active",
    expiring: (s) => s.state === "active" && s.daysLeft != null && s.daysLeft <= f.days,
    low: (s) => s.state === "active" && s.remaining <= f.low,
    expired: (s) => s.state === "expired",
    frozen: (s) => s.state === "frozen",
    finished: (s) => s.state === "finished",
    upcoming: (s) => s.state === "upcoming",
    cancelled: (s) => s.state === "cancelled",
  };
  const counts = Object.fromEntries(
    Object.entries(match).map(([k, fn]) => [k, all.filter(fn).length]),
  );
  return { rows: all.filter(match[f.status]).slice(0, 1000), counts, settings };
}

// تجميد (السفر) / فك التجميد (النهاية تتمد بأيام التجميد) / تمديد
export async function subAction({ id, action, days, note }, user) {
  await assertModule("mealPlans");
  const day = today();
  return runTx(async (tx) => {
    const s = await tx.customerPlan.findUnique({
      where: { id },
      select: { id: true, planStatus: true, frozenAt: true, endDate: true, balances: { select: { qty: true, used: true } } },
    });
    if (!s || s.planStatus === "cancelled") throw new AppError("MealPlanNotFound");
    const end = dbDateToDay(s.endDate);
    let data;
    let logDays = null;
    if (action === "freeze") {
      if (s.planStatus !== "active") throw new AppError("MealPlanNotActive");
      if (s.balances.every((b) => b.used >= b.qty)) throw new AppError("MealPlanFinished");
      data = { planStatus: "frozen", frozenAt: dayToDbDate(day) };
    } else if (action === "unfreeze") {
      if (s.planStatus !== "frozen") throw new AppError("MealPlanNotFrozen");
      logDays = Math.max(0, daysBetween(dbDateToDay(s.frozenAt), day));
      data = {
        planStatus: "active",
        frozenAt: null,
        endDate: dayToDbDate(addDays(end, logDays)),
        frozenDays: { increment: logDays },
      };
    } else {
      if (!days) throw new AppError("ValidationError", null, { days: "RequiredField" });
      logDays = days;
      data = {
        endDate: dayToDbDate(addDays(end, days)),
        extendDays: { increment: days },
      };
    }
    await tx.customerPlan.update({ where: { id }, data });
    await tx.customerPlanLog.create({
      data: { customerPlanId: id, logAction: action, days: logDays, note: note ?? null, createdById: user.id },
    });
    return { id };
  });
}

// ------------------------------------------------------------
// ملف العميل: الملف الصحي والوزن والاشتراكات وكشف الحساب (الشراء والصرف والتجميد)
// ------------------------------------------------------------
export async function customerProfile({ customerId, from, to }) {
  await assertModule("mealPlans");
  const day = today();
  const [customer, settings, health, weights, subs, usages] = await Promise.all([
    prisma.customer.findUnique({
      where: { id: customerId },
      select: { id: true, code: true, arName: true, enName: true, phone: true },
    }),
    getPlanSettings(),
    prisma.customerHealth.findUnique({ where: { customerId } }),
    prisma.customerWeight.findMany({
      where: { customerId },
      orderBy: [{ weighDate: "asc" }, { id: "asc" }],
      select: { id: true, weighDate: true, weightKg: true, bodyFat: true, waistCm: true, note: true },
    }),
    prisma.customerPlan.findMany({
      where: { customerId },
      orderBy: { id: "desc" },
      select: {
        ...subSelect,
        logs: {
          orderBy: { id: "asc" },
          select: { id: true, logAction: true, days: true, note: true, createdAt: true },
        },
      },
    }),
    prisma.planUsage.findMany({
      where: {
        customerId,
        ...(from || to
          ? {
              usageDate: {
                ...(from ? { gte: new Date(`${from}T00:00:00+03:00`) } : {}),
                ...(to ? { lte: new Date(`${to}T23:59:59.999+03:00`) } : {}),
              },
            }
          : {}),
      },
      orderBy: { id: "desc" },
      take: 500,
      select: {
        id: true,
        number: true,
        docCode: true,
        usageDate: true,
        isCancelled: true,
        sale: { select: { id: true, number: true, docCode: true } },
        lines: {
          orderBy: { id: "asc" },
          select: {
            arName: true,
            enName: true,
            qty: true,
            calories: true,
            customerPlanId: true,
            balance: { select: { arName: true, enName: true } },
          },
        },
      },
    }),
  ]);
  if (!customer) throw new AppError("CustomerNotFound");
  const w = weights.map((x) => ({
    ...x,
    weighDate: dbDateToDay(x.weighDate),
    weightKg: n(x.weightKg),
    bodyFat: x.bodyFat == null ? null : n(x.bodyFat),
    waistCm: x.waistCm == null ? null : n(x.waistCm),
  }));
  const latest = w[w.length - 1] ?? null;
  const h = health
    ? {
        gender: health.gender,
        birthDate: health.birthDate ? dbDateToDay(health.birthDate) : null,
        heightCm: health.heightCm == null ? null : n(health.heightCm),
        goal: health.goal,
        activityLevel: health.activityLevel,
        targetCalories: health.targetCalories,
        excludedProductIds: ids(health.excludedProductIds),
        excludedCategoryIds: ids(health.excludedCategoryIds),
        allergies: health.allergies,
        notes: health.notes,
      }
    : null;
  const age = h?.birthDate ? ageOn(h.birthDate, day) : null;
  const suggested = h
    ? suggestCalories({
        gender: h.gender,
        age,
        heightCm: h.heightCm,
        weightKg: latest?.weightKg,
        activityLevel: h.activityLevel,
        goal: h.goal,
      })
    : null;
  // أسماء الأصناف الممنوعة (للعرض في الاختيار)
  const excludedProducts = h?.excludedProductIds.length
    ? await prisma.product.findMany({
        where: { id: { in: h.excludedProductIds } },
        select: { id: true, code: true, arName: true, enName: true },
      })
    : [];
  return {
    customer,
    settings,
    health: h,
    excludedProducts,
    stats: {
      age,
      latestWeight: latest?.weightKg ?? null,
      firstWeight: w[0]?.weightKg ?? null,
      bmi: bmiOf(latest?.weightKg, h?.heightCm),
      suggestedCalories: suggested,
      targetCalories: h?.targetCalories ?? suggested,
    },
    weights: w,
    subscriptions: subs.map((s) => ({
      ...toSub(s, settings, day),
      logs: s.logs,
    })),
    usages: usages.map((u) => ({
      ...u,
      calories: u.lines.reduce((s, l) => s + n(l.calories), 0) || null,
    })),
  };
}
