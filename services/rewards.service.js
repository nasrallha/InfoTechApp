import "server-only";
import { randomInt } from "crypto";
import { prisma } from "@/lib/prisma";
import { AppError } from "@/lib/errors";
import { assertModule, enabledModules } from "@/lib/modules";
import { round } from "@/lib/invoice-calc";
import { dayToDbDate, dbDateToDay, today } from "@/lib/dates";
import { addDays } from "@/lib/meal-plans";
import { GIFT_METHOD_TYPE } from "./payment-method.service";

// ============================================================
// الولاء والقسائم (وحدات cashback / coupons / giftCards) - ربطها بفاتورة البيع
// - الكوبون: خصم على الفاتورة بعد خصمها اليدوي (lib/invoice-calc: coupon)
// - الكاش باك: المصروف من الرصيد خصم (cashback)، والمكتسب نسبة من صافي الفاتورة
//   بنسبة المدفوع منها (الآجل مابيكسبش)، وبيتفعّل / بينتهي حسب الإعدادات
// - كرت الهدية: طريقة دفع مخفية «كرت هدية» بيضيفها السيرفر من كود الكرت
// - الحذف والتعديل: كل حاجة بترجع زي ما كانت (releaseSaleRewards)
// - المرتجع: نصيبه من المكتسب بيتشال، ومن المصروف بيرجع رصيد، ومن الكرت بيرجع للكرت
// ============================================================

const n = (v) => (v == null ? 0 : Number(v));
const EPS = 0.0001;
const GIFT_METHOD_KEY = "GIFT_CARD";

// ------------------------------------------------------------
// الإعدادات
// ------------------------------------------------------------
export async function getRewardSettings(db = prisma) {
  const s = await db.systemSettings.findUnique({
    where: { id: 1 },
    select: {
      cashbackPercent: true,
      cashbackMinInvoice: true,
      cashbackActivationDays: true,
      cashbackExpiryDays: true,
      cashbackMaxUsePercent: true,
      cashbackFrom: true,
      cashbackTo: true,
      giftCardMonths: true,
      giftCardValidityUnit: true,
    },
  });
  return {
    cashback: {
      percent: n(s?.cashbackPercent),
      minInvoice: n(s?.cashbackMinInvoice),
      activationDays: s?.cashbackActivationDays ?? 0,
      expiryDays: s?.cashbackExpiryDays ?? 0,
      maxUsePercent: s?.cashbackMaxUsePercent == null ? 100 : n(s.cashbackMaxUsePercent),
      // فترة الاكتساب (يوم YYYY-MM-DD أو null = مفتوح)
      from: s?.cashbackFrom ? dbDateToDay(s.cashbackFrom) : null,
      to: s?.cashbackTo ? dbDateToDay(s.cashbackTo) : null,
    },
    // validity: المدة (0 = مابينتهيش)، unit: day | month
    giftCards: {
      validity: s?.giftCardMonths ?? 12,
      unit: s?.giftCardValidityUnit === "day" ? "day" : "month",
    },
  };
}

export async function saveCashbackSettings(d) {
  await assertModule("cashback");
  const data = {
    cashbackPercent: d.percent,
    cashbackMinInvoice: d.minInvoice,
    cashbackActivationDays: d.activationDays,
    cashbackExpiryDays: d.expiryDays,
    cashbackMaxUsePercent: d.maxUsePercent,
    cashbackFrom: d.from ? dayToDbDate(d.from) : null,
    cashbackTo: d.to ? dayToDbDate(d.to) : null,
  };
  await prisma.systemSettings.upsert({
    where: { id: 1 },
    create: { id: 1, ...data },
    update: data,
  });
  return getRewardSettings();
}

export async function saveGiftCardSettings(d) {
  await assertModule("giftCards");
  const data = { giftCardMonths: d.validity, giftCardValidityUnit: d.unit };
  await prisma.systemSettings.upsert({
    where: { id: 1 },
    create: { id: 1, ...data },
    update: data,
  });
  return getRewardSettings();
}

// تاريخ التفعيل والانتهاء لرصيد جديد
function creditDates(cb, day = today()) {
  const availableAt = addDays(day, Math.max(0, cb.activationDays));
  return {
    availableAt: dayToDbDate(availableAt),
    expiresAt:
      cb.expiryDays > 0 ? dayToDbDate(addDays(availableAt, cb.expiryDays)) : null,
  };
}

// ------------------------------------------------------------
// الكاش باك: الرصيد
// ------------------------------------------------------------
const availableWhere = (customerId, day = today()) => ({
  customerId,
  creditStatus: "active",
  remaining: { gt: 0 },
  availableAt: { lte: dayToDbDate(day) },
  OR: [{ expiresAt: null }, { expiresAt: { gte: dayToDbDate(day) } }],
});

// رصيد العميل: المتاح الآن + اللي لسه ماتفعّلش + أقرب انتهاء
export async function cashbackBalance(customerId, db = prisma) {
  const day = today();
  const rows = await db.cashbackCredit.findMany({
    where: {
      customerId,
      creditStatus: "active",
      remaining: { gt: 0 },
      OR: [{ expiresAt: null }, { expiresAt: { gte: dayToDbDate(day) } }],
    },
    select: { remaining: true, availableAt: true, expiresAt: true },
  });
  let available = 0;
  let pending = 0;
  let nextExpiry = null;
  for (const r of rows) {
    const from = dbDateToDay(r.availableAt);
    if (from <= day) {
      available += n(r.remaining);
      const exp = r.expiresAt ? dbDateToDay(r.expiresAt) : null;
      if (exp && (!nextExpiry || exp < nextExpiry.day))
        nextExpiry = { day: exp, amount: n(r.remaining) };
      else if (exp && nextExpiry && exp === nextExpiry.day)
        nextExpiry.amount += n(r.remaining);
    } else pending += n(r.remaining);
  }
  return {
    available: round(available, 2),
    pending: round(pending, 2),
    nextExpiry: nextExpiry
      ? { ...nextExpiry, amount: round(nextExpiry.amount, 2) }
      : null,
  };
}

// الصرف من الرصيد بالأقدم انتهاءً (اللي مالوش انتهاء في الآخر)
// extra: بيانات زيادة على الحركة (الخصم اليدوي: السبب ومين عمله)
export async function takeFromCredits(tx, customerId, saleId, amount, useKind, preferId = null, extra = {}) {
  let left = round(amount, 2);
  if (left <= 0) return 0;
  const credits = await tx.cashbackCredit.findMany({
    where:
      useKind === "use"
        ? availableWhere(customerId)
        : useKind === "adjust"
          ? // الخصم اليدوي: من الرصيد اللي لسه ساري (المتاح وقيد التفعيل)
            {
              customerId,
              creditStatus: "active",
              remaining: { gt: 0 },
              OR: [{ expiresAt: null }, { expiresAt: { gte: dayToDbDate(today()) } }],
            }
          : { customerId, creditStatus: "active", remaining: { gt: 0 } },
    orderBy: [{ expiresAt: "asc" }, { id: "asc" }],
    select: { id: true, remaining: true, expiresAt: true },
  });
  // MySQL بيرتب الـ null الأول: اللي مالوش انتهاء يتصرف في الآخر
  const list = [
    ...credits.filter((c) => c.id === preferId),
    ...credits.filter((c) => c.id !== preferId && c.expiresAt),
    ...credits.filter((c) => c.id !== preferId && !c.expiresAt),
  ];
  for (const c of list) {
    if (left <= 0) break;
    const take = round(Math.min(n(c.remaining), left), 2);
    if (take <= 0) continue;
    const { count } = await tx.cashbackCredit.updateMany({
      where: { id: c.id, creditStatus: "active", remaining: { gte: take } },
      data: { remaining: { decrement: take } },
    });
    if (!count) throw new AppError("CashbackChanged");
    await tx.cashbackUse.create({
      data: { creditId: c.id, saleId, useKind, amount: take, ...extra },
    });
    left = round(left - take, 2);
  }
  return round(amount - left, 2);
}

// المكتسب من فاتورة: نسبة من الصافي (بعد الخصومات ومن غير ضريبة) بنسبة المدفوع
// صافي سطور الفاتورة اللي بتكسب كاش باك (من غير أصناف الباقات)
export function cashbackNet(lines, noCashbackIds = [], decimals = 2) {
  const skip = new Set(noCashbackIds);
  return round(
    lines.filter((l) => !skip.has(l.productId)).reduce((s, l) => s + n(l.net), 0),
    decimals,
  );
}

// الفاتورة في فترة الاكتساب؟ (day: يوم الفاتورة)
export function cashbackInPeriod(cb, day) {
  return !(cb.from && day < cb.from) && !(cb.to && day > cb.to);
}

// netAmount: صافي الأصناف اللي بتكسب (من غير الباقات)، day: يوم الفاتورة
export function cashbackEarnedFor(cb, { customerId, netAmount, totalAmount, paidAmount, day }) {
  if (!customerId || !(cb.percent > 0)) return 0;
  if (!cashbackInPeriod(cb, day ?? today())) return 0;
  if (netAmount <= 0 || netAmount + EPS < cb.minInvoice) return 0;
  const paidRatio = totalAmount > 0 ? Math.min(1, paidAmount / totalAmount) : 0;
  return round((netAmount * paidRatio * cb.percent) / 100, 2);
}

// ------------------------------------------------------------
// كرت الهدية: طريقة الدفع المخفية (بتتعمل أول مرة)
// ------------------------------------------------------------
export async function giftMethodId() {
  const found = await prisma.paymentMethod.findFirst({
    where: { templateKey: GIFT_METHOD_KEY },
    select: { id: true, isActive: true },
  });
  if (found) {
    if (!found.isActive)
      await prisma.paymentMethod.update({
        where: { id: found.id },
        data: { isActive: true },
      });
    return found.id;
  }
  try {
    const m = await prisma.paymentMethod.create({
      data: {
        arName: "كرت هدية",
        enName: "Gift card",
        type: GIFT_METHOD_TYPE,
        templateKey: GIFT_METHOD_KEY,
        sortOrder: 998,
      },
      select: { id: true },
    });
    return m.id;
  } catch {
    // اتعملت في نفس اللحظة
    const again = await prisma.paymentMethod.findFirst({
      where: { templateKey: GIFT_METHOD_KEY },
      select: { id: true },
    });
    if (!again) throw new AppError("PaymentMethodNotFound");
    return again.id;
  }
}

// كود كرت جديد: 12 رقم (سهل في الكتابة والباركود)
export async function newGiftCode(db = prisma) {
  for (let i = 0; i < 10; i++) {
    let code = String(randomInt(1, 10));
    while (code.length < 12) code += String(randomInt(0, 10));
    const used = await db.giftCard.findUnique({ where: { code }, select: { id: true } });
    if (!used) return code;
  }
  throw new AppError("ValidationError");
}

// الكرت صالح للصرف؟ (extra: المصروف منه في الفاتورة اللي بتتعدل - بيرجع له)
export function giftCardProblem(card, amount, extra = 0, day = today()) {
  if (!card || card.cardStatus === "cancelled") return "GiftCardNotFound";
  if (card.expiresAt && dbDateToDay(card.expiresAt) < day) return "GiftCardExpired";
  if (n(card.remaining) + extra + EPS < amount) return "GiftCardInsufficient";
  return null;
}

// ------------------------------------------------------------
// الكوبون: صالح للفاتورة دي؟ (existing: الفاتورة اللي بتتعدل)
// ------------------------------------------------------------
export async function findCoupon(code, { customerId, existing = null, day = today() }, db = prisma) {
  const c = await db.coupon.findUnique({
    where: { code },
    select: {
      id: true,
      code: true,
      arName: true,
      enName: true,
      discountType: true,
      value: true,
      maxDiscount: true,
      minInvoice: true,
      startDate: true,
      endDate: true,
      maxUses: true,
      perCustomer: true,
      usedCount: true,
      isActive: true,
    },
  });
  if (!c) throw new AppError("CouponNotFound", null, { couponCode: "CouponNotFound" });
  // التعديل بنفس الكوبون: بيفضل زي ما هو (حتى لو انتهى أو اتوقف)
  const same = existing?.couponId === c.id;
  if (!same) {
    if (!c.isActive)
      throw new AppError("CouponInactive", null, { couponCode: "CouponInactive" });
    if (day < dbDateToDay(c.startDate) || day > dbDateToDay(c.endDate))
      throw new AppError("CouponExpired", null, { couponCode: "CouponExpired" });
    if (c.maxUses != null && c.usedCount >= c.maxUses)
      throw new AppError("CouponUsedUp", null, { couponCode: "CouponUsedUp" });
  }
  if (c.perCustomer != null) {
    if (!customerId)
      throw new AppError("CouponCustomerRequired", null, {
        couponCode: "CouponCustomerRequired",
      });
    const used = await db.sale.count({
      where: {
        couponId: c.id,
        customerId,
        type: "sale",
        ...(existing ? { id: { not: existing.id } } : {}),
      },
    });
    if (used >= c.perCustomer)
      throw new AppError("CouponCustomerUsed", null, {
        couponCode: "CouponCustomerUsed",
      });
  }
  return {
    id: c.id,
    code: c.code,
    arName: c.arName,
    enName: c.enName,
    discountType: c.discountType,
    value: n(c.value),
    maxDiscount: c.maxDiscount == null ? null : n(c.maxDiscount),
    minInvoice: c.minInvoice == null ? null : n(c.minInvoice),
  };
}

// ============================================================
// فاتورة البيع: التجهيز قبل الحساب (prepareSale)
// existing: { id, couponId } في التعديل
// ============================================================
// أصناف الباقات (وحدة mealPlans): مابتكسبش كاش باك ومابتندفعش بيه
export async function noCashbackProductIds(modules, db = prisma) {
  if (!modules.includes("cashback") || !modules.includes("mealPlans")) return [];
  const rows = await db.mealPlan.findMany({ select: { productId: true } });
  return rows.map((r) => r.productId);
}

export async function prepareRewards(data, { customerId, existing = null }) {
  const couponCode = data.couponCode || null;
  const cashbackUse = round(n(data.cashbackUse), 2);
  const giftCards = Array.isArray(data.giftCards) ? data.giftCards : [];
  const settings = await getRewardSettings();
  const modules = await enabledModules();
  const out = {
    settings,
    coupon: null,
    cashbackUse: 0,
    gifts: [],
    cashbackOn: modules.includes("cashback"),
    noCashbackIds: await noCashbackProductIds(modules),
  };

  // ---------- الكوبون ----------
  if (couponCode) {
    if (!modules.includes("coupons")) throw new AppError("ModuleDisabled");
    out.coupon = await findCoupon(couponCode, { customerId, existing });
  }

  // ---------- الصرف من الكاش باك ----------
  if (cashbackUse > 0) {
    if (!out.cashbackOn) throw new AppError("ModuleDisabled");
    if (!customerId) throw new AppError("CashbackCustomerRequired");
    const { available } = await cashbackBalance(customerId);
    // التعديل: المصروف في الفاتورة دي بيرجع للرصيد الأول
    const back = existing
      ? n(
          (
            await prisma.cashbackUse.aggregate({
              where: { saleId: existing.id, useKind: "use" },
              _sum: { amount: true },
            })
          )._sum.amount,
        )
      : 0;
    const max = round(available + back, 2);
    if (cashbackUse > max + EPS)
      throw new AppError("CashbackExceedsBalance", { available: max });
    out.cashbackUse = cashbackUse;
  }

  // ---------- كروت الهدايا ----------
  if (giftCards.length) {
    if (!modules.includes("giftCards")) throw new AppError("ModuleDisabled");
    const codes = giftCards.map((g) => g.code);
    if (new Set(codes).size !== codes.length) throw new AppError("GiftCardDuplicate");
    const cards = await prisma.giftCard.findMany({
      where: { code: { in: codes } },
      select: { id: true, code: true, remaining: true, cardStatus: true, expiresAt: true },
    });
    const byCode = new Map(cards.map((c) => [c.code, c]));
    const prevUse = existing
      ? new Map(
          (
            await prisma.giftCardUse.groupBy({
              by: ["giftCardId"],
              where: { saleId: existing.id },
              _sum: { amount: true },
            })
          ).map((u) => [u.giftCardId, n(u._sum.amount)]),
        )
      : new Map();
    for (const g of giftCards) {
      const card = byCode.get(g.code);
      const problem = giftCardProblem(card, round(g.amount, 2), card ? prevUse.get(card.id) ?? 0 : 0);
      if (problem) throw new AppError(problem, { code: g.code });
      out.gifts.push({ giftCardId: card.id, code: card.code, amount: round(g.amount, 2) });
    }
  }
  return out;
}

// طرق دفع الفاتورة: الشاشة مينفعش تبعت «كرت هدية» بنفسها (السيرفر بس من الكود)
export async function assertNoGiftMethod(payments = []) {
  const ids = [...new Set(payments.map((p) => p.paymentMethodId))];
  if (!ids.length) return;
  const gift = await prisma.paymentMethod.count({
    where: { id: { in: ids }, type: GIFT_METHOD_TYPE },
  });
  if (gift) throw new AppError("PaymentMethodNotFound");
}

// صفوف الدفع بكروت الهدايا (رقم الكرت في المرجع)
export async function giftPaymentRows(gifts) {
  if (!gifts.length) return [];
  const methodId = await giftMethodId();
  return gifts.map((g) => ({ paymentMethodId: methodId, amount: g.amount, reference: g.code }));
}

// ============================================================
// بعد حفظ الفاتورة (جوه نفس العملية)
// r: ناتج prepareRewards + { couponDiscount, cashbackUsed, earned, spentBefore }
// ============================================================
export async function applySaleRewards(tx, { saleId, customerId, branchId, userId, r }) {
  // الكوبون: عدد الاستخدام (بالحد الأقصى)
  if (r.coupon) {
    const c = await tx.coupon.findUnique({
      where: { id: r.coupon.id },
      select: { maxUses: true },
    });
    const { count } = await tx.coupon.updateMany({
      where: {
        id: r.coupon.id,
        ...(c?.maxUses != null && !r.sameCoupon ? { usedCount: { lt: c.maxUses } } : {}),
      },
      data: { usedCount: { increment: 1 } },
    });
    if (!count) throw new AppError("CouponUsedUp", null, { couponCode: "CouponUsedUp" });
  }
  // الصرف من الكاش باك
  if (r.cashbackUsed > 0) {
    const taken = await takeFromCredits(tx, customerId, saleId, r.cashbackUsed, "use");
    if (taken + EPS < r.cashbackUsed) throw new AppError("CashbackChanged");
  }
  // كروت الهدايا
  for (const g of r.gifts) {
    const { count } = await tx.giftCard.updateMany({
      where: { id: g.giftCardId, cardStatus: { not: "cancelled" }, remaining: { gte: g.amount } },
      data: { remaining: { decrement: g.amount } },
    });
    if (!count) throw new AppError("GiftCardInsufficient", { code: g.code });
    await tx.giftCardUse.create({ data: { giftCardId: g.giftCardId, saleId, amount: g.amount } });
    await tx.giftCard.updateMany({
      where: { id: g.giftCardId, remaining: { lte: 0 } },
      data: { cardStatus: "used" },
    });
  }
  // المكتسب (التعديل: اللي اتصرف من المكتسب القديم بيتخصم منه)
  if (r.earned > 0) {
    const left = round(Math.max(0, r.earned - (r.spentBefore ?? 0)), 2);
    await tx.cashbackCredit.create({
      data: {
        customerId,
        branchId,
        creditKind: "sale",
        saleId,
        amount: r.earned,
        remaining: left,
        ...creditDates(r.settings.cashback),
        createdById: userId,
      },
    });
  }
}

// ============================================================
// حذف / تعديل الفاتورة: كل حاجة ترجع زي ما كانت
// بيرجع spent: اللي العميل صرفه من المكتسب بالفاتورة دي (يتخصم من المكتسب الجديد في التعديل)
// ============================================================
export async function releaseSaleRewards(tx, saleId) {
  const sale = await tx.sale.findUnique({
    where: { id: saleId },
    select: { couponId: true },
  });
  if (sale?.couponId)
    await tx.coupon.updateMany({
      where: { id: sale.couponId, usedCount: { gt: 0 } },
      data: { usedCount: { decrement: 1 } },
    });
  // المصروف من الكاش باك يرجع لأرصدته
  const uses = await tx.cashbackUse.findMany({
    where: { saleId, useKind: "use" },
    select: { id: true, creditId: true, amount: true },
  });
  for (const u of uses)
    await tx.cashbackCredit.update({
      where: { id: u.creditId },
      data: { remaining: { increment: u.amount } },
    });
  if (uses.length) await tx.cashbackUse.deleteMany({ where: { id: { in: uses.map((u) => u.id) } } });
  // المكتسب بالفاتورة: يتلغي (اللي اتصرف منه بيفضل مصروف)
  let spent = 0;
  const earned = await tx.cashbackCredit.findMany({
    where: { saleId, creditKind: "sale", creditStatus: "active" },
    select: { id: true, amount: true, remaining: true },
  });
  for (const c of earned) {
    spent += Math.max(0, n(c.amount) - n(c.remaining));
    await tx.cashbackCredit.update({
      where: { id: c.id },
      data: { creditStatus: "cancelled", remaining: 0 },
    });
  }
  // كروت الهدايا: المدفوع بيها يرجع للكرت
  const gifts = await tx.giftCardUse.findMany({
    where: { saleId },
    select: { id: true, giftCardId: true, amount: true },
  });
  // الكرت الموقوف يفضل موقوف (اتقفل ورصيده اترد يدوي): مابيرجعلوش حاجة
  for (const g of gifts)
    await tx.giftCard.updateMany({
      where: { id: g.giftCardId, cardStatus: { not: "cancelled" } },
      data: { remaining: { increment: g.amount }, cardStatus: "active" },
    });
  if (gifts.length) await tx.giftCardUse.deleteMany({ where: { id: { in: gifts.map((g) => g.id) } } });
  return { spent: round(spent, 2) };
}

// ============================================================
// مرتجع المبيعات
// ============================================================
// نصيب كروت الهدايا من المرتجع (بيرجع للكرت مش فلوس): بنسبة إجمالي المرتجع
// بيرجع [{ giftCardId, code, amount }]
export async function giftReturnPlan(db, original, returnTotal, decimals = 2) {
  // الكرت الموقوف (ملغى) مابيرجعلوش: نصيبه بيرجع للعميل بالطرق العادية
  const uses = await db.giftCardUse.findMany({
    where: { saleId: original.id, amount: { gt: 0 }, giftCard: { cardStatus: { not: "cancelled" } } },
    orderBy: { id: "asc" },
    select: { giftCardId: true, amount: true, giftCard: { select: { code: true } } },
  });
  if (!uses.length || !(n(original.totalAmount) > 0)) return [];
  // اللي رجع للكروت في مرتجعات قبل كده
  const returnIds = (
    await db.sale.findMany({ where: { returnOfId: original.id }, select: { id: true } })
  ).map((r) => r.id);
  const before = returnIds.length
    ? await db.giftCardUse.groupBy({
        by: ["giftCardId"],
        where: { saleId: { in: returnIds } },
        _sum: { amount: true },
      })
    : [];
  const back = new Map(before.map((b) => [b.giftCardId, -n(b._sum.amount)]));
  const paid = uses.reduce((s, u) => s + n(u.amount), 0);
  let left = round(
    Math.min(returnTotal, (paid * returnTotal) / n(original.totalAmount)),
    decimals,
  );
  const plan = [];
  for (const u of uses) {
    if (left <= 0) break;
    const open = round(n(u.amount) - (back.get(u.giftCardId) ?? 0), decimals);
    const amount = round(Math.min(open, left), decimals);
    if (amount <= 0) continue;
    plan.push({ giftCardId: u.giftCardId, code: u.giftCard.code, amount });
    back.set(u.giftCardId, (back.get(u.giftCardId) ?? 0) + amount);
    left = round(left - amount, decimals);
  }
  return plan;
}

// بعد حفظ المرتجع: الكاش باك (المكتسب يتشال والمصروف يرجع) + الكروت
// ratio: صافي المرتجع ÷ صافي الفاتورة
export async function returnSaleRewards(tx, { original, returnId, ratio, gifts, branchId, userId }) {
  const settings = await getRewardSettings(tx);
  const r = Math.max(0, Math.min(1, ratio));
  if (original.customerId) {
    // المكتسب من الفاتورة: نصيب المرتجع يتشال (من رصيدها الأول، وبعدين من باقي الرصيد)
    const earned = round(n(original.cashbackEarned) * r, 2);
    if (earned > 0) {
      const credit = await tx.cashbackCredit.findFirst({
        where: { saleId: original.id, creditKind: "sale", creditStatus: "active" },
        select: { id: true },
      });
      await takeFromCredits(tx, original.customerId, returnId, earned, "reversal", credit?.id ?? null);
    }
    // المصروف من الكاش باك في الفاتورة: نصيب المرتجع يرجع رصيد
    const used = round(n(original.cashbackUsed) * r, 2);
    if (used > 0)
      await tx.cashbackCredit.create({
        data: {
          customerId: original.customerId,
          branchId,
          creditKind: "refund",
          saleId: returnId,
          amount: used,
          remaining: used,
          // الراجع متاح على طول
          ...creditDates({ ...settings.cashback, activationDays: 0 }),
          createdById: userId,
        },
      });
  }
  for (const g of gifts) {
    await tx.giftCard.update({
      where: { id: g.giftCardId },
      data: { remaining: { increment: g.amount }, cardStatus: "active" },
    });
    await tx.giftCardUse.create({
      data: { giftCardId: g.giftCardId, saleId: returnId, amount: -g.amount },
    });
  }
}

// حذف المرتجع: اللي اتشال يرجع، والراجع يتشال (لو العميل صرفه: ممنوع)
export async function releaseReturnRewards(tx, returnId) {
  const refunds = await tx.cashbackCredit.findMany({
    where: { saleId: returnId, creditKind: "refund", creditStatus: "active" },
    select: { id: true, amount: true, remaining: true },
  });
  if (refunds.some((c) => n(c.remaining) + EPS < n(c.amount)))
    throw new AppError("CashbackRefundUsed");
  if (refunds.length)
    await tx.cashbackCredit.updateMany({
      where: { id: { in: refunds.map((c) => c.id) } },
      data: { creditStatus: "cancelled", remaining: 0 },
    });
  const reversals = await tx.cashbackUse.findMany({
    where: { saleId: returnId, useKind: "reversal" },
    select: { id: true, creditId: true, amount: true },
  });
  for (const u of reversals)
    await tx.cashbackCredit.update({
      where: { id: u.creditId },
      data: { remaining: { increment: u.amount } },
    });
  if (reversals.length)
    await tx.cashbackUse.deleteMany({ where: { id: { in: reversals.map((u) => u.id) } } });
  const gifts = await tx.giftCardUse.findMany({
    where: { saleId: returnId },
    select: { id: true, giftCardId: true, amount: true },
  });
  for (const g of gifts) {
    const amount = -n(g.amount);
    const { count } = await tx.giftCard.updateMany({
      where: { id: g.giftCardId, remaining: { gte: amount } },
      data: { remaining: { decrement: amount } },
    });
    if (!count) throw new AppError("GiftCardRefundUsed");
    await tx.giftCard.updateMany({
      where: { id: g.giftCardId, remaining: { lte: 0 }, cardStatus: "active" },
      data: { cardStatus: "used" },
    });
  }
  if (gifts.length) await tx.giftCardUse.deleteMany({ where: { id: { in: gifts.map((g) => g.id) } } });
}
