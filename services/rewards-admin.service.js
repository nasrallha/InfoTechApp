import "server-only";
import { prisma } from "@/lib/prisma";
import { AppError } from "@/lib/errors";
import { assertModule } from "@/lib/modules";
import { runTx } from "@/lib/transaction";
import { round } from "@/lib/invoice-calc";
import { dayToDbDate, dbDateToDay, today } from "@/lib/dates";
import { saleDocNo } from "@/lib/doc-number";
import { giftCardExpiry } from "@/lib/gift-cards";
import { createVoucher, deleteVoucher } from "./voucher.service";
import {
  cashbackBalance,
  findCoupon,
  getRewardSettings,
  giftCardProblem,
  newGiftCode,
  takeFromCredits,
} from "./rewards.service";

// ============================================================
// الولاء والقسائم - الشاشات: الكوبونات وكروت الهدايا وأرصدة الكاش باك والتقرير
// ============================================================

const n = (v) => (v == null ? 0 : Number(v));
const PAGE = 50;
const saleRef = (s) =>
  s ? { id: s.id, type: s.type, docNo: saleDocNo(s.type, s.number, s.docCode) } : null;
const saleSelect = { id: true, type: true, number: true, docCode: true, date: true };

// ------------------------------------------------------------
// الكوبونات
// ------------------------------------------------------------
const couponOut = (c) => ({
  ...c,
  value: n(c.value),
  maxDiscount: c.maxDiscount == null ? null : n(c.maxDiscount),
  minInvoice: c.minInvoice == null ? null : n(c.minInvoice),
  startDate: dbDateToDay(c.startDate),
  endDate: dbDateToDay(c.endDate),
});

export async function listCoupons() {
  await assertModule("coupons");
  const rows = await prisma.coupon.findMany({
    orderBy: [{ isActive: "desc" }, { endDate: "desc" }, { id: "desc" }],
    take: 1000,
  });
  // إجمالي خصم كل كوبون (الفواتير اللي لسه موجودة)
  const sums = rows.length
    ? await prisma.sale.groupBy({
        by: ["couponId"],
        where: { couponId: { in: rows.map((c) => c.id) }, type: "sale" },
        _sum: { couponDiscount: true },
      })
    : [];
  const byId = new Map(sums.map((s) => [s.couponId, n(s._sum.couponDiscount)]));
  return rows.map((c) => ({ ...couponOut(c), totalDiscount: round(byId.get(c.id) ?? 0, 2) }));
}

export async function saveCoupon({ id, ...d }, user) {
  await assertModule("coupons");
  const data = {
    ...d,
    startDate: dayToDbDate(d.startDate),
    endDate: dayToDbDate(d.endDate),
  };
  try {
    if (id) {
      const found = await prisma.coupon.findUnique({ where: { id }, select: { id: true } });
      if (!found) throw new AppError("CouponNotFound");
      return couponOut(await prisma.coupon.update({ where: { id }, data }));
    }
    return couponOut(
      await prisma.coupon.create({ data: { ...data, createdById: user.id } }),
    );
  } catch (e) {
    if (e?.code === "P2002")
      throw new AppError("CouponCodeExists", null, { code: "CouponCodeExists" });
    throw e;
  }
}

export async function toggleCoupon({ id, isActive }) {
  await assertModule("coupons");
  await prisma.coupon.update({ where: { id }, data: { isActive } });
  return { id, isActive };
}

// الحذف: الكوبون اللي اتستخدم يتوقف بس (الفواتير مربوطة بيه)
export async function deleteCoupon(id) {
  await assertModule("coupons");
  const used = await prisma.sale.count({ where: { couponId: id } });
  if (used) throw new AppError("CouponInUse");
  await prisma.coupon.delete({ where: { id } });
  return { deleted: 1 };
}

// فواتير الكوبون
export async function couponSales(id) {
  await assertModule("coupons");
  const rows = await prisma.sale.findMany({
    where: { couponId: id, type: "sale" },
    orderBy: { id: "desc" },
    take: 300,
    select: {
      ...saleSelect,
      customerArName: true,
      customerEnName: true,
      couponDiscount: true,
      totalAmount: true,
    },
  });
  return rows.map((s) => ({
    ...saleRef(s),
    date: s.date,
    customerArName: s.customerArName,
    customerEnName: s.customerEnName,
    discount: n(s.couponDiscount),
    total: n(s.totalAmount),
  }));
}

// فحص كوبون من الكاشير / الفاتورة (قبل الحفظ)
export async function checkCoupon({ code, customerId }) {
  await assertModule("coupons");
  return findCoupon(code, { customerId: customerId ?? null });
}

// ------------------------------------------------------------
// كروت الهدايا
// ------------------------------------------------------------
function cardState(c, day = today()) {
  if (c.cardStatus === "active" && c.expiresAt && dbDateToDay(c.expiresAt) < day)
    return "expired";
  return c.cardStatus;
}
const cardOut = (c) => ({
  ...c,
  amount: n(c.amount),
  remaining: n(c.remaining),
  expiresAt: c.expiresAt ? dbDateToDay(c.expiresAt) : null,
  state: cardState(c),
});

export async function listGiftCards({ q, status, page }) {
  await assertModule("giftCards");
  const day = dayToDbDate(today());
  const notExpired = { OR: [{ expiresAt: null }, { expiresAt: { gte: day } }] };
  const statusWhere =
    status === "all"
      ? {}
      : status === "expired"
        ? { cardStatus: "active", expiresAt: { lt: day } }
        : status === "active"
          ? { cardStatus: "active", ...notExpired }
          : { cardStatus: status };
  const where = {
    ...statusWhere,
    ...(q
      ? {
          AND: [
            {
              OR: [
                { code: { contains: q } },
                { buyerName: { contains: q } },
                { recipientName: { contains: q } },
              ],
            },
          ],
        }
      : {}),
  };
  const [total, rows, sums] = await Promise.all([
    prisma.giftCard.count({ where }),
    prisma.giftCard.findMany({
      where,
      orderBy: { id: "desc" },
      skip: (page - 1) * PAGE,
      take: PAGE,
      // عدد مرات الصرف: الحذف للي ما اتصرفش منه، والإيقاف للي اتصرف منه
      include: { _count: { select: { uses: true } } },
    }),
    prisma.giftCard.aggregate({ where, _sum: { amount: true, remaining: true } }),
  ]);
  return {
    rows: rows.map(({ _count, ...c }) => ({ ...cardOut(c), usesCount: _count.uses })),
    total,
    page,
    pageSize: PAGE,
    sums: { amount: n(sums._sum.amount), remaining: n(sums._sum.remaining) },
  };
}

export async function giftCardDetail(id) {
  await assertModule("giftCards");
  const c = await prisma.giftCard.findUnique({
    where: { id },
    include: { uses: { orderBy: { id: "desc" } } },
  });
  if (!c) throw new AppError("GiftCardNotFound");
  const sales = c.uses.length
    ? await prisma.sale.findMany({
        where: { id: { in: c.uses.map((u) => u.saleId) } },
        select: saleSelect,
      })
    : [];
  const saleById = new Map(sales.map((s) => [s.id, s]));
  const [voucher, branch] = await Promise.all([
    c.voucherId
      ? prisma.voucher.findUnique({
          where: { id: c.voucherId },
          select: { id: true, number: true, docCode: true },
        })
      : null,
    prisma.branch.findUnique({
      where: { id: c.branchId },
      select: { arName: true, enName: true, logo: true },
    }),
  ]);
  return {
    ...cardOut(c),
    voucher,
    branch,
    uses: c.uses.map((u) => ({
      id: u.id,
      amount: n(u.amount),
      createdAt: u.createdAt,
      sale: saleRef(saleById.get(u.saleId)),
    })),
  };
}

// الكاشير: رصيد كرت بالكود
export async function giftCardLookup(code) {
  await assertModule("giftCards");
  const c = await prisma.giftCard.findUnique({
    where: { code },
    select: { id: true, code: true, remaining: true, cardStatus: true, expiresAt: true },
  });
  const problem = giftCardProblem(c, 0.01);
  if (problem) throw new AppError(problem, { code });
  return {
    code: c.code,
    remaining: n(c.remaining),
    expiresAt: c.expiresAt ? dbDateToDay(c.expiresAt) : null,
  };
}

// بيع كرت: سند قبض بالمبلغ (إيراد مقدّم من غير ضريبة) + الكرت بكود جديد
export async function sellGiftCard(d, user) {
  await assertModule("giftCards");
  const amount = round(d.amount, 2);
  const customer = d.customerId
    ? await prisma.customer.findUnique({
        where: { id: d.customerId },
        select: { id: true, arName: true },
      })
    : null;
  if (d.customerId && !customer) throw new AppError("CustomerNotFound");
  if (d.expiresAt && d.expiresAt < today()) throw new AppError("ValidationError");
  const { giftCards: gs } = await getRewardSettings();
  const code = await newGiftCode();
  const buyer = d.buyerName || customer?.arName || null;
  const voucher = await createVoucher(
    {
      type: "receipt",
      partyType: "other",
      partyName: `كرت هدية ${code}${buyer ? ` - ${buyer}` : ""}`.slice(0, 255),
      paymentMethodId: d.paymentMethodId,
      amount,
      reference: d.reference ?? null,
      notes: d.notes ?? null,
      requestId: d.requestId ?? null,
    },
    user,
  );
  try {
    // الانتهاء: المكتوب في الشاشة، وإلا من الإعدادات (أيام / شهور)
    const day = d.expiresAt !== undefined ? d.expiresAt : giftCardExpiry(gs);
    const expiresAt = day ? dayToDbDate(day) : null;
    const card = await prisma.giftCard.create({
      data: {
        code,
        amount,
        remaining: amount,
        expiresAt,
        branchId: user.branch.id,
        customerId: customer?.id ?? null,
        buyerName: buyer,
        recipientName: d.recipientName ?? null,
        voucherId: voucher.id,
        notes: d.notes ?? null,
        createdById: user.id,
      },
      select: { id: true },
    });
    return giftCardDetail(card.id);
  } catch (e) {
    // الكرت ما اتعملش ← السند يتلغي
    await deleteVoucher(voucher.id, user).catch(() => {});
    throw e;
  }
}

// حذف كرت ما اتصرفش منه: الكرت وسند القبض بتاعه (كأنه ما اتباعش)
// - بصلاحية الكروت (مش صلاحية حذف السندات)
// - وردية السند اتقفلت ← ماينفعش (حساب الدرج اتقفل على المبلغ ده)
export async function deleteGiftCard(id) {
  await assertModule("giftCards");
  return runTx(async (tx) => {
    const c = await tx.giftCard.findUnique({
      where: { id },
      select: { id: true, voucherId: true, _count: { select: { uses: true } } },
    });
    if (!c) throw new AppError("GiftCardNotFound");
    if (c._count.uses) throw new AppError("GiftCardInUse");
    const v = c.voucherId
      ? await tx.voucher.findUnique({
          where: { id: c.voucherId },
          select: { id: true, shift: { select: { status: true } } },
        })
      : null;
    if (v?.shift && v.shift.status !== "open") throw new AppError("VoucherShiftClosed");
    await tx.giftCard.delete({ where: { id } });
    if (v) await tx.voucher.delete({ where: { id: v.id } });
    return { id };
  });
}

// إيقاف كرت اتصرف منه: الباقي فيه يتقفل (الفلوس بترجع للعميل يدوي)
export async function stopGiftCard(id) {
  await assertModule("giftCards");
  const c = await prisma.giftCard.findUnique({
    where: { id },
    select: { id: true, cardStatus: true, remaining: true },
  });
  if (!c || c.cardStatus === "cancelled") throw new AppError("GiftCardNotFound");
  if (!(n(c.remaining) > 0)) throw new AppError("GiftCardNoBalance");
  await prisma.giftCard.update({
    where: { id },
    data: { cardStatus: "cancelled", remaining: 0 },
  });
  return giftCardDetail(id);
}

// تعديل الكرت: تاريخ الانتهاء والعميل (القيمة مربوطة بسند القبض: ماتتعدلش)
export async function updateGiftCard({ id, expiresAt, customerId }) {
  await assertModule("giftCards");
  const c = await prisma.giftCard.findUnique({
    where: { id },
    select: { id: true, cardStatus: true, remaining: true },
  });
  if (!c || c.cardStatus === "cancelled") throw new AppError("GiftCardNotFound");
  const customer = customerId
    ? await prisma.customer.findUnique({
        where: { id: customerId },
        select: { id: true, arName: true },
      })
    : null;
  if (customerId && !customer) throw new AppError("CustomerNotFound");
  await prisma.giftCard.update({
    where: { id },
    data: {
      expiresAt: expiresAt ? dayToDbDate(expiresAt) : null,
      customerId: customer?.id ?? null,
      buyerName: customer?.arName ?? null,
      // كان مستخدم بالكامل وفضل كده، أو اتمدد بعد انتهائه ← حالته حسب رصيده
      cardStatus: n(c.remaining) > 0 ? "active" : c.cardStatus,
    },
  });
  return giftCardDetail(id);
}

// ------------------------------------------------------------
// الكاش باك: أرصدة العملاء
// ------------------------------------------------------------
export async function cashbackCustomers({ q, page }) {
  await assertModule("cashback");
  const day = dayToDbDate(today());
  const live = {
    creditStatus: "active",
    remaining: { gt: 0 },
    OR: [{ expiresAt: null }, { expiresAt: { gte: day } }],
    ...(q
      ? {
          customer: {
            OR: [
              { arName: { contains: q } },
              { enName: { contains: q } },
              { phone: { contains: q } },
              ...(/^\d+$/.test(q) ? [{ code: Number(q) }] : []),
            ],
          },
        }
      : {}),
  };
  const groups = await prisma.cashbackCredit.groupBy({
    by: ["customerId"],
    where: live,
    _sum: { remaining: true },
  });
  const pendingGroups = await prisma.cashbackCredit.groupBy({
    by: ["customerId"],
    where: { ...live, availableAt: { gt: day } },
    _sum: { remaining: true },
  });
  const pending = new Map(pendingGroups.map((g) => [g.customerId, n(g._sum.remaining)]));
  const all = groups
    .map((g) => ({
      customerId: g.customerId,
      total: round(n(g._sum.remaining), 2),
      pending: round(pending.get(g.customerId) ?? 0, 2),
    }))
    .map((r) => ({ ...r, available: round(r.total - r.pending, 2) }))
    .sort((a, b) => b.total - a.total);
  const slice = all.slice((page - 1) * PAGE, page * PAGE);
  const customers = slice.length
    ? await prisma.customer.findMany({
        where: { id: { in: slice.map((r) => r.customerId) } },
        select: { id: true, code: true, arName: true, enName: true, phone: true },
      })
    : [];
  const byId = new Map(customers.map((c) => [c.id, c]));
  return {
    rows: slice.map((r) => ({ ...r, customer: byId.get(r.customerId) ?? null })),
    total: all.length,
    page,
    pageSize: PAGE,
    sums: {
      available: round(all.reduce((s, r) => s + r.available, 0), 2),
      pending: round(all.reduce((s, r) => s + r.pending, 0), 2),
    },
  };
}

// كشف كاش باك العميل: الأرصدة (المكتسب / اليدوي / الراجع) والصرف منها
export async function customerCashback(customerId) {
  await assertModule("cashback");
  const [customer, credits, balance] = await Promise.all([
    prisma.customer.findUnique({
      where: { id: customerId },
      select: { id: true, code: true, arName: true, enName: true, phone: true },
    }),
    prisma.cashbackCredit.findMany({
      where: { customerId },
      orderBy: { id: "desc" },
      take: 300,
      include: { uses: { orderBy: { id: "asc" } } },
    }),
    cashbackBalance(customerId),
  ]);
  if (!customer) throw new AppError("CustomerNotFound");
  const saleIds = [
    ...new Set(
      credits.flatMap((c) => [c.saleId, ...c.uses.map((u) => u.saleId)]).filter(Boolean),
    ),
  ];
  const sales = saleIds.length
    ? await prisma.sale.findMany({ where: { id: { in: saleIds } }, select: saleSelect })
    : [];
  const saleById = new Map(sales.map((s) => [s.id, s]));
  const day = today();
  return {
    customer,
    balance,
    credits: credits.map((c) => {
      const expiresAt = c.expiresAt ? dbDateToDay(c.expiresAt) : null;
      const availableAt = dbDateToDay(c.availableAt);
      const state =
        c.creditStatus === "cancelled"
          ? "cancelled"
          : n(c.remaining) <= 0
            ? "used"
            : expiresAt && expiresAt < day
              ? "expired"
              : availableAt > day
                ? "pending"
                : "active";
      return {
        id: c.id,
        creditKind: c.creditKind,
        amount: n(c.amount),
        remaining: n(c.remaining),
        availableAt,
        expiresAt,
        state,
        notes: c.notes,
        createdAt: c.createdAt,
        sale: saleRef(saleById.get(c.saleId)),
        uses: c.uses.map((u) => ({
          id: u.id,
          useKind: u.useKind,
          notes: u.notes,
          amount: n(u.amount),
          createdAt: u.createdAt,
          sale: saleRef(saleById.get(u.saleId)),
        })),
      };
    }),
  };
}

// إضافة رصيد يدوي (تعويض / هدية) - متاح على طول وبينتهي حسب الإعدادات
export async function addManualCredit({ customerId, amount, notes }, user) {
  await assertModule("cashback");
  const exists = await prisma.customer.findUnique({ where: { id: customerId }, select: { id: true } });
  if (!exists) throw new AppError("CustomerNotFound");
  const { cashback: cb } = await getRewardSettings();
  const day = today();
  let expiresAt = null;
  if (cb.expiryDays > 0) {
    const t = new Date(`${day}T12:00:00Z`);
    t.setUTCDate(t.getUTCDate() + cb.expiryDays);
    expiresAt = dayToDbDate(t.toISOString().slice(0, 10));
  }
  await prisma.cashbackCredit.create({
    data: {
      customerId,
      branchId: user.branch.id,
      creditKind: "manual",
      amount: round(amount, 2),
      remaining: round(amount, 2),
      availableAt: dayToDbDate(day),
      expiresAt,
      notes: notes ?? null,
      createdById: user.id,
    },
  });
  return customerCashback(customerId);
}

// تعديل رصيد يدوي ما اتصرفش منه (المبلغ والملاحظة)
export async function updateManualCredit({ id, amount, notes }) {
  await assertModule("cashback");
  return runTx(async (tx) => {
    const c = await tx.cashbackCredit.findUnique({
      where: { id },
      select: { customerId: true, creditKind: true, creditStatus: true, amount: true, remaining: true },
    });
    if (!c || c.creditKind !== "manual" || c.creditStatus !== "active")
      throw new AppError("CashbackCreditNotFound");
    if (Math.abs(n(c.amount) - n(c.remaining)) > 0.001) throw new AppError("CashbackCreditUsed");
    const { count } = await tx.cashbackCredit.updateMany({
      where: { id, remaining: c.remaining },
      data: { amount: round(amount, 2), remaining: round(amount, 2), notes: notes ?? null },
    });
    if (!count) throw new AppError("CashbackChanged");
    return { customerId: c.customerId };
  });
}

// خصم يدوي من رصيد العميل (تصحيح): من الأقرب انتهاءً، وبيظهر في الحركات بسببه
export async function deductCashback({ customerId, amount, notes }, user) {
  await assertModule("cashback");
  return runTx(async (tx) => {
    const live = await tx.cashbackCredit.aggregate({
      where: {
        customerId,
        creditStatus: "active",
        remaining: { gt: 0 },
        OR: [{ expiresAt: null }, { expiresAt: { gte: dayToDbDate(today()) } }],
      },
      _sum: { remaining: true },
    });
    const available = round(n(live._sum.remaining), 2);
    if (round(amount, 2) > available + 0.001)
      throw new AppError("CashbackExceedsBalance", { available });
    await takeFromCredits(tx, customerId, null, amount, "adjust", null, {
      notes,
      createdById: user.id,
    });
    return { customerId };
  });
}

// إلغاء الباقي من رصيد يدوي (اللي اتصرف منه بيفضل مصروف)
export async function cancelManualCredit(id) {
  await assertModule("cashback");
  return runTx(async (tx) => {
    const c = await tx.cashbackCredit.findUnique({
      where: { id },
      select: { id: true, customerId: true, creditKind: true, creditStatus: true },
    });
    if (!c || c.creditKind !== "manual" || c.creditStatus !== "active")
      throw new AppError("CashbackCreditNotFound");
    await tx.cashbackCredit.update({
      where: { id },
      data: { creditStatus: "cancelled", remaining: 0 },
    });
    return { customerId: c.customerId };
  });
}
