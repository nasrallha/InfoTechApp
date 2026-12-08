import "server-only";
import { prisma } from "@/lib/prisma";
import { Prisma } from "@/generated/prisma/client";
import { round } from "@/lib/invoice-calc";
import { dayEnd, dayStart, dayToDbDate, dbDateToDay, today } from "@/lib/dates";
import { saleDocNo } from "@/lib/doc-number";

// ============================================================
// تقرير الولاء (تبويب التقرير): جداول بفلاتر وصفحات من السيرفر
// - الكاش باك: كل الحركات في الفترة (مكتسب / يدوي / راجع بمرتجع / مستخدم / متشال بمرتجع / منتهي)
// - الكوبونات: ملخص لكل كوبون + فواتير الكوبونات
// - كروت الهدايا: الكروت المباعة في الفترة، أو حركة الصرف منها
// الفرع: المستخدم من غير «كل الفروع» بيشوف فرعه بس (بيتحدد في الـ action)
// ============================================================

const PAGE = 50;
const n = (v) => (v == null ? 0 : Number(v));
const docNo = (s) => (s?.number != null ? saleDocNo(s.type, s.number, s.docCode) : null);

// الحركات الموجبة (رصيد للعميل) والسالبة (خارج من رصيده)
export const CASHBACK_KINDS = ["earned", "manual", "refund", "used", "reversed", "deducted", "expired"];

// ------------------------------------------------------------
// الكاش باك: دفتر الحركات
// ------------------------------------------------------------
function cashbackLedgerSql({ from, to, branchId, customerId }) {
  const a = dayStart(from);
  const b = dayEnd(to);
  const d1 = dayToDbDate(from);
  const d2 = dayToDbDate(to);
  const now = dayToDbDate(today());
  const where = [
    branchId ? Prisma.sql`x.branchId = ${branchId}` : null,
    customerId ? Prisma.sql`x.customerId = ${customerId}` : null,
  ].filter(Boolean);
  return Prisma.sql`
    SELECT x.* FROM (
      SELECT c.id AS rid, 'c' AS src, c.createdAt AS at,
        CASE c.creditKind WHEN 'sale' THEN 'earned' WHEN 'manual' THEN 'manual' ELSE 'refund' END AS kind,
        c.customerId, c.branchId, c.saleId, c.amount AS amount, c.notes
      FROM cashback_credits c
      WHERE c.createdAt BETWEEN ${a} AND ${b} AND c.creditStatus <> 'cancelled'
      UNION ALL
      SELECT u.id, 'u', u.createdAt,
        CASE u.useKind WHEN 'use' THEN 'used' WHEN 'adjust' THEN 'deducted' ELSE 'reversed' END,
        cr.customerId, COALESCE(s.branchId, cr.branchId), u.saleId, -u.amount, u.notes
      FROM cashback_uses u
      JOIN cashback_credits cr ON cr.id = u.creditId
      LEFT JOIN sales s ON s.id = u.saleId
      WHERE u.createdAt BETWEEN ${a} AND ${b}
      UNION ALL
      SELECT c.id, 'e', c.expiresAt, 'expired', c.customerId, c.branchId, NULL, -c.remaining, NULL
      FROM cashback_credits c
      WHERE c.creditStatus = 'active' AND c.remaining > 0
        AND c.expiresAt BETWEEN ${d1} AND ${d2} AND c.expiresAt < ${now}
    ) x
    ${where.length ? Prisma.sql`WHERE ${Prisma.join(where, " AND ")}` : Prisma.empty}`;
}

export async function cashbackLedger({ from, to, branchId, customerId, kind, page = 1 }) {
  const base = cashbackLedgerSql({ from, to, branchId, customerId });
  const kindWhere = kind ? Prisma.sql`WHERE l.kind = ${kind}` : Prisma.empty;
  const [groups, countRow, rows, live] = await Promise.all([
    prisma.$queryRaw`
      SELECT l.kind, SUM(l.amount) AS total, COUNT(*) AS cnt FROM (${base}) l GROUP BY l.kind`,
    prisma.$queryRaw`SELECT COUNT(*) AS cnt FROM (${base}) l ${kindWhere}`,
    prisma.$queryRaw`
      SELECT l.*, cu.code AS custCode, cu.arName AS custAr, cu.enName AS custEn,
        br.arName AS brAr, br.enName AS brEn,
        s.type AS saleType, s.number AS saleNumber, s.docCode AS saleDocCode
      FROM (${base}) l
      LEFT JOIN customers cu ON cu.id = l.customerId
      LEFT JOIN branches br ON br.id = l.branchId
      LEFT JOIN sales s ON s.id = l.saleId
      ${kindWhere}
      ORDER BY l.at DESC, l.rid DESC
      LIMIT ${PAGE} OFFSET ${(page - 1) * PAGE}`,
    // الرصيد القائم حتى النهارده (متاح + قيد التفعيل) بنفس فلتر الفرع والعميل
    prisma.cashbackCredit.aggregate({
      where: {
        creditStatus: "active",
        remaining: { gt: 0 },
        OR: [{ expiresAt: null }, { expiresAt: { gte: dayToDbDate(today()) } }],
        ...(branchId ? { branchId } : {}),
        ...(customerId ? { customerId } : {}),
      },
      _sum: { remaining: true },
    }),
  ]);
  const sums = Object.fromEntries(
    CASHBACK_KINDS.map((k) => {
      const g = groups.find((x) => x.kind === k);
      return [k, { amount: round(Math.abs(n(g?.total)), 2), count: Number(g?.cnt ?? 0) }];
    }),
  );
  return {
    summary: { ...sums, outstanding: round(n(live._sum.remaining), 2) },
    total: Number(countRow[0]?.cnt ?? 0),
    page,
    pageSize: PAGE,
    rows: rows.map((r) => ({
      key: `${r.src}${r.rid}`,
      at: r.src === "e" ? dbDateToDay(r.at) : r.at,
      dateOnly: r.src === "e",
      kind: r.kind,
      amount: round(n(r.amount), 2),
      notes: r.notes,
      customer: r.customerId
        ? { id: r.customerId, code: r.custCode, arName: r.custAr, enName: r.custEn }
        : null,
      branch: r.brAr ? { arName: r.brAr, enName: r.brEn } : null,
      sale: r.saleId
        ? {
            id: r.saleId,
            type: r.saleType,
            docNo: docNo({ type: r.saleType, number: r.saleNumber, docCode: r.saleDocCode }),
          }
        : null,
    })),
  };
}

// ------------------------------------------------------------
// الكوبونات: ملخص لكل كوبون + فواتيرها (بالصفحات)
// ------------------------------------------------------------
export async function couponReport({ from, to, branchId, customerId, couponId, page = 1 }) {
  const base = {
    type: "sale",
    couponId: couponId ? couponId : { not: null },
    date: { gte: dayStart(from), lte: dayEnd(to) },
    ...(branchId ? { branchId } : {}),
    ...(customerId ? { customerId } : {}),
  };
  const [groups, total, rows] = await Promise.all([
    // ملخص كل الكوبونات (من غير فلتر الكوبون: القائمة كاملة للاختيار)
    prisma.sale.groupBy({
      by: ["couponId"],
      where: { ...base, couponId: { not: null } },
      _sum: { couponDiscount: true, totalAmount: true },
      _count: { _all: true },
    }),
    prisma.sale.count({ where: base }),
    prisma.sale.findMany({
      where: base,
      orderBy: [{ date: "desc" }, { id: "desc" }],
      skip: (page - 1) * PAGE,
      take: PAGE,
      select: {
        id: true,
        type: true,
        number: true,
        docCode: true,
        date: true,
        couponCode: true,
        couponDiscount: true,
        totalAmount: true,
        customerArName: true,
        customerEnName: true,
        customer: { select: { id: true, code: true, arName: true, enName: true } },
        branch: { select: { arName: true, enName: true } },
      },
    }),
  ]);
  const coupons = groups.length
    ? await prisma.coupon.findMany({
        where: { id: { in: groups.map((g) => g.couponId) } },
        select: { id: true, code: true, arName: true, enName: true, discountType: true, value: true },
      })
    : [];
  const byId = new Map(coupons.map((c) => [c.id, c]));
  const perCoupon = groups
    .map((g) => {
      const c = byId.get(g.couponId);
      return {
        id: g.couponId,
        code: c?.code ?? "-",
        arName: c?.arName ?? null,
        enName: c?.enName ?? null,
        discountType: c?.discountType ?? null,
        value: n(c?.value),
        count: g._count._all,
        discount: round(n(g._sum.couponDiscount), 2),
        sales: round(n(g._sum.totalAmount), 2),
      };
    })
    .sort((a, b) => b.discount - a.discount);
  // الأرقام: للكوبون المختار بس لو فيه فلتر
  const picked = couponId ? perCoupon.filter((c) => c.id === couponId) : perCoupon;
  return {
    summary: {
      count: picked.reduce((s, c) => s + c.count, 0),
      discount: round(picked.reduce((s, c) => s + c.discount, 0), 2),
      sales: round(picked.reduce((s, c) => s + c.sales, 0), 2),
    },
    perCoupon,
    total,
    page,
    pageSize: PAGE,
    rows: rows.map((s) => ({
      id: s.id,
      type: s.type,
      docNo: docNo(s),
      date: s.date,
      couponCode: s.couponCode,
      discount: n(s.couponDiscount),
      total: n(s.totalAmount),
      customer: s.customer ?? (s.customerArName ? { arName: s.customerArName, enName: s.customerEnName } : null),
      branch: s.branch,
    })),
  };
}

// كل الكوبونات (لفلتر الكوبون)
export async function couponOptions() {
  return prisma.coupon.findMany({
    orderBy: { id: "desc" },
    select: { id: true, code: true, arName: true, enName: true },
  });
}

// ------------------------------------------------------------
// كروت الهدايا: المباعة في الفترة، أو حركة الصرف منها
// ------------------------------------------------------------
function cardState(c, day) {
  if (c.cardStatus === "active" && c.expiresAt && dbDateToDay(c.expiresAt) < day) return "expired";
  return c.cardStatus;
}

export async function giftCardReport({ from, to, branchId, customerId, view, status, q, page = 1 }) {
  const day = today();
  const dbDay = dayToDbDate(day);
  const range = { gte: dayStart(from), lte: dayEnd(to) };
  const search = q
    ? {
        OR: [
          { code: { contains: q } },
          { buyerName: { contains: q } },
          { recipientName: { contains: q } },
        ],
      }
    : {};
  // ملخص الفترة (بالفرع) + الرصيد القائم حتى النهارده
  const branchCard = branchId ? { branchId } : {};
  const [sold, redeemed, outstanding] = await Promise.all([
    prisma.giftCard.aggregate({
      where: { createdAt: range, cardStatus: { not: "cancelled" }, ...branchCard },
      _sum: { amount: true },
      _count: { _all: true },
    }),
    prisma.$queryRaw`
      SELECT COALESCE(SUM(CASE WHEN u.amount > 0 THEN u.amount ELSE 0 END), 0) AS used,
             COALESCE(SUM(CASE WHEN u.amount < 0 THEN -u.amount ELSE 0 END), 0) AS back,
             COUNT(*) AS cnt
      FROM gift_card_uses u LEFT JOIN sales s ON s.id = u.saleId
      WHERE u.createdAt BETWEEN ${range.gte} AND ${range.lte}
      ${branchId ? Prisma.sql`AND s.branchId = ${branchId}` : Prisma.empty}
      ${customerId ? Prisma.sql`AND s.customerId = ${customerId}` : Prisma.empty}`,
    prisma.giftCard.aggregate({
      where: {
        cardStatus: "active",
        remaining: { gt: 0 },
        OR: [{ expiresAt: null }, { expiresAt: { gte: dbDay } }],
        ...branchCard,
      },
      _sum: { remaining: true },
      _count: { _all: true },
    }),
  ]);
  const summary = {
    sold: round(n(sold._sum.amount), 2),
    soldCount: sold._count._all,
    redeemed: round(n(redeemed[0]?.used), 2),
    refunded: round(n(redeemed[0]?.back), 2),
    usesCount: Number(redeemed[0]?.cnt ?? 0),
    outstanding: round(n(outstanding._sum.remaining), 2),
    outstandingCount: outstanding._count._all,
  };

  if (view === "uses") {
    const where = [
      Prisma.sql`u.createdAt BETWEEN ${range.gte} AND ${range.lte}`,
      branchId ? Prisma.sql`s.branchId = ${branchId}` : null,
      customerId ? Prisma.sql`s.customerId = ${customerId}` : null,
      q ? Prisma.sql`g.code LIKE ${`%${q}%`}` : null,
    ].filter(Boolean);
    const cond = Prisma.join(where, " AND ");
    const [countRow, rows] = await Promise.all([
      prisma.$queryRaw`
        SELECT COUNT(*) AS cnt FROM gift_card_uses u
        JOIN gift_cards g ON g.id = u.giftCardId LEFT JOIN sales s ON s.id = u.saleId
        WHERE ${cond}`,
      prisma.$queryRaw`
        SELECT u.id, u.createdAt AS at, u.amount, g.id AS cardId, g.code, g.remaining,
          s.id AS saleId, s.type AS saleType, s.number AS saleNumber, s.docCode AS saleDocCode,
          s.customerArName, s.customerEnName, br.arName AS brAr, br.enName AS brEn
        FROM gift_card_uses u
        JOIN gift_cards g ON g.id = u.giftCardId
        LEFT JOIN sales s ON s.id = u.saleId
        LEFT JOIN branches br ON br.id = s.branchId
        WHERE ${cond}
        ORDER BY u.createdAt DESC, u.id DESC
        LIMIT ${PAGE} OFFSET ${(page - 1) * PAGE}`,
    ]);
    return {
      summary,
      total: Number(countRow[0]?.cnt ?? 0),
      page,
      pageSize: PAGE,
      rows: rows.map((r) => ({
        key: `u${r.id}`,
        at: r.at,
        amount: round(n(r.amount), 2),
        card: { id: r.cardId, code: r.code, remaining: round(n(r.remaining), 2) },
        sale: r.saleId
          ? {
              id: r.saleId,
              type: r.saleType,
              docNo: docNo({ type: r.saleType, number: r.saleNumber, docCode: r.saleDocCode }),
            }
          : null,
        customer: r.customerArName ? { arName: r.customerArName, enName: r.customerEnName } : null,
        branch: r.brAr ? { arName: r.brAr, enName: r.brEn } : null,
      })),
    };
  }

  // الكروت المباعة في الفترة (بالحالة)
  const statusWhere =
    !status || status === "all"
      ? {}
      : status === "expired"
        ? { cardStatus: "active", expiresAt: { lt: dbDay } }
        : status === "active"
          ? { cardStatus: "active", OR: [{ expiresAt: null }, { expiresAt: { gte: dbDay } }] }
          : { cardStatus: status };
  const where = {
    createdAt: range,
    ...branchCard,
    ...(customerId ? { customerId } : {}),
    AND: [statusWhere, search],
  };
  const [total, rows] = await Promise.all([
    prisma.giftCard.count({ where }),
    prisma.giftCard.findMany({
      where,
      orderBy: { id: "desc" },
      skip: (page - 1) * PAGE,
      take: PAGE,
      select: {
        id: true,
        code: true,
        amount: true,
        remaining: true,
        cardStatus: true,
        expiresAt: true,
        createdAt: true,
        buyerName: true,
        recipientName: true,
        branchId: true,
      },
    }),
  ]);
  // أسماء الفروع (الكرت مالوش علاقة بالفرع في الجداول)
  const branchIds = [...new Set(rows.map((c) => c.branchId))];
  const branches = branchIds.length
    ? await prisma.branch.findMany({
        where: { id: { in: branchIds } },
        select: { id: true, arName: true, enName: true },
      })
    : [];
  const branchById = new Map(branches.map((b) => [b.id, b]));
  return {
    summary,
    total,
    page,
    pageSize: PAGE,
    rows: rows.map((c) => ({
      key: `c${c.id}`,
      id: c.id,
      at: c.createdAt,
      code: c.code,
      amount: n(c.amount),
      remaining: n(c.remaining),
      used: round(n(c.amount) - n(c.remaining), 2),
      expiresAt: c.expiresAt ? dbDateToDay(c.expiresAt) : null,
      state: cardState(c, day),
      buyerName: c.buyerName,
      recipientName: c.recipientName,
      branch: branchById.get(c.branchId) ?? null,
    })),
  };
}
