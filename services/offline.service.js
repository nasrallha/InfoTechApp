import "server-only";
import { prisma } from "@/lib/prisma";
import { can } from "@/lib/permissions";
import { AppError } from "@/lib/errors";
import { sortForSync, resolveTempIds, repairOfflineSalePayload } from "@/lib/offline-queue";
import { formatDocNo } from "@/lib/doc-number";
import {
  getBranchSaleContext,
  saleProductSelect,
  toSaleProduct,
  getSaleCategories,
  getSaleCustomers,
  inBranch,
} from "./sale-catalog.service";
import { getActivePaymentMethods } from "./payment-method.service";
import { getActiveUnits } from "./unit.service";
import { getSystemSettings } from "./system-settings.service";
import { isNegativeStockAllowed } from "./stock.service";
import { getOpenShift } from "./shift.service";
import { createProduct } from "./product.service";
import { createCustomer } from "./customer.service";
import { createSupplier } from "./supplier.service";
import { createSale, createSaleReturn, previewSaleTotals } from "./sale.service";
import { createPurchase, createPurchaseReturn } from "./purchase.service";
import { afterSaleSaved } from "./zatca-invoice.service";
import { partyInBranch } from "@/lib/party-scope";
import {
  createProductSchema,
} from "@/validations/product.schema";
import {
  createCustomerSchema,
  createPartySchema,
} from "@/validations/party.schema";
import { createSaleSchema, createSaleReturnSchema } from "@/validations/sale.schema";
import { createPurchaseSchema, createPurchaseReturnSchema } from "@/validations/purchase.schema";
import { isAnyZatcaActive } from "./zatca.service";
import { enabledModules } from "@/lib/modules";

// ============================================================
// الأوفلاين (مرحلة 1): لقطة آخر اتصال + مزامنة طابور الجهاز
// - اللقطة: أصناف الفرع بأسعارها وأرصدة مستودعه، عملاء، موردين،
//   أقسام، وحدات، طرق دفع، إعدادات - تتخزن في IndexedDB على الجهاز
// - المزامنة: بيانات أساسية الأول وبعدها المستندات بترتيب وقت حدوثها،
//   الرقم الرسمي من مسلسل الفرع وقت المزامنة (بعد آخر فاتورة)،
//   وكل عملية ببصمة UUID فإعادة الإرسال ما تكررش حاجة
// ============================================================

const MAX_PRODUCTS = 20_000;

export async function offlineSnapshot(user) {
  const ctx = await getBranchSaleContext(user.branch.id);
  const [products, categories, customers, suppliers, units, methods, settings, allowNegative, shift, modules] =
    await Promise.all([
      prisma.product.findMany({
        where: inBranch(ctx, { isActive: true }),
        orderBy: { arName: "asc" },
        take: MAX_PRODUCTS,
        select: saleProductSelect(ctx),
      }),
      getSaleCategories(),
      getSaleCustomers(user),
      prisma.supplier.findMany({
        where: { isActive: true, ...partyInBranch(user.branch.id) },
        orderBy: { code: "asc" },
        select: { id: true, code: true, arName: true, enName: true, phone: true, taxNo: true },
      }),
      getActiveUnits(),
      getActivePaymentMethods(),
      getSystemSettings(),
      isNegativeStockAllowed(),
      getOpenShift(user),
      enabledModules().catch(() => []),
    ]);
  // آخر فواتير الفرع (للمرتجع أوفلاين مربوطاً بفاتورته الأصلية)
  const docItems = {
    select: {
      id: true, productId: true, unitId: true, qty: true, factor: true,
      price: true, arName: true, enName: true,
    },
  };
  const [recentSales, recentPurchases] = await Promise.all([
    prisma.sale.findMany({
      where: { type: "sale", branchId: user.branch.id },
      orderBy: { id: "desc" }, take: 200,
      select: { id: true, number: true, docCode: true, date: true, customerId: true, totalAmount: true, items: docItems },
    }),
    prisma.purchase.findMany({
      where: { type: "purchase", branchId: user.branch.id },
      orderBy: { id: "desc" }, take: 200,
      select: { id: true, number: true, docCode: true, date: true, supplierId: true, totalAmount: true, items: docItems },
    }),
  ]);
  const plainDoc = (d) => ({
    ...d,
    date: d.date.toISOString(),
    totalAmount: Number(d.totalAmount),
    items: d.items.filter((i) => i.productId).map((i) => ({
      ...i, qty: Number(i.qty), factor: Number(i.factor), price: Number(i.price),
    })),
  });
  const parentOf = new Map(categories.map((c) => [c.id, c.parentId]));
  // صلاحيات المستخدم المسجل: شاشات الأوفلاين تفتح بنفس صلاحياته
  // (الكارت/الشاشة من غير صلاحية ما يظهروش، والسيرفر بيفحص تاني وقت المزامنة)
  const permissions = {
    productsView: can(user, "products.view"),
    productsCreate: can(user, "products.create"),
    customersView: can(user, "customers.view"),
    customersCreate: can(user, "customers.create"),
    suppliersView: can(user, "suppliers.view"),
    suppliersCreate: can(user, "suppliers.create"),
    salesCreate: can(user, "sales.create"),
    salesPos: can(user, "sales.pos"),
    purchasesCreate: can(user, "purchases.create"),
    saleReturnCreate: can(user, "salesReturns.create"),
    purchaseReturnCreate: can(user, "purchaseReturns.create"),
  };
  const needProducts =
    permissions.productsView || permissions.salesCreate || permissions.salesPos ||
    permissions.purchasesCreate || permissions.saleReturnCreate || permissions.purchaseReturnCreate;
  const needCustomers =
    permissions.customersView || permissions.salesCreate || permissions.salesPos || permissions.saleReturnCreate;
  const needSuppliers =
    permissions.suppliersView || permissions.purchasesCreate || permissions.purchaseReturnCreate;
  return {
    permissions,
    // تاريخ التوريد أوفلاين: حسب إعداد الإعدادات العامة
    showDeliveryDate: settings.showDeliveryDate ?? false,
    takenAt: new Date().toISOString(),
    userId: user.id,
    branch: { id: user.branch.id, arName: user.branch.arName, enName: user.branch.enName },
    warehouseId: ctx.warehouseId,
    shift: shift ? { id: shift.id, number: shift.number } : null,
    allowNegativeStock: allowNegative,
    // الكاشير يظهر أوفلاين بس لو النشاط بيستخدمه (نفس قاعدة القائمة الجانبية)
    cashierEnabled:
      can(user, "sales.pos") &&
      !["laundry", "realEstate", "tailoring", "contracting", "carRental"].some((m) =>
        modules.includes(m),
      ),
    purchaseTaxMode: settings.purchaseTaxMode,
    products: needProducts
      ? products.map((p) => ({
          ...toSaleProduct(p),
          parentCategoryId: parentOf.get(p.categoryId) ?? null,
        }))
      : [],
    categories: needProducts ? categories : [],
    customers: needCustomers ? customers : [],
    suppliers: needSuppliers ? suppliers : [],
    units,
    methods: methods.filter((m) => m.type !== "credit"),
    creditMethod: methods.find((m) => m.type === "credit") ?? null,
    recentSales: permissions.saleReturnCreate ? recentSales.map(plainDoc) : [],
    recentPurchases: permissions.purchaseReturnCreate ? recentPurchases.map(plainDoc) : [],
  };
}

// صلاحية كل نوع عملية (نفس صلاحيات الشاشات الأصلية)
const KIND_PERMISSION = {
  product: "products.create",
  customer: "customers.create",
  supplier: "suppliers.create",
  purchase: "purchases.create",
  saleReturn: "salesReturns.create",
  purchaseReturn: "purchaseReturns.create",
  // البيع: كاشير أو فاتورة حسب المصدر (بيتفحص تحت)
  sale: null,
};

// حجز العملية قبل تنفيذها: صف offline_sync بـentityId=0 معناه "بتتنفذ دلوقتي".
// مزامنتين متوازيتين لنفس UUID: واحدة بس تحجز (unique) والتانية تترفض
// مؤقتاً وتفضل في الطابور، فمفيش مستند يتكرر حتى لو الرد ضاع أو المزامنة بطيئة.
// الحجز القديم (أكتر من 10 دقايق، عملية ماتت في النص) يتحرر ويتعاد تنفيذه،
// والمستندات محمية أصلاً بـrequestId = نفس UUID.
const CLAIM_STALE_MS = 10 * 60 * 1000;
async function claimSync(entry, user) {
  try {
    await prisma.offlineSync.create({
      data: {
        uuid: entry.uuid,
        kind: entry.kind,
        entityId: 0,
        tempId: entry.tempId ?? null,
        deviceId: entry.deviceId ?? null,
        branchId: user.branch.id,
        userId: user.id,
      },
    });
    return true;
  } catch (e) {
    if (e?.code !== "P2002") throw e;
  }
  const existing = await prisma.offlineSync.findUnique({
    where: { uuid: entry.uuid },
    select: { entityId: true, createdAt: true },
  });
  if (!existing || existing.entityId > 0) return false;
  if (Date.now() - new Date(existing.createdAt).getTime() < CLAIM_STALE_MS) return false;
  // حجز ميت: تحرير ذري بشرط إنه لسه نفس الحجز القديم
  const freed = await prisma.offlineSync.deleteMany({
    where: { uuid: entry.uuid, entityId: 0, createdAt: existing.createdAt },
  });
  return freed.count === 1 ? claimSync(entry, user) : false;
}

async function recordSync(entry, user, entityId) {
  await prisma.offlineSync.updateMany({
    where: { uuid: entry.uuid, entityId: 0 },
    data: { entityId },
  });
}

async function releaseClaim(entry) {
  await prisma.offlineSync
    .deleteMany({ where: { uuid: entry.uuid, entityId: 0 } })
    .catch(() => {});
}

// تعارضات المخزون قبل قبول فاتورة بيع أوفلاين (للعرض في نتيجة المزامنة)
async function stockConflicts(user, items) {
  const ctx = await getBranchSaleContext(user.branch.id);
  const ids = [...new Set(items.map((i) => i.productId))];
  const balances = await prisma.stockBalance.findMany({
    where: { warehouseId: ctx.warehouseId, productId: { in: ids } },
    select: { productId: true, qty: true, product: { select: { arName: true, isService: true } } },
  });
  const byId = new Map(balances.map((b) => [b.productId, b]));
  const wanted = new Map();
  for (const l of items) {
    wanted.set(l.productId, (wanted.get(l.productId) ?? 0) + Number(l.qty) * Number(l.factor || 1));
  }
  const conflicts = [];
  for (const [productId, qty] of wanted) {
    const b = byId.get(productId);
    if (b?.product?.isService) continue;
    const available = Number(b?.qty ?? 0);
    if (qty > available) {
      conflicts.push({ productId, arName: b?.product?.arName ?? null, available, wanted: qty });
    }
  }
  return conflicts;
}

async function syncOne(entry, user, mapping) {
  // اتزامنت قبل كده والرد ضاع؟ نرجع نفس النتيجة
  const previous = await prisma.offlineSync.findUnique({
    where: { uuid: entry.uuid },
    select: { entityId: true, kind: true },
  });
  if (previous && previous.entityId > 0) {
    return { uuid: entry.uuid, ok: true, replayed: true, id: previous.entityId, tempId: entry.tempId ?? null };
  }

  // عملية من مستخدم/فرع تاني على نفس الجهاز ما تتزامنش بحساب غير صاحبها
  if (
    (entry.userId != null && entry.userId !== user.id) ||
    (entry.branchId != null && entry.branchId !== user.branch.id)
  ) {
    throw new AppError("OfflineOtherUser");
  }
  const perm = KIND_PERMISSION[entry.kind];
  if (perm && !can(user, perm)) throw new AppError("Forbidden");

  const { payload, missing } = resolveTempIds(entry.payload ?? {}, mapping);
  if (missing.length) {
    const err = new AppError("OfflineDependencyMissing");
    err.details = { missing };
    throw err;
  }

  if (entry.kind === "product") {
    const data = createProductSchema.parse({
      ...payload,
      // الكود المؤقت من الجهاز ما يبقاش كود رسمي لو اتعمل أوفلاين من غير كود
      code: payload.code && !String(payload.code).startsWith("OFF-") ? payload.code : "",
      zatcaLinked: await isAnyZatcaActive(),
    });
    const created = await createProduct(data, user);
    await recordSync(entry, user, created.id);
    return { uuid: entry.uuid, ok: true, id: created.id, tempId: entry.tempId ?? null };
  }
  if (entry.kind === "customer") {
    const created = await createCustomer(createCustomerSchema.parse(payload), user);
    await recordSync(entry, user, created.id);
    return { uuid: entry.uuid, ok: true, id: created.id, tempId: entry.tempId ?? null };
  }
  if (entry.kind === "supplier") {
    const created = await createSupplier(createPartySchema.parse(payload), user);
    await recordSync(entry, user, created.id);
    return { uuid: entry.uuid, ok: true, id: created.id, tempId: entry.tempId ?? null };
  }
  if (entry.kind === "sale") {
    const source = payload.source === "pos" ? "pos" : "invoice";
    if (!can(user, source === "pos" ? "sales.pos" : "sales.create")) {
      throw new AppError("Forbidden");
    }
    const conflicts = await stockConflicts(user, payload.items ?? []);
    // إصلاح بيع نقدي عالق من النسخة القديمة (طريقة دفع مختارة والمدفوعات
    // فاضية فاترفض آجل من غير عميل): المقصود نقدي مدفوع بالإجمالي
    let salePayload = payload;
    const paidSoFar = (payload.payments ?? []).reduce((s, x) => s + Number(x.amount || 0), 0);
    if (!payload.customerId && paidSoFar <= 0) {
      const methods = await getActivePaymentMethods();
      const { total } = await previewSaleTotals(
        createSaleSchema.parse({ ...payload, requestId: entry.uuid }),
        user,
      ).catch(() => ({ total: 0 }));
      salePayload = repairOfflineSalePayload(payload, {
        methods: methods.filter((m) => m.type !== "credit"),
        total,
      });
    }
    const data = createSaleSchema.parse({ ...salePayload, requestId: entry.uuid });
    const created = await createSale(data, user, {
      offline: { at: entry.createdAt, shiftId: entry.shiftId ?? null },
    });
    await recordSync(entry, user, created.id);
    // الزكاة بعد الحفظ زي البيع العادي (الرقم الرسمي اتعين خلاص)
    const zatca = await afterSaleSaved(created.id, { background: true }).catch(() => null);
    return {
      uuid: entry.uuid,
      ok: true,
      id: created.id,
      tempNumber: entry.tempNumber ?? null,
      number: formatDocNo("sale", created.number, created.docCode),
      conflicts,
      zatca: zatca?.status ?? null,
    };
  }
  if (entry.kind === "purchase") {
    const data = createPurchaseSchema.parse({ ...payload, requestId: entry.uuid });
    const created = await createPurchase(data, user, {
      offline: { at: entry.createdAt },
    });
    await recordSync(entry, user, created.id);
    return {
      uuid: entry.uuid,
      ok: true,
      id: created.id,
      tempNumber: entry.tempNumber ?? null,
      number: formatDocNo("purchase", created.number, created.docCode),
    };
  }
  if (entry.kind === "saleReturn" || entry.kind === "purchaseReturn") {
    const isSale = entry.kind === "saleReturn";
    const docId = isSale ? payload.saleId : payload.purchaseId;
    // سطور المرتجع من فاتورة أوفلاين: مفيش itemId رسمي لسه،
    // بنربطها بسطور الفاتورة الأصلية بالصنف بعد ما اتزامنت
    let items = payload.items ?? [];
    if (items.some((l) => !l.itemId)) {
      const original = isSale
        ? await prisma.sale.findUnique({ where: { id: docId }, select: { items: { select: { id: true, productId: true, unitId: true } } } })
        : await prisma.purchase.findUnique({ where: { id: docId }, select: { items: { select: { id: true, productId: true, unitId: true } } } });
      const byProduct = new Map((original?.items ?? []).map((i) => [`${i.productId}:${i.unitId}`, i.id]));
      items = items.map((l) => ({
        ...l,
        itemId: l.itemId ?? byProduct.get(`${l.productId}:${l.unitId}`),
      }));
      if (items.some((l) => !l.itemId)) throw new AppError("OfflineDependencyMissing");
    }
    const clean = { ...payload, items: items.map(({ itemId, qty }) => ({ itemId, qty })) };
    const created = isSale
      ? await createSaleReturn(createSaleReturnSchema.parse({ ...clean, requestId: entry.uuid }), user)
      : await createPurchaseReturn(createPurchaseReturnSchema.parse({ ...clean, requestId: entry.uuid }), user);
    await recordSync(entry, user, created.id);
    // مرتجع البيع: إشعار دائن للزكاة بعد الحفظ زي المرتجع العادي
    const zatca = isSale
      ? await afterSaleSaved(created.id, { background: true }).catch(() => null)
      : null;
    return {
      uuid: entry.uuid,
      ok: true,
      id: created.id,
      tempNumber: entry.tempNumber ?? null,
      number: formatDocNo(isSale ? "saleReturn" : "return", created.number, created.docCode),
      zatca: zatca?.status ?? null,
    };
  }
  throw new AppError("ValidationError");
}

// مزامنة دفعة من طابور الجهاز: كل عملية لوحدها، اللي يفشل يفضل في
// الطابور برسالة خطأه والباقي يكمل (بيع ما يضيعش عشان عملية تانية)
export async function syncOffline(entries, user) {
  const mapping = {};
  // خريطة المعرفات المؤقتة من مزامنات سابقة (جهاز بعت قبل كده ولسه عنده مستندات)
  const known = await prisma.offlineSync.findMany({
    where: { userId: user.id, tempId: { not: null } },
    select: { tempId: true, entityId: true },
    orderBy: { id: "desc" },
    take: 1000,
  });
  for (const k of known) if (!(k.tempId in mapping)) mapping[k.tempId] = k.entityId;

  const results = [];
  for (const entry of sortForSync(entries)) {
    try {
      // حجز UUID قبل التنفيذ: نفس العملية ما تتنفذش مرتين بالتوازي أبداً
      const claimed = await claimSync(entry, user);
      if (!claimed) {
        const done = await prisma.offlineSync.findUnique({
          where: { uuid: entry.uuid },
          select: { entityId: true },
        });
        if (done && done.entityId > 0) {
          if (entry.tempId != null) mapping[entry.tempId] = done.entityId;
          results.push({ uuid: entry.uuid, ok: true, replayed: true, id: done.entityId, tempId: entry.tempId ?? null });
        } else {
          // لسه بتتنفذ في مزامنة تانية: تفضل في الطابور والمحاولة الجاية
          // تلاقيها متزامنة (replayed) من غير ما تتعمل مرتين
          results.push({ uuid: entry.uuid, ok: false, error: "OfflineSyncInProgress" });
        }
        continue;
      }
      let r;
      try {
        r = await syncOne(entry, user, mapping);
      } catch (error) {
        await releaseClaim(entry);
        throw error;
      }
      if (r.tempId != null && r.id) mapping[r.tempId] = r.id;
      results.push(r);
    } catch (error) {
      results.push({
        uuid: entry.uuid,
        ok: false,
        error: error instanceof AppError ? error.code : "UnexpectedError",
        details: error?.details ?? null,
        fieldErrors: error?.fieldErrors ?? null,
      });
    }
  }
  return { results, mapping };
}
