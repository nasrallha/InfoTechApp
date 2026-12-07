import "server-only";
import { prisma } from "@/lib/prisma";
import { assertModule } from "@/lib/modules";
import { round } from "@/lib/invoice-calc";
import { dayEnd, dayStart, dayToDbDate, dbDateToDay, today } from "@/lib/dates";
import { lastUseDay } from "@/lib/meal-plans";
import { getPlanSettings } from "./meal-plan.service";

// ============================================================
// الأكل الصحي (وحدة mealPlans) - التقارير
// - تقرير الباقات: المباع وقيمته والمصروف منها في الفترة والمشتركين الشغالين
// - الإيراد المؤجل (تقرير إداري) في يوم معيّن:
//   صافي الباقات المباعة - قيمة المصروف - المنتهي اللي رصيده اتحقق إيراد
//   (الباقة اللي صلاحيتها خلصت ولسه فيها رصيد: الباقي إيراد محقق)
// ============================================================

const n = (v) => (v == null ? 0 : Number(v));

export async function packagesReport({ from, to }) {
  await assertModule("mealPlans");
  const day = today();
  const settings = await getPlanSettings();
  const [plans, sold, used, live] = await Promise.all([
    prisma.mealPlan.findMany({
      orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
      select: { id: true, arName: true, enName: true, isActive: true },
    }),
    prisma.customerPlan.groupBy({
      by: ["planId"],
      where: {
        planStatus: { not: "cancelled" },
        startDate: { gte: dayToDbDate(from), lte: dayToDbDate(to) },
      },
      _count: { _all: true },
      _sum: { netValue: true },
    }),
    prisma.planUsageLine.findMany({
      where: {
        usage: {
          isCancelled: false,
          usageDate: { gte: dayStart(from), lte: dayEnd(to) },
        },
      },
      select: { qty: true, lineValue: true, customerPlan: { select: { planId: true } } },
    }),
    // المشتركين الشغالين دلوقتي (رصيد وصلاحية)
    prisma.customerPlan.findMany({
      where: { planStatus: { in: ["active", "frozen"] } },
      select: {
        planId: true,
        planStatus: true,
        endDate: true,
        balances: { select: { qty: true, used: true } },
      },
    }),
  ]);
  const soldBy = new Map(sold.map((s) => [s.planId, s]));
  const usedBy = new Map();
  for (const l of used) {
    const k = l.customerPlan.planId;
    const cur = usedBy.get(k) ?? { qty: 0, value: 0 };
    cur.qty += l.qty;
    cur.value += n(l.lineValue);
    usedBy.set(k, cur);
  }
  const liveBy = new Map();
  for (const s of live) {
    const remaining = s.balances.reduce((a, b) => a + b.qty - b.used, 0);
    const last = lastUseDay(dbDateToDay(s.endDate), settings);
    if (remaining <= 0 || (s.planStatus === "active" && last && last < day)) continue;
    const cur = liveBy.get(s.planId) ?? { count: 0, remaining: 0 };
    cur.count += 1;
    cur.remaining += remaining;
    liveBy.set(s.planId, cur);
  }
  const rows = plans
    .map((p) => ({
      id: p.id,
      arName: p.arName,
      enName: p.enName,
      isActive: p.isActive,
      soldCount: soldBy.get(p.id)?._count._all ?? 0,
      soldValue: round(n(soldBy.get(p.id)?._sum.netValue), 2),
      usedQty: usedBy.get(p.id)?.qty ?? 0,
      usedValue: round(usedBy.get(p.id)?.value ?? 0, 2),
      liveCount: liveBy.get(p.id)?.count ?? 0,
      liveRemaining: liveBy.get(p.id)?.remaining ?? 0,
    }))
    .filter((r) => r.isActive || r.soldCount || r.usedQty || r.liveCount);
  const sum = (k) => round(rows.reduce((s, r) => s + r[k], 0), 2);
  return {
    rows,
    totals: {
      soldCount: sum("soldCount"),
      soldValue: sum("soldValue"),
      usedQty: sum("usedQty"),
      usedValue: sum("usedValue"),
      liveCount: sum("liveCount"),
      liveRemaining: sum("liveRemaining"),
    },
  };
}

// الإيراد المؤجل في نهاية يوم معيّن (لكل اشتراك + الإجماليات)
export async function deferredRevenue({ day, planId }) {
  await assertModule("mealPlans");
  const settings = await getPlanSettings();
  const subs = await prisma.customerPlan.findMany({
    where: {
      planStatus: { not: "cancelled" },
      startDate: { lte: dayToDbDate(day) },
      ...(planId ? { planId } : {}),
    },
    orderBy: [{ endDate: "asc" }, { id: "asc" }],
    select: {
      id: true,
      planStatus: true,
      startDate: true,
      endDate: true,
      netValue: true,
      totalQty: true,
      plan: { select: { id: true, arName: true, enName: true } },
      customer: { select: { id: true, code: true, arName: true, enName: true, phone: true } },
      sale: { select: { id: true, number: true, docCode: true } },
    },
  });
  const usage = subs.length
    ? await prisma.planUsageLine.groupBy({
        by: ["customerPlanId"],
        where: {
          customerPlanId: { in: subs.map((s) => s.id) },
          usage: { isCancelled: false, usageDate: { lte: dayEnd(day) } },
        },
        _sum: { qty: true, lineValue: true },
      })
    : [];
  const usedBy = new Map(usage.map((u) => [u.customerPlanId, u._sum]));
  const rows = subs.map((s) => {
    const net = n(s.netValue);
    const u = usedBy.get(s.id);
    const consumed = round(n(u?.lineValue), 2);
    const usedQty = n(u?.qty);
    const endDay = dbDateToDay(s.endDate);
    const last = lastUseDay(endDay, settings);
    // المجمّد مابيخلصش (النهاية بتتمد لما يتفك)
    const expired = s.planStatus !== "frozen" && last != null && last < day;
    const left = round(net - consumed, 2);
    const realized = expired ? left : 0;
    return {
      id: s.id,
      plan: s.plan,
      customer: s.customer,
      sale: s.sale,
      startDate: dbDateToDay(s.startDate),
      endDate: endDay,
      planStatus: s.planStatus,
      expired,
      netValue: round(net, 2),
      totalQty: s.totalQty,
      usedQty,
      consumed,
      realized,
      deferred: round(left - realized, 2),
    };
  });
  const sum = (k) => round(rows.reduce((s, r) => s + r[k], 0), 2);
  return {
    rows,
    totals: {
      netValue: sum("netValue"),
      consumed: sum("consumed"),
      realized: sum("realized"),
      deferred: sum("deferred"),
    },
    settings,
  };
}
