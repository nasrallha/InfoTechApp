import "server-only";
import { prisma } from "@/lib/prisma";
import { AppError } from "@/lib/errors";
import { assertModule } from "@/lib/modules";
import { can } from "@/lib/permissions";
import { runTx } from "@/lib/transaction";
import { dbDateToDay } from "@/lib/dates";
import {
  feeLinePrice,
  lineGross,
  linePrice,
  lineNote,
  piecesText,
  restaurantFees,
} from "@/lib/restaurant-calc";
import {
  getBranchSaleContext,
  inBranch,
  saleProductSelect,
  toSaleProduct,
} from "./sale-catalog.service";
import { ensureFeeProducts, getRestaurantSettings } from "./restaurant.service";
import { nextDailyNo, orderFields } from "./restaurant-link.service";
import { branchPrinters } from "./restaurant-printer.service";
import { branchTables } from "./restaurant-table.service";
import { activeDrawer, ensureAutoShiftTransition } from "./shift.service";
import { logAudit } from "@/lib/audit";
import { resolveBranchPrice, resolveRestaurantFees } from "@/lib/restaurant-mode";

// ============================================================
// كاشير المطعم
// - المنيو بشكل أصناف الكاشير (عشان السلة والضريبة زي أي صنف) + أحجامه وإضافاته
// - السيرفر بيحسب أسعار السطور والرسوم من جديد (الشاشة ما تقدرش تبعت أسعار)
// - الطاولة المفتوحة: طلب من غير فاتورة (سطوره في lines) لحد الحساب
// ============================================================

const n = (v) => Number(v ?? 0);
const orderBy = [{ sortOrder: "asc" }, { id: "asc" }];
const nameSel = { id: true, arName: true, enName: true };

export async function getRestaurantPosCatalog(user) {
  await assertModule("restaurant");
  // أصناف الرسوم لازم تكون موجودة قبل الكاشير (سطور الخدمة / التوصيل / التبغ)
  await ensureFeeProducts();
  const ctx = await getBranchSaleContext(user.branch.id);
  const [items, sizes, groups, channels, drivers, settings, printers, tables] =
    await Promise.all([
    prisma.restaurantItem.findMany({
      // منيو الفرع: الأصناف المتاحة في مستودعه بس
      where: { product: inBranch(ctx, { isActive: true }) },
      orderBy: [{ sortOrder: "asc" }, { productId: "asc" }],
      select: {
        productId: true,
        isTobacco: true,
        askPieces: true,
        product: { select: saleProductSelect(ctx) },
        sizes: { select: { sizeId: true, price: true } },
        groups: { orderBy: { sortOrder: "asc" }, select: { groupId: true } },
        channelPrices: {
          select: { channelId: true, sizeId: true, price: true },
        },
        branchAvailability: { where: { branchId: user.branch.id }, select: { isAvailable: true } },
        branchPrices: { where: { branchId: user.branch.id }, select: { sizeId: true, price: true } },
      },
    }),
    prisma.restaurantSize.findMany({
      where: { isActive: true },
      orderBy,
      select: nameSel,
    }),
    prisma.restaurantModifierGroup.findMany({
      where: { isActive: true },
      orderBy,
      select: {
        ...nameSel,
        minSelect: true,
        maxSelect: true,
        modifiers: {
          where: { isActive: true },
          orderBy,
          select: { ...nameSel, price: true },
        },
      },
    }),
    prisma.salesChannel.findMany({
      where: { isActive: true },
      orderBy,
      select: { ...nameSel, markupType: true, markupValue: true },
    }),
    prisma.restaurantDriver.findMany({
      where: { isActive: true },
      orderBy: { name: "asc" },
      select: { id: true, name: true, phone: true },
    }),
    getRestaurantSettings(),
    // طابعات الفرع (تقسيم تذكرة التحضير)
    branchPrinters(user.branch.id),
    // طاولات الفرع (والمشغول منها دلوقتي)
    branchTables(user.branch.id),
  ]);

  // الطاولة الافتراضية: لو من فرع تاني ← الطاولة اللي بنفس الاسم في الفرع ده
  let defaultTableId = settings.defaultTableId;
  if (defaultTableId && !tables.some((x) => x.id === defaultTableId)) {
    const def = await prisma.restaurantTable.findUnique({
      where: { id: defaultTableId },
      select: { name: true },
    });
    defaultTableId = tables.find((x) => x.name === def?.name)?.id ?? null;
  }

  // أصناف الرسوم بشكل أصناف الكاشير (سطور الفاتورة)
  const feeIds = Object.values(settings.feeProducts).filter(Boolean);
  const feeRows = feeIds.length
    ? await prisma.product.findMany({
        where: { id: { in: feeIds } },
        select: saleProductSelect(ctx),
      })
    : [];
  const feeById = new Map(feeRows.map((p) => [p.id, toSaleProduct(p)]));
  const fee = (id) => (id ? (feeById.get(id) ?? null) : null);

  const activeSizes = new Set(sizes.map((s) => s.id));
  return {
    items: items.filter((i) => i.branchAvailability[0]?.isAvailable !== false).map((i) => {
      const product = toSaleProduct(i.product);
      const bp = i.branchPrices.map((x) => ({ productId: i.productId, branchId: user.branch.id, sizeId: x.sizeId, price: n(x.price) }));
      product.units[0].price = resolveBranchPrice(bp, i.productId, user.branch.id, 0, product.units[0].price);
      return {
        productId: i.productId,
        isTobacco: i.isTobacco,
        askPieces: i.askPieces,
        categoryId: product.categoryId ?? i.product.categoryId ?? null,
        product,
        price: product.units[0].price,
        sizes: i.sizes
          .filter((s) => activeSizes.has(s.sizeId))
          .map((s) => ({ sizeId: s.sizeId, price: resolveBranchPrice(bp, i.productId, user.branch.id, s.sizeId, n(s.price)) })),
        groupIds: i.groups.map((g) => g.groupId),
        channelPrices: i.channelPrices.map((p) => ({
          channelId: p.channelId,
          sizeId: p.sizeId,
          price: n(p.price),
        })),
      };
    }),
    sizes,
    groups: groups.map((g) => ({
      ...g,
      modifiers: g.modifiers.map((m) => ({ ...m, price: n(m.price) })),
    })),
    channels: channels.map((c) => ({ ...c, markupValue: n(c.markupValue) })),
    drivers,
    printers,
    tables,
    settings: {
      serviceType: settings.serviceType,
      servicePercent: settings.servicePercent,
      tobaccoType: settings.tobaccoType,
      defaultOrderType: settings.defaultOrderType,
      defaultTableId,
      serviceDineInOnly: settings.serviceDineInOnly,
      deliveryFee: settings.deliveryFee,
      tobaccoPercent: settings.tobaccoPercent,
    },
    fees: {
      service: fee(settings.feeProducts.service),
      delivery: fee(settings.feeProducts.delivery),
      tobacco: fee(settings.feeProducts.tobacco),
    },
  };
}

// ------------------------------------------------------------
// سطور الفاتورة من سطور الكاشير (الأسعار والرسوم من السيرفر)
// lines: [{ productId, sizeId, modifierIds, qty, notes, discountType, discountValue }]
// ------------------------------------------------------------
export async function buildRestaurantSale(d, user) {
  await assertModule("restaurant");
  const ctx = await getBranchSaleContext(user.branch.id);
  const productIds = [...new Set(d.lines.map((l) => l.productId))];
  const [items, sizes, groups, channel, settings] = await Promise.all([
    prisma.restaurantItem.findMany({
      where: { productId: { in: productIds } },
      select: {
        productId: true,
        isTobacco: true,
        askPieces: true,
        product: { select: saleProductSelect(ctx) },
        sizes: { select: { sizeId: true, price: true } },
        groups: { select: { groupId: true } },
        channelPrices: {
          select: { channelId: true, sizeId: true, price: true },
        },
        branchAvailability: { where: { branchId: user.branch.id }, select: { isAvailable: true } },
        branchPrices: { where: { branchId: user.branch.id }, select: { sizeId: true, price: true } },
      },
    }),
    prisma.restaurantSize.findMany({ select: { ...nameSel, isActive: true } }),
    prisma.restaurantModifierGroup.findMany({
      select: {
        id: true,
        isActive: true,
        minSelect: true,
        maxSelect: true,
        modifiers: { select: { ...nameSel, price: true, isActive: true } },
      },
    }),
    d.orderType === "app" && d.channelId
      ? prisma.salesChannel.findFirst({
          where: { id: d.channelId, isActive: true },
          select: { id: true, markupType: true, markupValue: true },
        })
      : null,
    getRestaurantSettings(),
  ]);
  if (d.orderType === "app" && !channel)
    throw new AppError("RestaurantChannelRequired");
  if (d.orderType === "delivery" && d.driverId) {
    const ok = await prisma.restaurantDriver.count({
      where: { id: d.driverId, isActive: true },
    });
    if (!ok) throw new AppError("RestaurantDriverNotFound");
  }
  const itemById = new Map(items.map((i) => [i.productId, i]));
  const sizeById = new Map(sizes.map((s) => [s.id, s]));
  const groupById = new Map(groups.map((g) => [g.id, g]));
  const ch = channel
    ? { ...channel, markupValue: n(channel.markupValue) }
    : null;

  const saleItems = [];
  const priced = [];
  const feeBase = [];
  // الأكل الصحي: السطور المصروفة من الباقة (برّه الفاتورة)
  const planLines = [];
  // الإجمالي التقريبي بالضريبة (للطلب الأونلاين قبل الفاتورة)
  let estimated = 0;
  const withTax = (amount, rate, inclusive) =>
    inclusive ? amount : amount * (1 + (Number(rate) || 0) / 100);
  for (const l of d.lines) {
    const it = itemById.get(l.productId);
    if (!it || it.branchAvailability[0]?.isAvailable === false) throw new AppError("RestaurantItemNotFound");
    const product = toSaleProduct(it.product);
    if (!product.isActive && product.isActive !== undefined) throw new AppError("RestaurantItemNotFound");
    const bp = it.branchPrices.map((x) => ({ productId: it.productId, branchId: user.branch.id, sizeId: x.sizeId, price: n(x.price) }));
    const unit = product.units[0];
    const item = {
      price: resolveBranchPrice(bp, it.productId, user.branch.id, 0, unit.price),
      sizes: it.sizes.filter((s) => sizeById.get(s.sizeId)?.isActive).map((s) => ({ sizeId: s.sizeId, price: resolveBranchPrice(bp, it.productId, user.branch.id, s.sizeId, n(s.price)) })),
      channelPrices: it.channelPrices.map((p) => ({
        channelId: p.channelId,
        sizeId: p.sizeId,
        price: n(p.price),
      })),
    };
    // الحجم: لازم لو الصنف ليه أحجام، ومن أحجامه
    const sizeId = l.sizeId || 0;
    if (item.sizes.length && !item.sizes.some((s) => s.sizeId === sizeId))
      throw new AppError("RestaurantSizeRequired", [product]);
    if (!item.sizes.length && sizeId) throw new AppError("RestaurantSizeNotFound");
    // الإضافات: من مجموعات الصنف، وبحدود كل مجموعة
    const mods = [];
    const perGroup = new Map();
    const itemGroups = new Set(it.groups.map((g) => g.groupId));
    for (const mid of new Set(l.modifierIds)) {
      let found = null;
      for (const gid of itemGroups) {
        const m = groupById.get(gid)?.modifiers.find((x) => x.id === mid);
        if (m) {
          found = { ...m, groupId: gid };
          break;
        }
      }
      if (!found || !found.isActive || !groupById.get(found.groupId)?.isActive) throw new AppError("RestaurantModifierNotFound");
      mods.push(found);
      perGroup.set(found.groupId, (perGroup.get(found.groupId) ?? 0) + 1);
    }
    for (const gid of itemGroups) {
      const g = groupById.get(gid);
      const c = perGroup.get(gid) ?? 0;
      const activeCount = g.modifiers.filter((m) => m.isActive).length;
      if (c < Math.min(g.minSelect, activeCount) || (g.maxSelect && c > g.maxSelect))
        throw new AppError("RestaurantModifiersInvalid", [product]);
    }
    const menuPrice = linePrice(
      item,
      sizeId,
      mods.map((m) => ({ price: n(m.price) })),
      ch,
    );
    // سعر معدّل: بصلاحية تغيير سعر البيع بس (الطلب الأونلاين مالوش صلاحيات)
    // ومن الباقة: السعر من المنيو دايماً
    const custom =
      l.price != null && !l.fromPlan && Math.abs(l.price - menuPrice) > 0.0001
        ? Math.round(l.price * 10000) / 10000
        : null;
    if (custom != null && !can(user, "sales.changePrice"))
      throw new AppError("PriceChangeNotAllowed");
    const price = custom ?? menuPrice;
    // الكمية بكسور للأصناف بالوزن بس (السمك)، والباقي أرقام صحيحة (الشيشة...)
    if (!it.askPieces && !Number.isInteger(l.qty))
      throw new AppError("RestaurantQtyWhole", [product]);
    // عدد الحبات (السمك...) أول الوصف عشان التحضير
    const pieces = it.askPieces && l.pieces ? piecesText(l.pieces) : null;
    const note = lineNote(
      [pieces, sizeId ? sizeById.get(sizeId)?.arName : null]
        .filter(Boolean)
        .join(" · ") || null,
      mods.map((m) => m.arName),
      l.notes,
    );
    // من الباقة: الوجبة على الباقة (بأصغر حجم من غير إضافات)، والفرق سطر في الفاتورة
    if (l.fromPlan) {
      if (!Number.isInteger(l.qty)) throw new AppError("MealPlanQtyWhole", [product]);
      const covered = Math.min(
        ...(item.sizes.length
          ? item.sizes.map((s) => linePrice(item, s.sizeId, [], ch))
          : [linePrice(item, 0, [], ch)]),
      );
      planLines.push({ productId: product.id, qty: l.qty, note: note || null });
      const extra = Math.round((price - covered) * 100) / 100;
      if (!(extra > 0)) continue;
      saleItems.push({
        productId: product.id,
        unitId: unit.unit.id,
        qty: l.qty,
        price: extra,
        discountType: "amount",
        discountValue: 0,
        note: lineNote(note || null, [], "فرق على الباقة") || null,
      });
      priced.push({ productId: product.id, price: extra });
      estimated += withTax(extra * l.qty, product.taxRate, product.priceIncludesTax);
      feeBase.push({
        amount: lineGross({
          price: extra,
          qty: l.qty,
          taxRate: product.taxRate,
          inclusive: product.priceIncludesTax,
        }),
        qty: l.qty,
        isTobacco: it.isTobacco,
      });
      continue;
    }
    saleItems.push({
      productId: product.id,
      unitId: unit.unit.id,
      qty: l.qty,
      price,
      discountType: l.discountType ?? "amount",
      discountValue: l.discountValue ?? 0,
      note: note || null,
    });
    priced.push({ productId: product.id, price });
    const lineDisc = l.discountType === "percent" ? (price * l.qty * (l.discountValue ?? 0)) / 100 : (l.discountValue ?? 0);
    estimated += withTax(Math.max(price * l.qty - lineDisc, 0), product.taxRate, product.priceIncludesTax);
    const discount =
      l.discountType === "percent"
        ? (price * l.qty * (l.discountValue ?? 0)) / 100
        : (l.discountValue ?? 0);
    feeBase.push({
      amount: lineGross({
        price,
        qty: l.qty,
        taxRate: product.taxRate,
        inclusive: product.priceIncludesTax,
        discount,
      }),
      qty: l.qty,
      isTobacco: it.isTobacco,
    });
  }

  // الرسوم: سطور بأصناف الرسوم (السعر من غير ضريبة)
  const resolvedFees = resolveRestaurantFees({ settings, orderType: d.orderType, serviceType: d.serviceType, servicePercent: d.servicePercent, deliveryFee: d.deliveryFee, canFees: can(user, "restaurant.fees") });
  const fees = restaurantFees(feeBase, {
    orderType: d.orderType,
    serviceType: resolvedFees.serviceType,
    servicePercent: resolvedFees.servicePercent,
    serviceDineInOnly: settings.serviceDineInOnly,
    deliveryFee: resolvedFees.deliveryFee,
    tobaccoType: settings.tobaccoType,
    tobaccoPercent: settings.tobaccoPercent,
  });
  const feeProductIds = settings.feeProducts;
  for (const kind of ["tobacco", "service", "delivery"]) {
    const amount = fees[kind];
    if (!(amount > 0)) continue;
    const pid = feeProductIds[kind];
    if (!pid) throw new AppError("RestaurantFeeProductMissing");
    const p = await prisma.product.findUnique({
      where: { id: pid },
      select: saleProductSelect(ctx),
    });
    if (!p) throw new AppError("RestaurantFeeProductMissing");
    const fp = toSaleProduct(p);
    // المبلغ الشامل ← سعر من غير ضريبة (صنف الرسوم سعره من غير ضريبة)
    const price = feeLinePrice(amount, fees.inclusive[kind], fp.taxRate);
    saleItems.push({
      productId: fp.id,
      unitId: fp.units[0].unit.id,
      qty: 1,
      price,
      discountType: "amount",
      discountValue: 0,
      note: null,
    });
    priced.push({ productId: fp.id, price });
    estimated += withTax(price, fp.taxRate, fp.priceIncludesTax);
  }
  return {
    items: saleItems,
    planLines,
    restaurantPrices: priced,
    // أصناف الرسوم: بره خصم الفاتورة
    feeProductIds: Object.values(feeProductIds).filter(Boolean),
    fees,
    estimatedTotal: Math.round(Math.max(estimated - (d.discountType === "percent" ? estimated * (d.discountValue||0)/100 : (d.discountValue||0)), 0) * 100) / 100,
    resolvedFees,
  };
}

// ------------------------------------------------------------
// الطاولات المفتوحة (الصالة): حفظ الطلب من غير فاتورة
// ------------------------------------------------------------
// الكاشير شغال على الورديات: الطاولة زي الفاتورة لازم وردية مفتوحة على نفس الفرع
async function assertOpenShift(user) {
  await ensureAutoShiftTransition(user, user.branch.id);
  const shift = await activeDrawer(user);
  if (!shift) throw new AppError("ShiftRequired");
  if (shift.branchId !== user.branch.id) throw new AppError("ShiftOtherBranch");
}

export async function assertTableUsable(tx, d, user, excludeOrderId = null) {
  if (d.orderType !== "dinein" || !d.tableId) return null;
  const rows = await tx.$queryRaw`SELECT id, branchId, isActive FROM restaurant_tables WHERE id = ${d.tableId} FOR UPDATE`;
  const t = rows[0];
  if (!t || Number(t.branchId) !== user.branch.id || !t.isActive) throw new AppError("RestaurantTableTaken");
  const other = await tx.restaurantOrder.findFirst({ where: { tableId: d.tableId, branchId: user.branch.id, status: "open", ...(excludeOrderId ? { id: { not: excludeOrderId } } : {}) }, select: { id: true } });
  if (other) throw new AppError("RestaurantTableTaken");
  return t;
}

export async function saveOpenOrder(d, user) {
  await assertModule("restaurant");
  await assertOpenShift(user);
  const built = await buildRestaurantSale(d, user);
  const data = { ...orderFields({ ...d, ...built.resolvedFees }), orderLines: d.lines, total: built.estimatedTotal };
  const order = await runTx(async (tx) => {
    await assertTableUsable(tx, d, user, d.orderId ?? null);
    if (d.orderId) {
      const { count } = await tx.restaurantOrder.updateMany({
        where: { id: d.orderId, status: "open", branchId: user.branch.id, ...(d.version != null ? { version: d.version } : {}) },
        data: { ...data, version: { increment: 1 } },
      });
      if (!count) throw new AppError("RestaurantOrderNotOpen");
      return { id: d.orderId };
    }
    const no = await nextDailyNo(tx, user.branch.id);
    return tx.restaurantOrder.create({ data: { ...data, status: "open", branchId: user.branch.id, ...no, createdById: user.id }, select: { id: true } });
  });
  return getOrder(order.id);
}

const orderSelect = {
  id: true,
  dailyNo: true,
  bizDay: true,
  orderType: true,
  status: true,
  tableNo: true,
  tableId: true,
  partySize: true,
  channelId: true,
  channelOrderNo: true,
  driverId: true,
  customerId: true,
  customerName: true,
  phone: true,
  address: true,
  deliveryFee: true,
  serviceType: true,
  servicePercent: true,
  orderLines: true,
  total: true,
  saleId: true,
  createdAt: true,
  source: true,
  pickupAt: true,
  pickupMode: true,
  carInfo: true,
  notes: true,
  version: true,
  cancelReason: true,
  channel: { select: nameSel },
  driver: { select: { id: true, name: true } },
};
const toOrder = (o) => ({
  ...o,
  bizDay: dbDateToDay(o.bizDay),
  deliveryFee: n(o.deliveryFee),
  servicePercent: n(o.servicePercent),
  total: n(o.total),
  orderLines: undefined,
  lines: Array.isArray(o.orderLines) ? o.orderLines : [],
});

async function getOrder(id) {
  const o = await prisma.restaurantOrder.findUnique({
    where: { id },
    select: orderSelect,
  });
  return o ? toOrder(o) : null;
}

// طلبات اليوم في الفرع (المفتوحة الأول) + البحث برقم الطلب / الطاولة
export async function listTodayOrders({ q }, user) {
  await assertModule("restaurant");
  const since = new Date(Date.now() - 36 * 3600 * 1000);
  const text = (q ?? "").trim();
  const rows = await prisma.restaurantOrder.findMany({
    where: {
      branchId: user.branch.id,
      ...(text
        ? /^\d+$/.test(text)
          ? { OR: [{ dailyNo: Number(text) }, { tableNo: text }] }
          : { OR: [{ tableNo: text }, { customerName: { contains: text } }] }
        : {
            OR: [
              { status: { in: ["open", "pending"] } },
              { createdAt: { gte: since } },
            ],
          }),
    },
    orderBy: { id: "desc" },
    take: 100,
    select: orderSelect,
  });
  // الأونلاين الجديد الأول، بعده المفتوح، بعده الباقي
  const rank = { pending: 0, open: 1 };
  return rows
    .map(toOrder)
    .sort((a, b) => (rank[a.status] ?? 2) - (rank[b.status] ?? 2));
}

export async function cancelOpenOrder(id, reason, user) {
  await assertModule("restaurant");
  if (!can(user, "restaurant.cancelOrder")) throw new AppError("Forbidden");
  await assertOpenShift(user);
  const before = await prisma.restaurantOrder.findFirst({ where: { id, status: "open", branchId: user.branch.id }, select: { total: true, dailyNo: true } });
  const { count } = await prisma.restaurantOrder.updateMany({ where: { id, status: "open", branchId: user.branch.id }, data: { status: "cancelled", cancelReason: reason, cancelledById: user.id, cancelledAt: new Date() } });
  if (!count) throw new AppError("RestaurantOrderNotOpen");
  await logAudit(user, "restaurant.cancelOrder", "restaurantOrder", id, { reason, total: n(before?.total), dailyNo: before?.dailyNo });
  return { id };
}

// ------------------------------------------------------------
// الطلب الأونلاين عند الكاشير: قبول (يبقى مفتوح للحساب) / رفض + عدد الجديد
// ------------------------------------------------------------
export async function acceptOnlineOrder(id, user) {
  await assertModule("restaurant");
  await assertOpenShift(user);
  const pending = await prisma.restaurantOrder.findFirst({ where: { id, status: "pending", branchId: user.branch.id }, select: { tableId: true, orderType: true } });
  if (pending?.tableId) await runTx((tx) => assertTableUsable(tx, pending, user, id));
  const { count } = await prisma.restaurantOrder.updateMany({
    where: { id, status: "pending", branchId: user.branch.id },
    data: { status: "open" },
  });
  if (!count) throw new AppError("RestaurantOrderNotPending");
  return getOrder(id);
}

export async function rejectOnlineOrder(id, reason, user) {
  await assertModule("restaurant");
  if (!can(user, "restaurant.cancelOrder")) throw new AppError("Forbidden");
  const before = await prisma.restaurantOrder.findFirst({ where: { id, status: "pending", branchId: user.branch.id }, select: { total: true, dailyNo: true } });
  const { count } = await prisma.restaurantOrder.updateMany({ where: { id, status: "pending", branchId: user.branch.id }, data: { status: "cancelled", cancelReason: reason, cancelledById: user.id, cancelledAt: new Date() } });
  if (!count) throw new AppError("RestaurantOrderNotPending");
  await logAudit(user, "restaurant.rejectOnline", "restaurantOrder", id, { reason, total: n(before?.total), dailyNo: before?.dailyNo });
  return { id };
}

// العداد على زرار الطلبات: الطلبات اللي لسه مخلصتش في الفرع
// pending: أونلاين جديد لسه ماتقبلش (التنبيه) | open: مفتوح لسه ماتحاسبش
export async function pendingOnlineCount(user) {
  await assertModule("restaurant");
  const rows = await prisma.restaurantOrder.groupBy({
    by: ["status"],
    where: { status: { in: ["pending", "open"] }, branchId: user.branch.id },
    _count: { _all: true },
  });
  const n = (s) => rows.find((r) => r.status === s)?._count._all ?? 0;
  return { pending: n("pending"), open: n("open") };
}

export async function getRestaurantSaleForEdit(saleId, user) {
  await assertModule("restaurant");
  const [sale, order] = await Promise.all([
    prisma.sale.findFirst({ where: { id: saleId, branchId: user.branch.id }, select: { id: true, number: true, docCode: true, customerId: true, discountType: true, discountValue: true, totalAmount: true, items: { select: { productId: true, qty: true, price: true, discountType: true, discountValue: true, note: true } }, payments: { select: { paymentMethodId: true, amount: true } } } }),
    prisma.restaurantOrder.findUnique({ where: { saleId }, select: orderSelect }),
  ]);
  if (!sale) throw new AppError("SaleNotFound");
  return { sale: { ...sale, discountValue: n(sale.discountValue), totalAmount: n(sale.totalAmount), items: sale.items.map((i) => ({ ...i, qty: n(i.qty), price: n(i.price), discountValue: n(i.discountValue) })) }, order: order ? toOrder(order) : null };
}
