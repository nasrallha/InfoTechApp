import "server-only";
import { ownDocs } from "@/lib/doc-scope";
import { docNumberWhere, nextBranchNumber } from "./sequence.service";
import { assertDocYear } from "./fiscal-year.service";
import { isFreeLine } from "@/lib/free-line";
import { partyInBranch } from "@/lib/party-scope";
import { cancelRestaurantOrderForSale, linkRestaurantSale, syncRestaurantOrderForSale } from "./restaurant-link.service";
import { assertPlanLimit } from "@/lib/plan-limits";
import { prisma } from "@/lib/prisma";
import { runTx } from "@/lib/transaction";
import { saveOnce } from "@/lib/idempotency";
import { AppError } from "@/lib/errors";
import { assertModule, enabledModules, hasModule } from "@/lib/modules";
import { resolveSalesRep } from "./sales-rep.service";
import { assertUnitQty } from "./unit.service";
import { isWholeQty } from "@/lib/unit-qty";
import { can } from "@/lib/permissions";
import {
  canMoveSaleBranch,
  pickTargetShift,
  saleMoveBlockReason,
} from "@/lib/sale-move";
import {
  calcInvoice,
  calcReturnLine,
  qtyMinus,
  round,
  totalsOf,
} from "@/lib/invoice-calc";
import { dayOf, dayToDateTime, dayToDbDate, dbDateToDay, today, dayStart, dayEnd } from "@/lib/dates";
import { formatDocNo, saleDocNo } from "@/lib/doc-number";
import { contractingPrintInfo, CONTRACT_PRINT_SELECT, CERT_PRINT_SELECT } from "@/lib/contracting";
import {
  applyMovements,
  getMainWarehouseId,
  isNegativeStockAllowed,
  reverseMovements,
} from "./stock.service";
import {
  getBranchSaleContext,
  saleProductSelect,
  toSaleProduct,
} from "./sale-catalog.service";
import { getBaseCurrency } from "./currency.service";
import { assertNoCodesInNumbers } from "./scan-guard.service";
import { getActivePromotions, loyaltyStatus } from "./promotion.service";
import { applyPromotions } from "@/lib/promotions";
import {
  EXPORT_TAX,
  buyerMissing,
  exportBuyerMissing,
  exportKindOf,
} from "@/lib/zatca-tax";
import { isZatcaActive } from "./zatca.service";
import {
  attachReturnSerials,
  attachSaleSerials,
  prepareReturnSerials,
  prepareSaleSerials,
  releaseSaleSerials,
  restoreReturnSerials,
  serialContext,
  soldSerialsByItem,
} from "./serial.service";
import { claimPrices, linkClaimSale } from "./warranty-claim.service";
import { prepareSaleJobs } from "./technician.service";
import { nextChange, vehicleForSale } from "./vehicle.service";
import { linkBookingSale } from "./booking.service";
import {
  attachRentals,
  prepareRentals,
  releaseSaleRentals,
} from "./car-rental.service";
import {
  assertPlanLines,
  attachPlans,
  consumePlan,
  preparePlanSales,
  releaseSalePlans,
  releaseSaleUsages,
  restoreReturnPlans,
  returnSalePlans,
  usageForSale,
} from "./customer-plan.service";
import {
  applyLaundryReturn,
  laundryReturnPlan,
  linkLaundrySale,
} from "./laundry-link.service";
import {
  applySaleFollowUps,
  deleteSaleFollowUps,
  prepareRenewals,
  prepareSaleFollowUps,
  resumeAfterReturnDelete,
  stopForReturn,
  syncSaleFollowUps,
} from "./follow-up.service";
import {
  assertNotProductionLive,
  assertNotSigned,
} from "./zatca-invoice.service";
import { activeDrawer, ensureAutoShiftTransition } from "./shift.service";
import {
  applySaleRewards,
  assertNoGiftMethod,
  cashbackBalance,
  cashbackEarnedFor,
  cashbackNet,
  giftMethodId,
  giftPaymentRows,
  giftReturnPlan,
  noCashbackProductIds,
  prepareRewards,
  releaseReturnRewards,
  releaseSaleRewards,
  returnSaleRewards,
} from "./rewards.service";

// ============================================================
// المبيعات: فاتورة البيع ومرتجع البيع
// - السيرفر يعيد حساب كل المبالغ بنفسه (لا يثق في أرقام المتصفح)
// - الضريبة لكل صنف حسب شاشة الصنف (شامل / غير شامل، ونسبته)
// - السعر = قائمة أسعار الفرع أو سعر الصنف، وتغييره بصلاحية
// - البضاعة تخرج من مستودع الفرع، والمرتجع يرجّعها له
// - الكاشير: كل فاتورة على ورديته المفتوحة
// ============================================================

export const SALE = "sale";
export const SALE_RETURN = "return";

// نوع المستند ← مفتاحه في sequence.service (BRANCH_DOCS)
const SEQUENCE_KEY = { [SALE]: "sale", [SALE_RETURN]: "saleReturn" };
const TX_OPTIONS = { timeout: 30_000, maxWait: 10_000 };
const n = (v) => (v == null ? 0 : Number(v));

// تكلفة الوحدة اللي اتباعت بيها (حبة / كرتونة ...): سعر التكلفة المكتوب للوحدة دي
// لو الوحدة مالهاش تكلفة: تكلفة الوحدة الأساسية × عامل التحويل
const lineUnitCost = (l) =>
  n(l.unitCost) > 0 ? n(l.unitCost) : n(l.product.cost) * n(l.factor);
const EPS = 0.0001;

// ------------------------------------------------------------
// الفروع: المستخدم يرى فواتير فرعه فقط، إلا لو يملك "عرض كل الفروع"
// ------------------------------------------------------------
export const canViewAllBranches = (user) => can(user, "allBranches.view");
const branchScope = (user) =>
  !user || canViewAllBranches(user) ? {} : { branchId: user.branch.id };

// الرقم التالي في فرع المستند + رمز الفرع والسنة (DM-SI-2026-5) - مفيش تكرار مهما كان عدد المستخدمين
// date: تاريخ المستند (السنة المالية منه)
async function nextNumber(tx, type, branchId, date = null) {
  return nextBranchNumber(tx, SEQUENCE_KEY[type], branchId, date);
}

// حركات المخزون: البيع يخرج من المستودع، والمرتجع يدخل
// batchFrom (المرتجع): الأصناف المتتبعة بالصلاحية ترجع لنفس دفعات الفاتورة
function saleMovements({
  type,
  id,
  number,
  docCode = null,
  date,
  warehouseId,
  lines,
  batchFrom = null,
  // دفعات ممسوحة لكل سطر (بالوحدة الأساسية) - نفس ترتيب السطور
  batchPicks = null,
}) {
  const sign = type === SALE ? -1 : 1;
  return lines.map((l, i) => ({
    ...(batchFrom ? { batchFrom } : {}),
    ...(batchPicks?.[i]?.length ? { batchIds: batchPicks[i] } : {}),
    productId: l.productId,
    warehouseId,
    qty: sign * n(l.baseQty),
    cost: n(l.cost),
    type: type === SALE ? "sale" : "sale_return",
    refType: "sale",
    refId: id,
    refNo: saleDocNo(type, number, docCode),
    date,
  }));
}

// ------------------------------------------------------------
// المدفوعات: طرق نشطة وليست "آجل"، ورقم العملية لو مطلوب،
// والمدفوع لا يتجاوز الإجمالي
// ------------------------------------------------------------
async function preparePayments(db, payments, total, decimals) {
  if (!payments.length) return { rows: [], paid: 0, cashPaid: 0 };
  const ids = [...new Set(payments.map((p) => p.paymentMethodId))];
  const methods = await db.paymentMethod.findMany({
    where: { id: { in: ids }, isActive: true },
    select: { id: true, type: true, requiresReference: true },
  });
  const byId = new Map(methods.map((m) => [m.id, m]));
  let cashPaid = 0;
  const rows = payments.map((p, i) => {
    const method = byId.get(p.paymentMethodId);
    if (!method || method.type === "credit") {
      throw new AppError("PaymentMethodNotFound", null, {
        [`payments.${i}.paymentMethodId`]: "PaymentMethodNotFound",
      });
    }
    if (method.requiresReference && !p.reference) {
      throw new AppError("ReferenceRequired", null, {
        [`payments.${i}.reference`]: "ReferenceRequired",
      });
    }
    const amount = round(p.amount, decimals);
    if (method.type === "cash") cashPaid += amount;
    return {
      paymentMethodId: p.paymentMethodId,
      amount,
      reference: p.reference ?? null,
    };
  });
  const paid = round(
    rows.reduce((s, r) => s + r.amount, 0),
    decimals,
  );
  if (paid > total + EPS) throw new AppError("PaymentExceedsTotal");
  return { rows, paid, cashPaid: round(cashPaid, decimals) };
}

// ------------------------------------------------------------
// درج الكاشير (درجه أو الدرج اللي منضم له)
// - من شاشة الكاشير: لازم درج مفتوح على نفس الفرع
// - من الفاتورة العادية: لو عنده درج مفتوح تُسجل عليه (فلوسها في الدرج)
// ------------------------------------------------------------
async function resolveShift(user, required) {
  // بعد حد الفترة: الفاتورة تروح الوردية الجديدة مش القديمة
  await ensureAutoShiftTransition(user, user.branch.id);
  const shift = await activeDrawer(user);
  if (shift && shift.branchId !== user.branch.id) {
    if (required) throw new AppError("ShiftOtherBranch");
    return null;
  }
  if (!shift && required) throw new AppError("ShiftRequired");
  return shift?.id ?? null;
}

// ============================================================
// تجهيز فاتورة بيع (إضافة وتعديل): التحقق من كل شيء وحساب المبالغ
// existing: الفاتورة الحالية في التعديل
// ============================================================
async function prepareSale(data, user, existing = null, { preview = false, offline = null } = {}) {
  // باركود اتكتب مكان الكمية/السعر (رقم من 7 أرقام أو أكتر) ← مفيش حفظ
  assertNoCodesInNumbers(data.items);
  const [currency, ctx] = await Promise.all([
    getBaseCurrency(),
    getBranchSaleContext(existing?.branchId ?? user.branch.id),
  ]);
  const decimals = currency.decimals ?? 2;
  const warehouseId = existing?.warehouseId ?? ctx.warehouseId;
  if (!warehouseId) throw new AppError("WarehouseNotFound");

  // ---------- فاتورة التصدير ----------
  // (التعديل: بتفضل زي ما هي - مينفعش فاتورة تتحول من/إلى تصدير)
  const isExport = existing
    ? Boolean(existing.isExport)
    : Boolean(data.isExport);
  // نوع فاتورة التصدير: بيتحدد من العميل تحت (له معرّف ← ضريبية / مالوش ← مبسطة)
  // التعديل: بيفضل زي ما اتسجل (اتسجل في سلسلة الزكاة)
  let exportKind = !isExport
    ? null
    : existing
      ? (existing.exportKind ?? "standard")
      : "standard";
  // فاتورة تصدير جديدة: الميزة لازم تكون مفعّلة للشركة (التعديل والإشعارات على القديمة مسموحة)
  if (isExport && !existing) await assertModule("exportInvoices");
  if (isExport && !data.customerId) {
    throw new AppError("ExportCustomerRequired", null, {
      customerId: "ExportCustomerRequired",
    });
  }

  // ---------- العميل (فاضي = عميل نقدي) ----------
  let customer = null;
  if (data.customerId) {
    customer = await prisma.customer.findFirst({
      where: {
        id: data.customerId,
        // العميل لازم يكون متاح في فرع الفاتورة
        ...(existing?.customerId === data.customerId
          ? {}
          : {
              isActive: true,
              ...partyInBranch(existing?.branchId ?? user.branch.id),
            }),
      },
      select: {
        id: true,
        arName: true,
        enName: true,
        taxNo: true,
        city: true,
        district: true,
        street: true,
        buildingNo: true,
        postalCode: true,
        countryCode: true,
        idScheme: true,
        idNumber: true,
      },
    });
    if (!customer) {
      throw new AppError("CustomerNotFound", null, {
        customerId: "CustomerNotFound",
      });
    }
    // عميل التصدير: برّه المملكة ومن غير رقم ضريبي سعودي وله عنوان
    if (isExport) {
      if (!existing) exportKind = exportKindOf(customer);
      const exportMissing = exportBuyerMissing(customer, exportKind);
      if (exportMissing.length) {
        throw new AppError(
          "ExportCustomerIncomplete",
          { missing: exportMissing },
          { customerId: "ExportCustomerIncomplete" },
        );
      }
    }
    // العميل الشركة (له رقم ضريبي أو معرّف) في فرع مربوط بالزكاة: فاتورته ضريبية
    // ولازم بياناته تكون كاملة قبل الحفظ
    const missing = isExport ? [] : buyerMissing(customer);
    if (
      missing.length &&
      (await isZatcaActive(existing?.branchId ?? user.branch.id))
    ) {
      throw new AppError(
        "CustomerB2BIncomplete",
        { missing },
        { customerId: "CustomerB2BIncomplete" },
      );
    }
  }

  // ---------- السيارة (وحدة vehicles - الورش) ----------
  const vehicle = await vehicleForSale(data.vehicleId ?? null);
  const odometer = vehicle ? (data.odometer ?? null) : null;

  // ---------- التاريخ ----------
  const now = today();
  let date;
  // فاتورة أوفلاين اتباعت فعلاً على الجهاز: تاريخها وقت البيع مش وقت المزامنة
  const offlineAt = offline?.at ? new Date(offline.at) : null;
  if (offlineAt && !Number.isNaN(offlineAt.getTime()) && offlineAt <= new Date(Date.now() + 5 * 60_000)) {
    date = offlineAt;
  } else if (data.date && data.date !== now && can(user, "sales.changeDate")) {
    if (data.date > now) {
      throw new AppError("FutureDate", null, { date: "FutureDate" });
    }
    date =
      existing && dayOf(existing.date) === data.date
        ? existing.date
        : dayToDateTime(data.date);
  } else {
    date = existing?.date ?? new Date();
  }

  // ---------- عرض السعر (أسعاره مسموحة حتى بدون صلاحية تغيير السعر) ----------
  let quotation = null;
  if (data.quotationId) {
    quotation = await prisma.quotation.findFirst({
      where: { id: data.quotationId, ...branchScope(user) },
      select: {
        id: true,
        status: true,
        saleId: true,
        salesRepId: true,
        items: { select: { productId: true, unitId: true, price: true } },
      },
    });
    if (!quotation) throw new AppError("QuotationNotFound");
    if (quotation.status !== "open" && quotation.saleId !== existing?.id) {
      throw new AppError("QuotationConverted");
    }
  }
  // فاتورة طلب صيانة (قطع ومصنعية): أسعار الطلب مسموحة زي عرض السعر
  const claim =
    data.claimId && !existing ? await claimPrices(data.claimId, user) : null;
  const claimedPrice = (productId, unitId, price) =>
    claim?.items.some(
      (q) =>
        q.productId === productId &&
        q.unitId === unitId &&
        Math.abs(n(q.price) - price) < EPS,
    );
  const quotedPrice = (productId, unitId, price) =>
    quotation?.items.some(
      (q) =>
        q.productId === productId &&
        q.unitId === unitId &&
        Math.abs(n(q.price) - price) < EPS,
    );
  // فاتورة طلبات المغسلة: السعر من قائمة أسعار المغسلة وقت الاستلام
  // (laundryPrices بيحطها السيرفر من الطلبات، والشاشة ما تقدرش تبعتها:
  //  createSaleSchema بيشيل أي حقل مش معروف)
  const laundryPriced = (productId, price) =>
    data.laundryPrices?.some(
      (p) => p.productId === productId && Math.abs(p.price - price) < EPS,
    );
  // المطعم: السعر محسوب في السيرفر (الحجم + الإضافات + سعر التطبيق + الرسوم)
  // (restaurantPrices بيحطها السيرفر بس، زي laundryPrices)
  const restaurantPriced = (productId, price) =>
    data.restaurantPrices?.some(
      (p) => p.productId === productId && Math.abs(p.price - price) < EPS,
    );

  // ---------- الأصناف ----------
  const productIds = [...new Set(data.items.map((i) => i.productId))];
  const oldIds = existing?.productIds ?? [];
  const products = await prisma.product.findMany({
    where: {
      id: { in: productIds },
      OR: [{ isActive: true }, { id: { in: oldIds } }],
    },
    select: saleProductSelect(ctx),
  });
  const productById = new Map(products.map((p) => [p.id, toSaleProduct(p)]));
  // أسعار الفاتورة القديمة (التعديل): مسموحة كما هي
  const oldPrice = new Map(
    (existing?.items ?? []).map((i) => [
      `${i.productId}:${i.unitId}`,
      n(i.price),
    ]),
  );

  // أوفلاين: السعر من لقطة الجهاز وقت البيع حتى لو اتغير على السيرفر بعدها
  const canChangePrice =
    Boolean(offline) ||
    can(user, "sales.changePrice") || can(user, "sales.editLineTotal");
  const items = data.items.map((it, i) => {
    const product = productById.get(it.productId);
    if (!product) {
      throw new AppError("ProductNotFound", null, {
        [`items.${i}.productId`]: "ProductNotFound",
      });
    }
    const unit = product.units.find((u) => u.unit.id === it.unitId);
    if (!unit) {
      throw new AppError("InvalidUnit", null, {
        [`items.${i}.unitId`]: "InvalidUnit",
      });
    }
    const price = round(it.price, 4);
    const allowedPrice =
      Math.abs(price - unit.price) < EPS ||
      canChangePrice ||
      quotedPrice(product.id, unit.unit.id, price) ||
      claimedPrice(product.id, unit.unit.id, price) ||
      laundryPriced(product.id, price) ||
      restaurantPriced(product.id, price) ||
      // البند الحر: السعر بيتكتب في السطر
      isFreeLine(product.code) ||
      Math.abs((oldPrice.get(`${product.id}:${unit.unit.id}`) ?? -1) - price) <
        EPS;
    if (!allowedPrice) {
      throw new AppError(
        "PriceChangeNotAllowed",
        [{ arName: product.arName, enName: product.enName }],
        { [`items.${i}.price`]: "PriceChangeNotAllowed" },
      );
    }
    // فاتورة التصدير: ضريبة صفرية على كل الأصناف (بنفس السعر)
    return {
      ...it,
      price,
      product,
      factor: unit.factor,
      unitCost: unit.cost,
      taxRate: isExport ? 0 : product.taxRate,
      taxMode: isExport
        ? "exclusive"
        : product.priceIncludesTax
          ? "inclusive"
          : "exclusive",
    };
  });
  // الوحدة متقبلش كسور (حبة) ← الكمية لازم رقم صحيح
  await assertUnitQty(
    items.map((it) => ({
      productId: it.product.id,
      unitId: it.unitId,
      qty: it.qty,
      factor: it.factor,
    })),
  );

  // ---------- تأجير السيارات (وحدة carRental): السيارة لازم تكون متاحة ----------
  const rentals = await prepareRentals(
    items.map((it) => ({
      productId: it.product.id,
      unitId: it.unitId,
      qty: it.qty,
      arName: it.product.arName,
      enName: it.product.enName,
    })),
    existing?.id ?? null,
  );

  // ---------- الأرقام التسلسلية والضمان (وحدة serials) ----------
  const serialLines = prepareSaleSerials(items, await serialContext());
  // ---------- الفني والموعد لسطور الخدمات (وحدة technicians) ----------
  const jobLines = await prepareSaleJobs(items);
  // ---------- المتابعة الدورية (وحدة followUps) ----------
  const followUpLines = await prepareSaleFollowUps(
    data.items,
    customer?.id ?? null,
  );
  // التجديد بفاتورة الصيانة: الفاتورة الجديدة بس
  const renewIds = existing
    ? []
    : await prepareRenewals(data.renewFollowUpIds, customer?.id ?? null);
  // تسجيل في سجل المتابعة بس (الميعاد زي ما هو)
  const logIds = existing
    ? []
    : (await prepareRenewals(data.logFollowUpIds, customer?.id ?? null)).filter(
        (id) => !renewIds.includes(id),
      );

  // ---------- الكوبون والكاش باك وكروت الهدايا (وحدات الولاء) ----------
  await assertNoGiftMethod(data.payments);
  const rewards = await prepareRewards(data, {
    customerId: customer?.id ?? null,
    existing,
  });

  // ---------- العروض الشغالة يوم الفاتورة (السيرفر يحسبها بنفسه) ----------
  const promos = await getActivePromotions(
    existing?.branchId ?? user.branch.id,
    dayOf(date),
  );
  // عروض الولاء: مرات العميل قبل الفاتورة دي (من غير الفاتورة اللي بتتعدل)
  const loyalty = customer
    ? await loyaltyStatus(customer.id, promos, { excludeSaleId: existing?.id })
    : null;
  const applied = applyPromotions({
    items: items.map((it) => ({
      ...it,
      categoryId: it.product.categoryId,
      isService: Boolean(it.product.isService),
      // المطعم: سطور الرسوم مالهاش نصيب في خصم الفاتورة (السيرفر بس بيحددها)
      noInvoiceDiscount: Boolean(data.noDiscountProductIds?.includes(it.product.id)),
    })),
    promos,
    discountType: data.discountType,
    discountValue: data.discountValue,
    decimals,
    loyalty,
  });

  // ---------- الخصم اليدوي بصلاحية (خصم العروض لا يحتاج صلاحية) ----------
  const hasDiscount =
    (!applied.invoicePromo && n(data.discountValue) > 0) ||
    applied.items.some((l) => !l.promotionId && n(l.discountValue) > 0);
  if (hasDiscount && !offline && !can(user, "sales.discount") && !quotation && !existing) {
    throw new AppError("DiscountNotAllowed");
  }

  // ---------- الحساب ----------
  const { lines, totals } = calcInvoice({
    items: applied.items,
    taxMode: "exclusive",
    discountType: applied.discountType,
    discountValue: applied.discountValue,
    decimals,
    coupon: rewards.coupon,
    cashback: rewards.cashbackUse,
    cashbackMaxPercent: rewards.settings.cashback.maxUsePercent,
    noCashbackIds: rewards.noCashbackIds,
  });
  // الكوبون: أقل قيمة للفاتورة (قبل خصم الفاتورة)
  if (
    rewards.coupon?.minInvoice > 0 &&
    round(totals.subtotal - totals.itemsDiscount, decimals) + EPS < rewards.coupon.minInvoice
  )
    throw new AppError(
      "CouponMinInvoice",
      { min: rewards.coupon.minInvoice },
      { couponCode: "CouponMinInvoice" },
    );
  // الكاش باك: المطلوب أكبر من المسموح في الفاتورة دي (الشاشة بتحسب نفس الحد)
  if (rewards.cashbackUse > totals.cashbackDiscount + EPS)
    throw new AppError("CashbackOverMax", { max: totals.cashbackDiscount });

  // ---------- البيع بأقل من التكلفة ----------
  // (خصم الكوبون والكاش باك متحدد من الإدارة / مكتسب: مالوش دعوة بالصلاحية)
  const rewardDiscount = Boolean(rewards.coupon) || rewards.cashbackUse > 0;
  if (!offline && !can(user, "sales.belowCost") && !rewardDiscount) {
    // بنقارن سعر الوحدة اللي اتباعت (بعد الخصم ومن غير ضريبة) بتكلفة نفس الوحدة
    const below = lines.filter((l) => {
      const cost = lineUnitCost(l);
      // المرة المجانية في عرض الولاء: مسموحة (العرض نفسه متحدد من الإدارة)
      if (l.loyaltyQty) return false;
      return l.qty > 0 && cost > 0 && l.net / l.qty < cost - EPS;
    });
    if (below.length) {
      throw new AppError(
        "BelowCostNotAllowed",
        below.map((l) => ({
          arName: l.product.arName,
          enName: l.product.enName,
        })),
      );
    }
  }

  // ---------- المدفوعات والآجل ----------
  const {
    rows: payments,
    paid,
    cashPaid,
  } = await preparePayments(
    prisma,
    // كروت الهدايا: طريقة الدفع «كرت هدية» برقم الكرت (السيرفر بس)
    [...data.payments, ...(await giftPaymentRows(rewards.gifts))],
    totals.total,
    decimals,
  );
  const remaining = round(totals.total - paid, decimals);
  // الكاش باك المكتسب: نسبة من الصافي بنسبة المدفوع (العميل المسجّل بس)
  const cashbackEarned = rewards.cashbackOn
    ? cashbackEarnedFor(rewards.settings.cashback, {
        customerId: customer?.id ?? null,
        // الباقات مابتكسبش كاش باك
        netAmount: cashbackNet(lines, rewards.noCashbackIds, decimals),
        totalAmount: totals.total,
        paidAmount: paid,
        // فترة الاكتساب بتتحسب بيوم الفاتورة
        day: dayOf(date),
      })
    : 0;
  // المعاينة (previewSaleTotals): لسه مفيش دفع، فالآجل ما يتفحصش
  if (remaining > EPS && !preview) {
    if (!customer) throw new AppError("CustomerRequiredForCredit");
    if (!offline && !can(user, "sales.credit")) throw new AppError("CreditNotAllowed");
  }
  // الكاشير: المستلم نقداً والباقي للعميل
  const tendered = data.tenderedAmount
    ? round(Math.max(data.tenderedAmount, cashPaid), decimals)
    : cashPaid;
  const change = round(Math.max(0, tendered - cashPaid), decimals);

  const itemRows = lines.map((l, i) => {
    const baseQty = round(l.qty * l.factor, 4);
    const costAmount = round(l.qty * lineUnitCost(l), 4);
    return {
      ...jobLines[i],
      // الغيار الجاي (زيت...) لو الفاتورة على سيارة
      ...(vehicle
        ? nextChange(l.product, { odometer, date }, data.items[i].change)
        : { nextKm: null, nextDate: null }),
      warrantyMonths: serialLines[i].warrantyMonths,
      warrantyType: serialLines[i].warrantyType,
      productId: l.product.id,
      code: l.product.code,
      // البند الحر: الوصف اللي اتكتب هو اسم السطر
      arName: isFreeLine(l.product.code) && l.name ? l.name : l.product.arName,
      enName: isFreeLine(l.product.code) && l.name ? l.name : l.product.enName,
      note: l.note ?? null,
      unitId: l.unitId,
      factor: l.factor,
      qty: l.qty,
      baseQty,
      price: l.price,
      priceIncludesTax: l.taxMode === "inclusive",
      discountType: l.discountType,
      discountValue: l.discountValue,
      itemDiscount: l.itemDiscount,
      invoiceDiscount: l.invoiceDiscount,
      taxRate: l.taxRate,
      ...(isExport
        ? {
            taxCategory: EXPORT_TAX.taxCategory,
            taxExemptionCode: EXPORT_TAX.taxExemptionCode,
            taxExemptionReason: EXPORT_TAX.taxExemptionReason,
          }
        : {
            taxCategory: l.product.taxCategory,
            taxExemptionCode: l.product.taxExemptionCode,
            taxExemptionReason: l.product.taxExemptionReason,
          }),
      netAmount: l.net,
      taxAmount: l.tax,
      totalAmount: l.total,
      // تكلفة الوحدة الأساسية (المرتجع بيحسب بيها: الكمية الأساسية × التكلفة)
      cost:
        baseQty > 0
          ? round(costAmount / baseQty, 4)
          : round(n(l.product.cost), 4),
      costAmount,
      promotionId: l.promotionId ?? null,
      loyaltyQty: l.loyaltyQty ?? null,
    };
  });

  // المندوب (وحدة salesReps): المختار / المستخدم لو مندوب / مندوب عرض السعر
  const salesRepId = await resolveSalesRep(data.salesRepId, user, {
    existing,
    fallback: quotation?.salesRepId ?? null,
  });

  const header = {
    warehouseId,
    salesRepId,
    customerId: customer?.id ?? null,
    customerArName: customer?.arName ?? null,
    customerEnName: customer?.enName ?? null,
    customerTaxNo: customer?.taxNo ?? null,
    vehicleId: vehicle?.id ?? null,
    vehiclePlate: vehicle?.plateNo ?? null,
    vehicleType: vehicle?.vehicleType ?? null,
    odometer,
    isExport,
    exportKind,
    date,
    // تاريخ التوريد: بس لو مفعّل في الإعدادات العامة (أو محفوظ أصلاً على الفاتورة)
    deliveryDate:
      data.deliveryDate &&
      (existing?.deliveryDate ||
        (await prisma.systemSettings
          .findUnique({ where: { id: 1 }, select: { showDeliveryDate: true } })
          .then((s) => s?.showDeliveryDate)
          .catch(() => false)))
        ? dayToDbDate(data.deliveryDate)
        : null,
    discountType: applied.discountType,
    discountValue: applied.discountValue,
    promotionId: applied.invoicePromotionId,
    couponId: rewards.coupon?.id ?? null,
    couponCode: rewards.coupon?.code ?? null,
    couponDiscount: totals.couponDiscount,
    cashbackUsed: totals.cashbackDiscount,
    cashbackEarned,
    subtotal: totals.subtotal,
    itemsDiscount: totals.itemsDiscount,
    invoiceDiscount: totals.invoiceDiscount,
    netAmount: totals.net,
    taxAmount: totals.tax,
    totalAmount: totals.total,
    paidAmount: paid,
    remainingAmount: remaining,
    tenderedAmount: tendered,
    changeAmount: change,
    costAmount: round(
      itemRows.reduce((s, r) => s + r.costAmount, 0),
      4,
    ),
    notes: data.notes,
  };

  // الأكل الصحي (وحدة mealPlans): سطور الباقات ← اشتراكات للعميل (لازم عميل)
  const planSales = preview ? [] : await preparePlanSales(itemRows, header.customerId);

  return {
    header,
    itemRows,
    planSales,
    rewards: {
      ...rewards,
      cashbackUsed: totals.cashbackDiscount,
      earned: cashbackEarned,
    },
    // تتبع الصلاحية: الدفعات الممسوحة لكل سطر (بالوحدة الأساسية)
    batchPicks: itemRows.map((r, i) =>
      (data.items[i]?.batchIds ?? []).map((b) => ({
        batchId: b.batchId,
        qty: round(b.qty * r.factor, 4),
      })),
    ),
    payments,
    quotation,
    claim,
    followUpLines,
    renewIds,
    logIds,
    rentals,
    serialLines: serialLines.map((x, i) => ({
      ...x,
      productId: itemRows[i].productId,
    })),
  };
}

// ============================================================
// فاتورة بيع جديدة
// ============================================================
// بصمة الحفظ: نفس requestId مرتين ← نفس المستند (lib/idempotency)
// إجمالي الفاتورة قبل الحفظ (بنفس حساب الحفظ: العروض والخصم والضريبة)
// للمغسلة: خصم مكافأة الاشتراك ومبلغ الرصيد لازم يطابقوا الفاتورة بالظبط
export async function previewSaleTotals(data, user) {
  const { header } = await prepareSale(data, user, null, { preview: true });
  return {
    total: n(header.totalAmount),
    invoiceDiscount: n(header.invoiceDiscount),
  };
}

export function createSale(data, user, options = {}) {
  return saveOnce(
    "sale",
    data.requestId,
    user,
    {
      id: true,
      number: true,
      docCode: true,
      totalAmount: true,
      changeAmount: true,
      cashbackEarned: true,
    },
    () => createSaleNow(data, user, options),
  );
}

async function createSaleNow(data, user, { offline = null } = {}) {
  // حد عدد الفواتير (الباقة)
  await assertPlanLimit("invoicesMonth", user);
  const source = data.source ?? "invoice";
  if (source === "pos" && !can(user, "sales.pos"))
    throw new AppError("Forbidden");
  // أوفلاين: وردية وقت البيع لو لسه مفتوحة، وإلا الدرج المفتوح دلوقتي،
  // وإلا من غير وردية (البيع حصل فعلاً ومايضيعش عشان الوردية قفلت)
  let shiftId;
  if (offline) {
    const wanted = offline.shiftId
      ? await prisma.shift.findFirst({
          where: { id: offline.shiftId, status: "open", branchId: user.branch.id },
          select: { id: true },
        })
      : null;
    shiftId = wanted?.id ?? (await resolveShift(user, false));
  } else {
    shiftId = await resolveShift(user, source === "pos");
  }
  const {
    header,
    itemRows,
    batchPicks,
    payments,
    quotation,
    claim,
    serialLines,
    followUpLines,
    renewIds,
    logIds,
    rentals,
    planSales,
    rewards,
  } = await prepareSale(data, user, null, { offline });
  // الأكل الصحي: سطور مصروفة من باقة العميل (برّه الفاتورة) ← إيصال استهلاك معاها
  // (planUse من كاشير المطعم، planLines من الكاشير العادي)
  const planLines = data.planUse?.lines ?? data.planLines ?? [];
  if (planLines.length) await assertPlanLines(header.customerId, planLines);
  // المطعم: البيع مايقفش على الرصيد (الأكل بيتعمل وقت الطلب، والمخزون بالوصفات بعدين)
  // أوفلاين: البيع تم والعميل مشي، فالمزامنة تقبله حتى لو الرصيد بقى سالب
  // (التعارض بيترجع في نتيجة المزامنة) بدل ما تضيع الفاتورة
  const allowNegative =
    Boolean(offline) ||
    Boolean(data.restaurantPrices?.length) || (await isNegativeStockAllowed());

  return runTx(async (tx) => {
    const { number, docCode } = await nextNumber(tx, SALE, user.branch.id, header.date);
    const { items: createdItems, ...created } = await tx.sale.create({
      data: {
        ...header,
        type: SALE,
        number,
        docCode,
        source,
        branchId: user.branch.id,
        shiftId,
        createdById: user.id,
        requestId: data.requestId ?? null,
        items: { create: itemRows },
        payments: { create: payments },
      },
      select: {
        id: true,
        number: true, docCode: true,
        totalAmount: true,
        changeAmount: true,
        cashbackEarned: true,
        items: { orderBy: { id: "asc" }, select: { id: true } },
      },
    });
    // الكوبون والكاش باك وكروت الهدايا
    await applySaleRewards(tx, {
      saleId: created.id,
      customerId: header.customerId,
      branchId: user.branch.id,
      userId: user.id,
      r: rewards,
    });
    // الأرقام التسلسلية: القطع تبقى مباعة
    await attachSaleSerials(
      tx,
      createdItems.map((x) => x.id),
      serialLines,
      { customerId: header.customerId, date: header.date },
    );
    // البضاعة تخرج من مستودع الفرع
    await applyMovements(
      tx,
      saleMovements({
        type: SALE,
        id: created.id,
        number,
        docCode,
        date: header.date,
        warehouseId: header.warehouseId,
        lines: itemRows,
        batchPicks,
      }),
      { allowNegative },
    );
    // المتابعة الدورية: الجديدة من السطور + تجديد المختار
    await applySaleFollowUps(tx, {
      saleId: created.id,
      itemIds: createdItems.map((x) => x.id),
      lines: followUpLines,
      renewIds,
      logIds,
      customerId: header.customerId,
      branchId: user.branch.id,
      date: header.date,
      user,
    });
    // تأجير السيارات: السيارات تبقى مؤجرة من تاريخ الفاتورة
    if (rentals.length)
      await attachRentals(tx, created.id, rentals, { date: header.date });
    // طلب الصيانة ← فاتورته
    if (claim) await linkClaimSale(tx, claim.id, created.id, user);
    // الحجز ← تم (ومربوط بالفاتورة)
    if (data.bookingId)
      await linkBookingSale(tx, data.bookingId, created.id, user);
    // طلبات المغسلة ← مربوطة بالفاتورة (والجاهز يبقى مسلَّم) + الصرف من الاشتراك
    if (data.laundryOrderIds?.length)
      await linkLaundrySale(
        tx,
        data.laundryOrderIds,
        created.id,
        user,
        data.laundryWalletUses ?? [],
      );
    // طلب المطعم ← رقمه اليومي (الجديد) أو الطاولة المفتوحة تتقفل بالفاتورة
    const linkedOrder = data.restaurantOrder
      ? await linkRestaurantSale(tx, data.restaurantOrder, created.id, user)
      : null;
    // الأكل الصحي: الباقات المباعة ← اشتراكات، والمصروف من الباقة ← إيصال استهلاك
    await attachPlans(tx, created.id, planSales, {
      date: header.date,
      customerId: header.customerId,
      branchId: user.branch.id,
      userId: user.id,
    });
    if (planLines.length) {
      const usage = await consumePlan(tx, {
        customerId: header.customerId,
        lines: planLines,
        saleId: created.id,
        restaurantOrderId: linkedOrder?.orderId ?? null,
        branchId: user.branch.id,
        user,
      });
      created.planUsageId = usage.id;
    }
    // عرض السعر ← تم تحويله لهذه الفاتورة
    if (quotation) {
      const { count } = await tx.quotation.updateMany({
        where: { id: quotation.id, status: "open" },
        data: { status: "converted", saleId: created.id },
      });
      if (!count) throw new AppError("QuotationConverted");
    }
    return created;
  }, TX_OPTIONS);
}

// الفاتورة قابلة للتعديل/الحذف؟ (بدون مرتجعات، ووردية مفتوحة لو عليها وردية)
async function assertEditable(tx, sale) {
  // اتوقّعت واتسجلت في سلسلة الزكاة: مقفولة (التصحيح بمرتجع / إشعار دائن)
  await assertNotSigned(tx, sale.id);
  // عليها سداد بسندات قبض/تسوية ← احذف السندات أولاً
  const paid = await tx.sale.findUnique({
    where: { id: sale.id },
    select: { settledAmount: true },
  });
  if (Number(paid?.settledAmount) > 0)
    throw new AppError("InvoiceHasSettlements");
  const returns = await tx.sale.count({ where: { returnOfId: sale.id } });
  if (returns > 0) throw new AppError("SaleHasReturns");
  if (sale.shiftId) {
    const shift = await tx.shift.findUnique({
      where: { id: sale.shiftId },
      select: { status: true },
    });
    if (shift?.status !== "open") throw new AppError("SaleShiftClosed");
  }
}

// ============================================================
// تعديل فاتورة بيع (ممنوع لو عليها مرتجعات أو ورديتها اتقفلت)
// ============================================================
export async function updateSale({ id, ...data }, user) {
  const existing = await prisma.sale.findFirst({
    where: { id, type: SALE, ...branchScope(user) },
    select: {
      id: true,
      branchId: true,
      warehouseId: true,
      customerId: true,
      shiftId: true,
      date: true,
      deliveryDate: true,
      isExport: true,
      exportKind: true,
      docCode: true,
      salesRepId: true,
      couponId: true,
      items: { select: { productId: true, unitId: true, price: true } },
      quotation: { select: { id: true } },
    },
  });
  if (!existing) throw new AppError("SaleNotFound");

  const {
    header,
    itemRows,
    batchPicks,
    payments,
    serialLines,
    followUpLines,
    rentals,
    planSales,
    rewards,
  } = await prepareSale(
      { ...data, quotationId: existing.quotation?.id ?? data.quotationId },
      user,
      { ...existing, productIds: existing.items.map((i) => i.productId) },
    );
  const allowNegative = await isNegativeStockAllowed();

  return runTx(async (tx) => {
    await assertEditable(tx, existing);
    // السنة المالية: التاريخ الجديد في نفس سنة الرقم، والسنة مش مقفلة
    await assertDocYear(tx, existing.docCode, header.date);
    // تأجير السيارات: العقود القديمة تتشال (ومنها البداية) وتتعمل من السطور الجديدة
    const rentStarts = await releaseSaleRentals(tx, id, { forEdit: true });
    // الأكل الصحي: اشتراكات الفاتورة تتعمل من جديد (ممنوع لو اتصرف منها)
    await releaseSalePlans(tx, id);
    // القطع القديمة ترجع زي ما كانت قبل الفاتورة، وبعدين نسجل الجديدة
    await releaseSaleSerials(tx, id);
    // الكوبون والكاش باك والكروت: القديم يرجع، والجديد يتسجل تحت
    const { spent } = await releaseSaleRewards(tx, id);
    const { items: newItems, ...updated } = await tx.sale.update({
      where: { id },
      data: {
        ...header,
        items: { deleteMany: {}, create: itemRows },
        payments: { deleteMany: {}, create: payments },
      },
      select: {
        id: true,
        number: true, docCode: true,
        items: { orderBy: { id: "asc" }, select: { id: true } },
      },
    });
    await attachSaleSerials(
      tx,
      newItems.map((x) => x.id),
      serialLines,
      { customerId: header.customerId, date: header.date },
    );
    await applySaleRewards(tx, {
      saleId: id,
      customerId: header.customerId,
      branchId: existing.branchId,
      userId: user.id,
      r: { ...rewards, spentBefore: spent },
    });
    if (rentals.length)
      await attachRentals(tx, id, rentals, {
        date: header.date,
        starts: rentStarts,
      });
    await attachPlans(tx, id, planSales, {
      date: header.date,
      customerId: header.customerId,
      branchId: existing.branchId,
      userId: user.id,
    });
    // المتابعات اللي اتعملت بالفاتورة: تتحدث / تتعمل / تتشال
    await syncSaleFollowUps(tx, {
      saleId: id,
      itemIds: newItems.map((x) => x.id),
      lines: followUpLines,
      customerId: header.customerId,
      date: header.date,
      user,
    });
    await reverseMovements(tx, "sale", id, { allowNegative: true });
    await syncRestaurantOrderForSale(tx, id);
    await applyMovements(
      tx,
      saleMovements({
        type: SALE,
        id,
        number: updated.number,
        docCode: updated.docCode,
        date: header.date,
        warehouseId: header.warehouseId,
        lines: itemRows,
        batchPicks,
      }),
      { allowNegative },
    );
    return updated;
  }, TX_OPTIONS);
}

// ============================================================
// حذف فاتورة بيع: البضاعة ترجع للمستودع، وعرض السعر يرجع مفتوح
// ============================================================
export async function deleteSale(id, user) {
  return runTx(async (tx) => {
    // بعد أول فاتورة اتبعتت على الإنتاج: ممنوع حذف أي فاتورة
    await assertNotProductionLive(tx);
    const sale = await tx.sale.findFirst({
      where: { id, type: SALE, ...branchScope(user) },
      select: { id: true, shiftId: true },
    });
    if (!sale) throw new AppError("SaleNotFound");
    await assertEditable(tx, sale);
    await releaseSaleSerials(tx, id);
    await deleteSaleFollowUps(tx, id);
    // تأجير السيارات: السيارات المؤجرة بالفاتورة ترجع متاحة
    await releaseSaleRentals(tx, id);
    // الأكل الصحي: اشتراكات الفاتورة (ممنوع لو اتصرف منها) + إيصال الاستهلاك اللي معاها (الرصيد يرجع)
    await releaseSalePlans(tx, id);
    await releaseSaleUsages(tx, id);
    // الكوبون والكاش باك وكروت الهدايا ترجع زي ما كانت
    await releaseSaleRewards(tx, id);
    await reverseMovements(tx, "sale", id, { allowNegative: true });
    await tx.quotation.updateMany({
      where: { saleId: id },
      data: { status: "open", saleId: null },
    });
    await cancelRestaurantOrderForSale(tx, id);
    await tx.sale.delete({ where: { id } });
    return { deleted: 1 };
  }, TX_OPTIONS);
}

// ============================================================
// نقل فاتورة بيع لفرع آخر (اتعملت على الفرع الغلط)
// - رقم جديد من مسلسل الفرع المستهدف (بنفس آلية الإنشاء والسنة المالية
//   من تاريخ الفاتورة)، والرقم القديم يفضل فجوة في فرعه (لا يُعاد استخدامه)
// - البضاعة ترجع لمستودع الفرع القديم وتخرج من مستودع الفرع الجديد
//   (نفس المستودع للفرعين ← الحركات زي ما هي، يتحدث رقمها بس)
// - السيريال: القطع مباعة بنفس سطور الفاتورة (مفيش مستودع على القطعة)
// - الوردية: تتفصل عن وردية الفرع القديم، وتتعلق بوردية مفتوحة في
//   الفرع الجديد لو موجودة (وردية الناقل، وإلا الوردية المفتوحة الوحيدة)
// - التاريخ والعميل والأصناف والأسعار والإجماليات والمدفوعات زي ما هي
//   (المدفوعات مالهاش فرع مستقل، بتتبع الفاتورة)
// - نفس قيود التعديل: موقّعة زكاة / عليها مرتجعات أو سندات / وردية مقفولة
// ============================================================
export async function moveSaleToBranch({ id, branchId }, user) {
  if (!canMoveSaleBranch(user)) throw new AppError("Forbidden");
  const allowNegative = await isNegativeStockAllowed();
  return runTx(async (tx) => {
    const sale = await tx.sale.findFirst({
      where: { id, type: SALE, ...branchScope(user) },
      select: {
        id: true,
        number: true,
        docCode: true,
        branchId: true,
        warehouseId: true,
        shiftId: true,
        customerId: true,
        date: true,
        branch: { select: { arName: true, enName: true } },
        items: {
          select: { productId: true, baseQty: true, cost: true },
        },
        quotation: { select: { id: true } },
        warrantyClaim: { select: { id: true } },
        restaurantOrder: { select: { id: true } },
        tailorOrder: { select: { id: true } },
        rentInstallment: { select: { id: true } },
        constructionAdvance: { select: { id: true } },
        constructionCertificate: { select: { id: true } },
        _count: {
          select: {
            laundryOrders: true,
            customerPlans: true,
            planUsages: true,
            carRentals: true,
            bookings: true,
          },
        },
      },
    });
    if (!sale) throw new AppError("SaleNotFound");
    const target = await tx.branch.findFirst({
      where: { id: branchId, isActive: true },
      select: { id: true, arName: true, enName: true, warehouseId: true },
    });
    if (!target) throw new AppError("BranchNotFound");
    // نفس الفرع، أو فاتورة مربوطة بمستند تاني على فرعها (طلب مطعم/مغسلة/
    // عرض سعر/صيانة...) نقلها لوحدها يفصلها عن مستندها ← ممنوع
    const blockReason = saleMoveBlockReason(sale, branchId);
    if (blockReason) throw new AppError(blockReason);
    await assertEditable(tx, sale);

    const warehouseId = target.warehouseId ?? (await getMainWarehouseId(tx));
    if (!warehouseId) throw new AppError("WarehouseNotFound");

    // الوردية الجديدة: بس لو الفاتورة كانت على وردية أصلاً (فلوسها في درج)
    let shiftId = null;
    if (sale.shiftId) {
      const open = await tx.shift.findMany({
        where: { branchId: target.id, status: "open" },
        select: { id: true, userId: true },
        orderBy: { id: "desc" },
      });
      shiftId = pickTargetShift(open, user.id);
    }

    // الرقم الجديد من مسلسل الفرع المستهدف (بيتقفل لحد آخر الحفظ)
    const { number, docCode } = await nextNumber(tx, SALE, target.id, sale.date);

    if (warehouseId !== sale.warehouseId) {
      // البضاعة ترجع لمستودع الفرع القديم، وتخرج من مستودع الفرع الجديد
      await reverseMovements(tx, "sale", id, { allowNegative: true });
      await applyMovements(
        tx,
        saleMovements({
          type: SALE,
          id,
          number,
          docCode,
          date: sale.date,
          warehouseId,
          lines: sale.items.filter((l) => l.productId),
        }),
        { allowNegative },
      );
    } else {
      // نفس المستودع: الحركات زي ما هي، رقم المستند عليها يتحدث بس
      await tx.stockMovement.updateMany({
        where: { refType: "sale", refId: id },
        data: { refNo: saleDocNo(SALE, number, docCode) },
      });
    }

    const moved = await tx.sale.update({
      where: { id },
      data: { branchId: target.id, warehouseId, shiftId, number, docCode },
      select: { id: true, number: true, docCode: true, branchId: true },
    });

    // العميل يبقى متاح في الفرع الجديد (لو إتاحته بفروع معينة)
    if (sale.customerId) {
      const customer = await tx.customer.findUnique({
        where: { id: sale.customerId },
        select: { allBranches: true },
      });
      if (customer && !customer.allBranches)
        await tx.customerBranch.upsert({
          where: {
            customerId_branchId: {
              customerId: sale.customerId,
              branchId: target.id,
            },
          },
          create: { customerId: sale.customerId, branchId: target.id },
          update: {},
        });
    }
    // المتابعات والكاش باك المكتسب بالفاتورة: فرعهم يبقى الفرع الجديد
    await tx.followUp.updateMany({
      where: { originSaleId: id },
      data: { branchId: target.id },
    });
    await tx.cashbackCredit.updateMany({
      where: { saleId: id },
      data: { branchId: target.id },
    });

    await tx.auditLog.create({
      data: {
        userId: user.id,
        branchId: target.id,
        action: "moveBranch",
        entity: "sale",
        entityId: id,
        details: {
          fromBranchId: sale.branchId,
          fromBranch: sale.branch?.arName ?? null,
          fromNumber: saleDocNo(SALE, sale.number, sale.docCode),
          toBranchId: target.id,
          toBranch: target.arName,
          toNumber: saleDocNo(SALE, number, docCode),
          fromWarehouseId: sale.warehouseId,
          toWarehouseId: warehouseId,
          fromShiftId: sale.shiftId,
          toShiftId: shiftId,
        },
      },
    });
    return moved;
  }, TX_OPTIONS);
}

// ============================================================
// مرتجع مبيعات (مربوط بفاتورة بيع، بدون حد للمدة)
// - السعر والضريبة من الفاتورة الأصلية
// - العميل النقدي: لازم يُرد له المبلغ كامل
// ============================================================
// بصمة الحفظ: نفس requestId مرتين ← نفس المستند (lib/idempotency)
export function createSaleReturn(data, user) {
  return saveOnce(
    "sale",
    data.requestId,
    user,
    { id: true, number: true, docCode: true },
    () => createSaleReturnNow(data, user),
  );
}

async function createSaleReturnNow(data, user) {
  const currency = await getBaseCurrency();
  const decimals = currency.decimals ?? 2;

  const original = await prisma.sale.findFirst({
    where: { id: data.saleId, type: SALE, ...branchScope(user) },
    select: {
      id: true,
      warehouseId: true,
      customerId: true,
      customerArName: true,
      customerEnName: true,
      customerTaxNo: true,
      isExport: true,
      exportKind: true,
      date: true,
      salesRepId: true,
      totalAmount: true,
      netAmount: true,
      cashbackEarned: true,
      cashbackUsed: true,
      items: { select: { id: true, productId: true, netAmount: true } },
    },
  });
  if (!original) throw new AppError("SaleNotFound");

  const ownIds = new Set(original.items.map((i) => i.id));
  const seen = new Set();
  for (const it of data.items) {
    if (!ownIds.has(it.itemId) || seen.has(it.itemId))
      throw new AppError("ValidationError");
    seen.add(it.itemId);
  }
  const shiftId = await resolveShift(user, false);

  return runTx(async (tx) => {
    // 1) حجز الكميات (لا تتجاوز المتاح)
    // ترتيب ثابت للأقفال (رقم السطر) عشان مرتجعين في نفس اللحظة ميعملوش deadlock
    for (const it of [...data.items].sort((a, b) => a.itemId - b.itemId)) {
      const line = await tx.saleItem.findUnique({
        where: { id: it.itemId },
        select: { qty: true, returnedQty: true },
      });
      const available = qtyMinus(line.qty, line.returnedQty);
      const { count } = await tx.saleItem.updateMany({
        where: {
          id: it.itemId,
          returnedQty: { lte: qtyMinus(line.qty, it.qty) },
        },
        data: { returnedQty: { increment: it.qty } },
      });
      if (count === 0 || it.qty > available) {
        throw new AppError("ReturnQtyExceeded", { available });
      }
    }

    // 2) حساب كل سطر من السطر الأصلي وما رُجّع منه قبل ذلك
    const ids = data.items.map((i) => i.itemId);
    const originals = await tx.saleItem.findMany({
      where: { id: { in: ids } },
    });
    const origById = new Map(originals.map((o) => [o.id, o]));
    const previous = await returnedSums(tx, ids);
    const lines = data.items.map((it) => {
      const o = origById.get(it.itemId);
      const amounts = calcReturnLine(
        originalAmounts(o),
        previous.get(o.id) ?? { qty: 0 },
        it.qty,
        decimals,
      );
      return { o, ...amounts };
    });
    const totals = totalsOf(lines, decimals);
    // الوحدة متقبلش كسور ← كمية المرتجع رقم صحيح
    // (سطر قديم اتباع بكسر قبل قفل الكسور: بيرجع عادي)
    await assertUnitQty(
      lines.map((l) => ({
        productId: l.o.productId,
        unitId: l.o.unitId,
        qty: l.qty,
        factor: n(l.o.factor),
        skip: !isWholeQty(n(l.o.qty)),
      })),
      tx,
    );

    // الأرقام التسلسلية للقطع المرتجعة (لازم تكون مباعة بالسطر الأصلي)
    const returnSerials = await prepareReturnSerials(
      tx,
      data.items.map((it, i) => ({
        o: lines[i].o,
        baseQty: it.qty * n(lines[i].o.factor),
        returnedBaseBefore:
          (previous.get(lines[i].o.id)?.qty ?? 0) * n(lines[i].o.factor),
        serialIds: it.serialIds,
      })),
    );

    // المغسلة (laundryRefund = { methodId, subMethodId } من شاشة الاستلام):
    // نصيب الاشتراك يرجع للرصيد، والباقي بطريقة الاسترداد المختارة
    const laundryRefund = data.laundryRefund
      ? await laundryReturnPlan(tx, original.id, totals.total, decimals)
      : null;
    const refundRows = laundryRefund
      ? [
          ...(laundryRefund.value > 0
            ? [
                {
                  paymentMethodId: data.laundryRefund.subMethodId,
                  amount: laundryRefund.value,
                },
              ]
            : []),
          ...(round(totals.total - laundryRefund.value, decimals) > EPS
            ? [
                {
                  paymentMethodId: data.laundryRefund.methodId,
                  amount: round(totals.total - laundryRefund.value, decimals),
                },
              ]
            : []),
        ]
      : data.payments;
    // كروت الهدايا: نصيبها من المرتجع بيرجع للكرت، والباقي بطريقة الاسترداد المختارة
    const giftBack = await giftReturnPlan(tx, original, totals.total, decimals);
    const giftTotal = round(giftBack.reduce((s, g) => s + g.amount, 0), decimals);
    let cashRoom = round(totals.total - giftTotal, decimals);
    const userRows = giftBack.length
      ? refundRows
          .map((p) => {
            const amount = round(Math.min(n(p.amount), Math.max(0, cashRoom)), decimals);
            cashRoom = round(cashRoom - amount, decimals);
            return { ...p, amount };
          })
          .filter((p) => p.amount > 0)
      : refundRows;
    const giftRows = giftBack.length
      ? [
          {
            paymentMethodId: await giftMethodId(),
            amount: giftTotal,
            reference: giftBack.map((g) => g.code).join(", ").slice(0, 100),
          },
        ]
      : [];
    const { rows: payments, paid } = await preparePayments(
      tx,
      [...userRows, ...giftRows],
      totals.total,
      decimals,
    );
    const remaining = round(totals.total - paid, decimals);
    if (remaining > EPS && !original.customerId) {
      throw new AppError("CashCustomerFullRefund");
    }

    // السنة المالية من تاريخ المرتجع (يوم سابق لمن يملك الصلاحية)
    const { number, docCode } = await nextNumber(
      tx,
      SALE_RETURN,
      user.branch.id,
      data.date && can(user, "salesReturns.changeDate") ? data.date : null,
    );
    // التاريخ: الآن، أو يوم سابق لمن يملك الصلاحية (ولا يسبق الفاتورة)
    const now = today();
    const day =
      data.date && can(user, "salesReturns.changeDate") ? data.date : now;
    if (day > now) {
      throw new AppError("FutureDate", null, { date: "FutureDate" });
    }
    if (day < dayOf(original.date)) {
      throw new AppError("DateBeforeOriginal", null, {
        date: "DateBeforeOriginal",
      });
    }
    const date = day === now ? new Date() : dayToDateTime(day);
    const itemRows = lines.map((l) => {
      const baseQty = round(l.qty * n(l.o.factor), 4);
      return {
        productId: l.o.productId,
        code: l.o.code,
        arName: l.o.arName,
        enName: l.o.enName,
        // المرتجع بياخد ملاحظة السطر الأصلي زي ما هي
        note: l.o.note ?? null,
        unitId: l.o.unitId,
        factor: l.o.factor,
        qty: l.qty,
        baseQty,
        price: l.o.price,
        priceIncludesTax: l.o.priceIncludesTax,
        discountType: l.o.discountType,
        discountValue: l.o.discountValue,
        itemDiscount: l.itemDiscount,
        invoiceDiscount: l.invoiceDiscount,
        taxRate: l.o.taxRate,
        taxCategory: l.o.taxCategory,
        taxExemptionCode: l.o.taxExemptionCode,
        taxExemptionReason: l.o.taxExemptionReason,
        netAmount: l.net,
        taxAmount: l.tax,
        totalAmount: l.total,
        cost: l.o.cost,
        costAmount: round(baseQty * n(l.o.cost), 4),
        returnOfItemId: l.o.id,
        warrantyMonths: l.o.warrantyMonths ?? null,
        warrantyType: l.o.warrantyType ?? null,
        // الفني (عشان المرتجع يتخصم من عمولته)
        technicianId: l.o.technicianId ?? null,
      };
    });
    const { items: returnItems, ...created } = await tx.sale.create({
      data: {
        type: SALE_RETURN,
        number,
        docCode,
        source: "invoice",
        branchId: user.branch.id,
        warehouseId: original.warehouseId,
        shiftId,
        customerId: original.customerId,
        customerArName: original.customerArName,
        customerEnName: original.customerEnName,
        customerTaxNo: original.customerTaxNo,
        isExport: original.isExport,
        date,
        subtotal: totals.subtotal,
        itemsDiscount: totals.itemsDiscount,
        invoiceDiscount: totals.invoiceDiscount,
        netAmount: totals.net,
        taxAmount: totals.tax,
        totalAmount: totals.total,
        paidAmount: paid,
        remainingAmount: remaining,
        tenderedAmount: paid,
        costAmount: round(
          itemRows.reduce((s, r) => s + r.costAmount, 0),
          4,
        ),
        notes: data.notes,
        returnOfId: original.id,
        // المرتجع على مندوب الفاتورة الأصلية (بيتخصم من عمولته)
        salesRepId: original.salesRepId ?? null,
        createdById: user.id,
        requestId: data.requestId ?? null,
        items: { create: itemRows },
        payments: { create: payments },
      },
      select: {
        id: true,
        number: true, docCode: true,
        items: { orderBy: { id: "asc" }, select: { id: true } },
      },
    });
    // المغسلة: الرصيد يرجع للاشتراكات
    if (laundryRefund?.uses.length)
      await applyLaundryReturn(tx, created.id, laundryRefund.uses);
    // الكاش باك (المكتسب يتشال والمصروف يرجع) + كروت الهدايا
    // النسبة من الأصناف اللي ليها كاش باك بس (الباقات مالهاش دعوة بيه)
    const noCb = original.cashbackEarned > 0 || original.cashbackUsed > 0
      ? new Set(await noCashbackProductIds(await enabledModules(), tx))
      : new Set();
    const cbOriginal = original.items
      .filter((i) => !noCb.has(i.productId))
      .reduce((s, i) => s + n(i.netAmount), 0);
    const cbReturned = lines
      .filter((l) => !noCb.has(l.o.productId))
      .reduce((s, l) => s + n(l.net), 0);
    await returnSaleRewards(tx, {
      original,
      returnId: created.id,
      ratio: cbOriginal > 0 ? cbReturned / cbOriginal : 0,
      gifts: giftBack,
      branchId: user.branch.id,
      userId: user.id,
    });
    // الأكل الصحي: مرتجع سطر باقة ← اشتراكاتها اللي مااتصرفش منها تتلغي
    await returnSalePlans(
      tx,
      original.id,
      created.id,
      lines.map((l) => ({ productId: l.o.productId, qty: l.qty })),
    );
    // القطع ترجع "في المحل"
    await attachReturnSerials(
      tx,
      returnItems.map((x) => x.id),
      returnSerials,
    );
    // مرتجع كامل لسطر عليه متابعة ← المتابعة تقف
    await stopForReturn(tx, {
      returnId: created.id,
      lines: lines.map((l) => ({
        itemId: l.o.id,
        fullyReturned:
          (previous.get(l.o.id)?.qty ?? 0) + l.qty >= n(l.o.qty) - EPS,
      })),
      date,
      user,
    });
    // 3) البضاعة ترجع للمستودع
    await applyMovements(
      tx,
      saleMovements({
        type: SALE_RETURN,
        id: created.id,
        number,
        docCode,
        date,
        warehouseId: original.warehouseId,
        lines: itemRows,
        batchFrom: { refType: "sale", refId: original.id },
      }),
      { allowNegative: true },
    );
    await syncRestaurantOrderForSale(tx, original.id);
    return created;
  }, TX_OPTIONS);
}

// حذف مرتجع مبيعات: الكميات ترجع متاحة في الفاتورة، والبضاعة تخرج تاني
export async function deleteSaleReturn(id, user) {
  const allowNegative = await isNegativeStockAllowed();
  return runTx(async (tx) => {
    await assertNotProductionLive(tx);
    const ret = await tx.sale.findFirst({
      where: { id, type: SALE_RETURN, ...branchScope(user) },
      select: {
        id: true,
        shiftId: true,
        returnOfId: true,
        items: { select: { qty: true, returnOfItemId: true } },
      },
    });
    if (!ret) throw new AppError("SaleNotFound");
    await assertNotSigned(tx, ret.id);
    if (ret.shiftId) {
      const shift = await tx.shift.findUnique({
        where: { id: ret.shiftId },
        select: { status: true },
      });
      if (shift?.status !== "open") throw new AppError("SaleShiftClosed");
    }
    // القطع المرتجعة ترجع مباعة (لو متباعتش تاني)
    await restoreReturnSerials(tx, ret.id);
    await resumeAfterReturnDelete(tx, ret.id);
    // الأكل الصحي: الاشتراكات اللي اتلغت بالمرتجع ترجع شغالة
    await restoreReturnPlans(tx, ret.id);
    // الكاش باك وكروت الهدايا: اللي اتعمل بالمرتجع يتشال
    await releaseReturnRewards(tx, ret.id);
    for (const it of ret.items) {
      if (!it.returnOfItemId) continue;
      await tx.saleItem.update({
        where: { id: it.returnOfItemId },
        data: { returnedQty: { decrement: it.qty } },
      });
    }
    await reverseMovements(tx, "sale", id, { allowNegative });
    await tx.sale.delete({ where: { id } });
    if (ret.returnOfId) await syncRestaurantOrderForSale(tx, ret.returnOfId);
    return { deleted: 1, saleId: ret.returnOfId };
  }, TX_OPTIONS);
}

const originalAmounts = (o) => ({
  qty: n(o.qty),
  price: n(o.price),
  itemDiscount: n(o.itemDiscount),
  invoiceDiscount: n(o.invoiceDiscount),
  net: n(o.netAmount),
  tax: n(o.taxAmount),
  total: n(o.totalAmount),
});

async function returnedSums(db, itemIds) {
  if (!itemIds.length) return new Map();
  const groups = await db.saleItem.groupBy({
    by: ["returnOfItemId"],
    where: { returnOfItemId: { in: itemIds } },
    _sum: {
      qty: true,
      itemDiscount: true,
      invoiceDiscount: true,
      netAmount: true,
      taxAmount: true,
      totalAmount: true,
    },
  });
  return new Map(
    groups.map((g) => [
      g.returnOfItemId,
      {
        qty: n(g._sum.qty),
        itemDiscount: n(g._sum.itemDiscount),
        invoiceDiscount: n(g._sum.invoiceDiscount),
        net: n(g._sum.netAmount),
        tax: n(g._sum.taxAmount),
        total: n(g._sum.totalAmount),
      },
    ]),
  );
}

// ============================================================
// القراءة
// ============================================================
const unitSelect = { select: { id: true, arName: true, enName: true } };

// فلتر الفترة (from / to: YYYY-MM-DD، أي واحد فيهم ممكن يكون فاضي)
const dateRangeWhere = (from, to) =>
  from || to
    ? { date: { ...(from ? { gte: dayStart(from) } : {}), ...(to ? { lte: dayEnd(to) } : {}) } }
    : {};

export async function listSales({
  type,
  q = "",
  page = 1,
  pageSize = 20,
  user,
  from = null,
  to = null,
  branchId,
}) {
  const query = q.trim();
  // رقم المستند: في فرع الرمز (DM-SI-5) أو الفرع المختار / فرع المستخدم
  const asNumber = await docNumberWhere(query, user, branchId);
  const scope = branchScope(user);
  const where = {
    type,
    ...scope,
    // من غير «عرض مستندات الآخرين»: مستنداته بس
    ...ownDocs(user, { rep: true }),
    ...(branchId && !scope.branchId ? { branchId } : {}),
    ...dateRangeWhere(from, to),
    ...(query
      ? {
          OR: [
            ...(asNumber ? [asNumber] : []),
            { customerArName: { contains: query } },
            { customerEnName: { contains: query } },
          ],
        }
      : {}),
  };
  const [total, rows] = await Promise.all([
    prisma.sale.count({ where }),
    prisma.sale.findMany({
      where,
      orderBy: { id: "desc" },
      skip: (page - 1) * pageSize,
      take: pageSize,
      select: {
        id: true,
        number: true, docCode: true,
        type: true,
        source: true,
        // فاتورة تصدير (ضريبية / مبسطة)
        isExport: true,
        exportKind: true,
        date: true,
        customerArName: true,
        customerEnName: true,
        totalAmount: true,
        paidAmount: true,
        remainingAmount: true,
        settledAmount: true,
        branch: { select: { arName: true, enName: true } },
        createdBy: { select: { arFullname: true, enFullname: true } },
        returnOf: { select: { id: true, number: true, docCode: true } },
        // المرتجعات بس (الإشعارات مربوطة بنفس العلاقة)
        _count: { select: { returns: { where: { type: SALE_RETURN } } } },
        // فاتورة مستخلص (المقاولات): حجز الضمان مش بيعتبر متأخر في حالة السداد
        constructionCertificate: { select: { retention: true } },
      },
    }),
  ]);
  return {
    total,
    page,
    pageSize,
    rows: rows.map(({ constructionCertificate, ...r }) => ({
      ...r,
      retention: constructionCertificate ? Number(constructionCertificate.retention) : 0,
    })),
  };
}

const saleDetailSelect = {
  // المقاولات (وحدة contracting): فاتورة الدفعة المقدمة / مستخلص ← العقد والمشروع للطباعة
  constructionAdvance: { select: CONTRACT_PRINT_SELECT },
  constructionCertificate: { select: CERT_PRINT_SELECT },
  // فاتورة طلب تفصيل (وحدة tailoring): رقم الطلب والخياط وموعد التسليم للطباعة
  tailorOrder: {
    select: {
      number: true,
      docCode: true,
      deliveryDate: true,
      technician: { select: { arName: true, enName: true } },
    },
  },
  // فاتورة دفعة إيجار (وحدة realEstate): بيانات العقد وفترة السداد للطباعة
  rentInstallment: {
    select: {
      seq: true,
      periodFrom: true,
      periodTo: true,
      contract: {
        select: {
          number: true,
          docCode: true,
          ejarNo: true,
          startDate: true,
          endDate: true,
          units: {
            select: { unit: { select: { unitNo: true, property: { select: { name: true } } } } },
          },
        },
      },
    },
  },
  id: true,
  type: true,
  number: true, docCode: true,
  source: true,
  date: true,
  deliveryDate: true,
  customerId: true,
  customerArName: true,
  customerEnName: true,
  customerTaxNo: true,
  // السيارة (وحدة vehicles)
  vehicleId: true,
  vehiclePlate: true,
  vehicleType: true,
  odometer: true,
  isExport: true,
  exportKind: true,
  discountType: true,
  discountValue: true,
  // الكوبون والكاش باك (وحدات الولاء)
  couponCode: true,
  couponDiscount: true,
  cashbackUsed: true,
  cashbackEarned: true,
  coupon: {
    select: {
      id: true,
      code: true,
      arName: true,
      enName: true,
      discountType: true,
      value: true,
      maxDiscount: true,
      minInvoice: true,
    },
  },
  subtotal: true,
  itemsDiscount: true,
  invoiceDiscount: true,
  netAmount: true,
  taxAmount: true,
  totalAmount: true,
  paidAmount: true,
  remainingAmount: true,
  settledAmount: true,
  tenderedAmount: true,
  changeAmount: true,
  costAmount: true,
  notes: true,
  createdAt: true,
  shiftId: true,
  shift: { select: { id: true, number: true, docCode: true, status: true } },
  branch: {
    select: {
      id: true,
      arName: true,
      enName: true,
      phone: true,
      registrationNo: true,
      logo: true, // شعار الفرع (فاضي = شعار الشركة)
          arTradeName: true, // الاسم التجاري للفرع (فاضي = اسم الشركة)
          enTradeName: true,
      city: true,
      district: true,
      street: true,
      buildingNo: true,
      additionalNo: true,
      postalCode: true,
    },
  },
  warehouseId: true,
  warehouse: { select: { id: true, arName: true, enName: true } },
  createdBy: { select: { arFullname: true, enFullname: true } },
  // المندوب (وحدة salesReps)
  salesRepId: true,
  salesRep: { select: { arFullname: true, enFullname: true } },
  customer: {
    select: {
      id: true,
      code: true,
      phone: true,
      countryCode: true,
      idScheme: true,
      idNumber: true,
      // العنوان الوطني (نموذج A4 ثنائي اللغة)
      city: true,
      district: true,
      street: true,
      buildingNo: true,
      additionalNo: true,
      postalCode: true,
    },
  },
  // المغسلة (وحدة laundry): الطلبات + المخصوم من الاشتراك (للطباعة)
  laundryOrders: { select: { id: true, dailyNo: true, bizDay: true } },
  laundryWalletUses: { select: { credit: true } },
  // المطعم: رقم الطلب ونوعه (صالة / سفري / توصيل / تطبيق) والطاولة (للطباعة)
  restaurantOrder: {
    select: {
      dailyNo: true,
      orderType: true,
      tableNo: true,
      channelOrderNo: true,
      customerName: true,
      phone: true,
      address: true,
      channel: { select: { arName: true, enName: true } },
      driver: { select: { name: true } },
    },
  },
  returnOf: { select: { id: true, number: true, docCode: true, date: true } },
  // المرتجعات والإشعارات على الفاتورة (بتتفصل في getSale)
  returns: {
    orderBy: { id: "asc" },
    select: { id: true, type: true, number: true, docCode: true, date: true, totalAmount: true },
  },
  quotation: { select: { id: true, number: true, docCode: true } },
  // الفاتورة الإلكترونية (الحالة والـ QR الرسمي)
  zatcaDocument: {
    select: {
      status: true,
      kind: true,
      docType: true,
      environment: true,
      icv: true,
      uuid: true,
      qr: true,
      zatcaStatus: true,
      warnings: true,
      errors: true,
      attempts: true,
      acceptedAt: true,
      createdAt: true,
    },
  },
  items: {
    orderBy: { id: "asc" },
    select: {
      id: true,
      productId: true,
      code: true,
      arName: true,
      enName: true,
      note: true,
      unit: unitSelect,
      factor: true,
      qty: true,
      baseQty: true,
      // وحدة التعبئة (السيراميك: الكرتونة 1.44 م²) ← الطباعة بالوحدتين
      // isService: الحرارية مابتكتبش وحدة الخدمة جنب الاسم
      product: {
        select: {
          isService: true,
          baseUnit: {
            select: { arName: true, enName: true, allowDecimals: true },
          },
          productUnits: {
            where: { conversionFactor: { gt: 1 } },
            orderBy: { conversionFactor: "asc" },
            take: 1,
            select: {
              conversionFactor: true,
              unit: { select: { arName: true, enName: true } },
            },
          },
        },
      },
      price: true,
      priceIncludesTax: true,
      discountType: true,
      discountValue: true,
      itemDiscount: true,
      invoiceDiscount: true,
      taxRate: true,
      netAmount: true,
      taxAmount: true,
      totalAmount: true,
      cost: true,
      costAmount: true,
      returnedQty: true,
      // الضمان والأرقام التسلسلية (وحدة serials)
      warrantyMonths: true,
      warrantyType: true,
      // الفني والموعد (وحدة technicians)
      technicianId: true,
      technician: { select: { id: true, arName: true, enName: true } },
      jobAt: true,
      jobAddress: true,
      jobStatus: true,
      jobDoneAt: true,
      jobNote: true,
      // الغيار الجاي (زيت...) للسيارة
      nextKm: true,
      nextDate: true,
      // المتابعة الدورية اللي اتعملت بالسطر (للتعديل والعرض)
      followUps: {
        orderBy: { id: "asc" },
        take: 1,
        select: {
          id: true,
          intervalDays: true,
          place: true,
          address: true,
          locationUrl: true,
          phone: true,
          notes: true,
          status: true,
          nextDate: true,
        },
      },
      serials: {
        orderBy: { id: "asc" },
        select: {
          serialId: true,
          serialText: true,
          serial2Text: true,
          serial: { select: { isUsed: true } },
        },
      },
    },
  },
  payments: {
    orderBy: { id: "asc" },
    select: {
      id: true,
      amount: true,
      reference: true,
      paymentMethodId: true,
      paymentMethod: { select: { arName: true, enName: true, type: true } },
    },
  },
};

// all: من غير قيد «مستنداته بس» (المرتجع على فاتورة أي حد)
export async function getSale(id, type, user, { all = false } = {}) {
  const sale = await prisma.sale.findFirst({
    where: {
      id,
      ...(type ? { type } : {}),
      ...branchScope(user),
      ...(all ? {} : ownDocs(user, { rep: true })),
    },
    select: saleDetailSelect,
  });
  if (!sale) return null;
  const linked = sale.returns ?? [];
  return withPacks({
    ...sale,
    returns: linked.filter((r) => r.type === SALE_RETURN),
    // الإشعارات الدائنة والمدينة على الفاتورة
    // (اسم منفصل: notes = ملاحظات الفاتورة نفسها اللي بتظهر في الطباعة)
    linkedNotes: linked.filter((r) => r.type !== SALE_RETURN),
    laundry: await laundryPrintInfo(sale),
    // الأكل الصحي: إيصال الاستهلاك اللي مع الفاتورة (بيتطبع معاها في نفس الورقة)
    planUsage:
      sale.type === SALE && (await hasModule("mealPlans"))
        ? await usageForSale(sale.id)
        : null,
    rent: rentPrintInfo(sale.rentInstallment),
    rentInstallment: undefined,
    // الكاش باك: رصيد العميل بعد الفاتورة (للطباعة)
    cashbackBalance:
      sale.customerId && sale.type === SALE && (await hasModule("cashback"))
        ? (await cashbackBalance(sale.customerId)).available
        : null,
    contracting: contractingPrintInfo(sale),
    constructionAdvance: undefined,
    constructionCertificate: undefined,
    tailor: sale.tailorOrder
      ? {
          orderNo: formatDocNo("tailorOrder", sale.tailorOrder.number, sale.tailorOrder.docCode),
          deliveryDate: dbDateToDay(sale.tailorOrder.deliveryDate),
          tailorAr: sale.tailorOrder.technician?.arName ?? null,
          tailorEn: sale.tailorOrder.technician?.enName ?? null,
        }
      : null,
    tailorOrder: undefined,
  });
}

// فاتورة دفعة الإيجار: رقم العقد ومدته وفترة السداد والوحدات (للطباعة)
function rentPrintInfo(i) {
  if (!i) return null;
  const c = i.contract;
  return {
    seq: i.seq,
    periodFrom: dbDateToDay(i.periodFrom),
    periodTo: dbDateToDay(i.periodTo),
    contractNo: formatDocNo("rentContract", c.number, c.docCode),
    ejarNo: c.ejarNo,
    startDate: dbDateToDay(c.startDate),
    endDate: dbDateToDay(c.endDate),
    units: c.units.map((u) => `${u.unit.property.name} - ${u.unit.unitNo}`).join("، "),
  };
}

// المغسلة: الفاتورة اتدفعت من الاشتراك ← المخصوم + رصيد العميل الحالي
// (الفاتورة العادية: null)
async function laundryPrintInfo(sale) {
  if (!sale.laundryOrders?.length && !sale.laundryWalletUses?.length)
    return null;
  const used = sale.laundryWalletUses.reduce((s, u) => s + n(u.credit), 0);
  let balance = null;
  // used سالب = مرتجع رجع للاشتراك
  if (used !== 0 && sale.customer?.id) {
    const rows = await prisma.laundryWallet.findMany({
      where: {
        customerId: sale.customer.id,
        status: "active",
        remaining: { gt: 0 },
        OR: [{ expiresAt: null }, { expiresAt: { gte: dayToDbDate(today()) } }],
      },
      select: { remaining: true },
    });
    balance = round(rows.reduce((s, r) => s + n(r.remaining), 0), 2);
  }
  return { walletUsed: round(used, 2), walletBalance: balance };
}

// تعبئة الصنف على كل سطر باسم pack (product بيتساب لشاشة التعديل)
// pack: { baseUnit: { allowDecimals }, productUnits: [{ conversionFactor, unit }] }
export const withPacks = (sale) => ({
  ...sale,
  // isService: الحرارية مابتكتبش وحدة الخدمة جنب الاسم
  items: sale.items.map(({ product, ...i }) => ({
    ...i,
    pack: product,
    isService: Boolean(product?.isService),
  })),
});

// ------------------------------------------------------------
// الكاشير: فاتورة سابقة برقمها (SI-15 أو 15) للعرض وإعادة الطباعة
// في فرع الكاشير بس
// ------------------------------------------------------------
export async function posRecentSales({ q = "" }, user) {
  // الكاشير: فواتير فرعه بس (حتى لو الرقم فيه رمز فرع تاني)
  const ref = await docNumberWhere(q, user);
  if (!ref) return [];
  const rows = await prisma.sale.findMany({
    where: {
      type: SALE,
      number: ref.number,
      branchId: user.branch.id,
      ...ownDocs(user, { rep: true }),
    },
    orderBy: { id: "desc" },
    take: 5,
    select: {
      id: true,
      number: true, docCode: true,
      date: true,
      createdAt: true,
      customerArName: true,
      customerEnName: true,
      customer: { select: { arName: true, enName: true, phone: true } },
      totalAmount: true,
    },
  });
  return rows.map((r) => ({ ...r, totalAmount: Number(r.totalAmount) }));
}

// الكاشير: الفاتورة كاملة للعرض والطباعة (فرع الكاشير بس)
export async function posSaleForPrint(id, user) {
  const sale = await prisma.sale.findFirst({
    where: { id, type: SALE, branchId: user.branch.id, ...ownDocs(user, { rep: true }) },
    select: saleDetailSelect,
  });
  if (!sale) throw new AppError("SaleNotFound");
  return withPacks(sale);
}

// البحث عن فاتورة البيع للمرتجع برقمها (SI-15 أو 15)
export async function findSalesForReturn({ value }, user) {
  const ref = await docNumberWhere(value, user);
  if (!ref) return [];
  return prisma.sale.findMany({
    where: { type: SALE, ...ref, ...branchScope(user) },
    // الرقم بيتكرر بين السنين المالية ← الأحدث الأول
    orderBy: { id: "desc" },
    take: 5,
    select: {
      id: true,
      number: true, docCode: true,
      date: true,
      customerArName: true,
      customerEnName: true,
      totalAmount: true,
    },
  });
}

// فاتورة البيع لشاشة المرتجع: كل سطر ومعه المتاح وما رُجّع منه
export async function getSaleForReturn(id, user) {
  // المرتجع: على فاتورة أي حد في الفرع (حتى من غير «عرض مستندات الآخرين»)
  const sale = await getSale(id, SALE, user, { all: true });
  if (!sale) return null;
  const ids = sale.items.map((i) => i.id);
  const [previous, soldSerials, gift] = await Promise.all([
    returnedSums(prisma, ids),
    soldSerialsByItem(ids),
    // كروت الهدايا: المدفوع بيها، واللي لسه مارجعش للكروت (نصيبها من المرتجع بيرجع للكرت)
    prisma.giftCardUse.aggregate({
      where: { saleId: sale.id, amount: { gt: 0 } },
      _sum: { amount: true },
    }),
  ]);
  const giftPaid = n(gift._sum.amount);
  const giftBack = giftPaid
    ? -n(
        (
          await prisma.giftCardUse.aggregate({
            where: { saleId: { in: sale.returns.map((r) => r.id) }, amount: { lt: 0 } },
            _sum: { amount: true },
          })
        )._sum.amount,
      )
    : 0;
  return {
    ...sale,
    giftPaid,
    giftOpen: round(giftPaid - giftBack, 2),
    items: sale.items.map((i) => ({
      ...i,
      // القطع اللي لسه مباعة بالسطر (تتختار في المرتجع)
      soldSerials: soldSerials.get(i.id) ?? [],
      available: qtyMinus(i.qty, i.returnedQty),
      returned: previous.get(i.id) ?? {
        qty: 0,
        itemDiscount: 0,
        invoiceDiscount: 0,
        net: 0,
        tax: 0,
        total: 0,
      },
    })),
  };
}

// الفاتورة لشاشة التعديل: نفس شكل أصناف شاشة الإضافة (بوحداتها وأسعارها)
export async function getSaleForEdit(id, user) {
  const sale = await getSale(id, SALE, user);
  if (!sale) return null;
  const ctx = await getBranchSaleContext(sale.branch.id);
  const products = await prisma.product.findMany({
    where: { id: { in: [...new Set(sale.items.map((i) => i.productId))] } },
    select: saleProductSelect(ctx),
  });
  const byId = new Map(products.map((p) => [p.id, toSaleProduct(p)]));
  return {
    ...sale,
    hasReturns: sale.returns.length > 0,
    items: sale.items.map((i) => ({ ...i, product: byId.get(i.productId) })),
  };
}
