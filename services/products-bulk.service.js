import "server-only";
import { prisma } from "@/lib/prisma";
import { Prisma } from "@/generated/prisma/client";
import { AppError } from "@/lib/errors";
import { productTax } from "@/lib/zatca-tax";
import { getMainWarehouseId, syncOpeningStock } from "./stock.service";
import { alignBatches } from "./batch.service";

// ============================================================
// تعديل جماعي للأصناف (لمالك البرنامج): استثناءات لتصحيح بيانات كتير مرة واحدة
// - الضريبة: نسبة الضريبة و/أو «السعر شامل الضريبة» لكل الأصناف
// - الرصيد الافتتاحي: رقم واحد لكل الأصناف (الرئيسي افتراضياً، أو مستودع تاني)
// النطاق: كل الأصناف أو قسم معيّن، و onlyEmpty = اللي قيمتها الحالية صفر بس
// ============================================================

// الأصناف اللي هتتعدل
// branchWarehouseId: مستودع غير الرئيسي ← «اللي مالهوش رصيد» بيتشاف فيه هو
function scopeWhere(op, { categoryId, onlyEmpty }, branchWarehouseId = null) {
  const emptyOpening = branchWarehouseId
    ? {
        warehouses: {
          none: { warehouseId: branchWarehouseId, openingQty: { gt: 0 } },
        },
      }
    : { startStock: 0, productUnits: { none: { startStock: { gt: 0 } } } };
  return {
    ...(categoryId ? { categoryId } : {}),
    // الرصيد الافتتاحي: الخدمات مالهاش مخزون
    ...(op === "opening" ? { isService: false } : {}),
    ...(onlyEmpty
      ? op === "opening"
        ? emptyOpening
        : { taxRate: 0 }
      : {}),
  };
}

// المستودع المختار: الرئيسي (أو فاضي) ← null (خانات الصنف نفسه)، غيره ← رقمه
async function branchTarget(warehouseId) {
  if (!warehouseId) return null;
  if (warehouseId === (await getMainWarehouseId())) return null;
  const wh = await prisma.warehouse.findUnique({
    where: { id: warehouseId },
    select: { id: true },
  });
  if (!wh) throw new AppError("WarehouseNotFound");
  return wh.id;
}

export async function countBulkProducts(op, { warehouseId, ...scope }) {
  const target = op === "opening" ? await branchTarget(warehouseId) : null;
  return prisma.product.count({ where: scopeWhere(op, scope, target) });
}

// الضريبة: مرة واحدة (updateMany) - النسبة صفر ← فئة «خارج النطاق» وسببها زي الفورم
export async function applyBulkTax({ taxRate, includeTax, ...scope }) {
  const data = {
    ...(taxRate == null
      ? {}
      : {
          taxRate,
          ...productTax({ taxRate, taxCategory: "O" }),
        }),
    ...(includeTax == null ? {} : { isPriceIncludeTax: includeTax }),
  };
  if (!Object.keys(data).length) return { updated: 0 };
  const res = await prisma.product.updateMany({
    where: scopeWhere("tax", scope),
    data,
  });
  return { updated: res.count };
}

// الرصيد الافتتاحي: على دفعات (الواجهة بتبعت آخر رقم اتعدّل afterId)
// - الرئيسي: رصيد الصنف بالوحدة الأساسية = الرقم، وأرصدة الوحدات الإضافية صفر
// - مستودع تاني: صف الصنف في جدول المستودعات (زي جدول شاشة الصنف)، وده بيخليه متاح فيه
// وحركة الافتتاحي في المستودع بتتعدل (زي شاشة الصنف) والرصيد بالفرق + الدفعات للمتتبع
// السرعة: كل دفعة (2000 صنف) بعدد ثابت من الاستعلامات (مش صنف صنف)
// - بيانات قديمة: صنف افتتاحيه على مستودع تاني (قبل المستودعات) ← الطريقة العادية صنف صنف
const OPENING_CHUNK = 2000;

export async function applyBulkOpening({
  qty,
  afterId = 0,
  warehouseId,
  ...scope
}) {
  const target = await branchTarget(warehouseId);
  const wh = target ?? (await getMainWarehouseId());
  if (!wh) throw new AppError("WarehouseNotFound");
  const list = await prisma.product.findMany({
    where: { ...scopeWhere("opening", scope, target), id: { gt: afterId } },
    orderBy: { id: "asc" },
    take: OPENING_CHUNK,
    select: { id: true, cost: true, trackExpiry: true },
  });
  if (!list.length) return { done: 0, lastId: afterId, finished: true };
  const ids = list.map((p) => p.id);

  // بيانات قديمة (الرئيسي بس): افتتاحي على مستودع مش في جدول مستودعات الصنف ← صنف صنف
  let legacy = new Set();
  if (!target) {
    const rows = await prisma.$queryRaw`
      SELECT DISTINCT m.refId AS id FROM stock_movements m
      LEFT JOIN product_warehouses pw ON pw.productId = m.refId AND pw.warehouseId = m.warehouseId
      WHERE m.refType = 'product' AND m.type = 'opening' AND m.warehouseId <> ${wh}
        AND pw.id IS NULL AND m.refId IN (${Prisma.join(ids)})
        AND NOT EXISTS (SELECT 1 FROM stock_movements x WHERE x.refType = 'product'
          AND x.type = 'opening' AND x.refId = m.refId AND x.warehouseId = ${wh})`;
    legacy = new Set(rows.map((r) => Number(r.id)));
  }
  const fast = list.filter((p) => !legacy.has(p.id));
  const fastIds = fast.map((p) => p.id);

  if (fastIds.length) {
    await prisma.$transaction(
      async (tx) => {
        // 1) خانات الرصيد الافتتاحي (اللي بتظهر في شاشة الصنف)
        if (target) {
          await tx.$executeRaw`
            INSERT INTO product_warehouses (productId, warehouseId, openingQty, openingUnitId)
            VALUES ${Prisma.join(fastIds.map((id) => Prisma.sql`(${id}, ${target}, ${qty}, NULL)`))}
            ON DUPLICATE KEY UPDATE openingQty = VALUES(openingQty), openingUnitId = NULL`;
        } else {
          await tx.product.updateMany({ where: { id: { in: fastIds } }, data: { startStock: qty } });
          await tx.productUnit.updateMany({
            where: { productId: { in: fastIds } },
            data: { startStock: 0 },
          });
        }

        // 2) حركة الافتتاحي: الموجودة بتتعدل (تاريخها زي ما هو)، والجديدة بتتعمل
        const existing = await tx.stockMovement.findMany({
          where: { refType: "product", type: "opening", warehouseId: wh, refId: { in: fastIds } },
          orderBy: { id: "asc" },
          select: { id: true, refId: true, qty: true },
        });
        const oldQty = new Map();
        const keep = new Map(); // صنف ← أول حركة
        const extra = [];
        for (const m of existing) {
          oldQty.set(m.refId, (oldQty.get(m.refId) ?? 0) + Number(m.qty));
          if (keep.has(m.refId)) extra.push(m.id);
          else keep.set(m.refId, m.id);
        }
        if (qty > 0) {
          if (keep.size)
            await tx.$executeRaw`
              UPDATE stock_movements m JOIN products p ON p.id = m.refId
              SET m.qty = ${qty}, m.cost = ROUND(p.cost, 4)
              WHERE m.id IN (${Prisma.join([...keep.values()])})`;
          if (extra.length) await tx.stockMovement.deleteMany({ where: { id: { in: extra } } });
          const now = new Date();
          const fresh = fast.filter((p) => !keep.has(p.id));
          if (fresh.length)
            await tx.stockMovement.createMany({
              data: fresh.map((p) => ({
                productId: p.id,
                warehouseId: wh,
                qty,
                cost: Math.round(Number(p.cost ?? 0) * 10000) / 10000,
                type: "opening",
                refType: "product",
                refId: p.id,
                date: now,
              })),
            });
        } else if (existing.length) {
          await tx.stockMovement.deleteMany({ where: { id: { in: existing.map((m) => m.id) } } });
        }

        // 3) الرصيد بالفرق (الافتتاحي مايترفضش حتى لو الرصيد بقى سالب)
        const deltas = fastIds
          .map((id) => ({ id, d: Math.round((qty - (oldQty.get(id) ?? 0)) * 10000) / 10000 }))
          .filter((x) => Math.abs(x.d) > 0.00001);
        if (deltas.length)
          await tx.$executeRaw`
            INSERT INTO stock_balances (productId, warehouseId, qty, updatedAt)
            VALUES ${Prisma.join(deltas.map((x) => Prisma.sql`(${x.id}, ${wh}, ${x.d}, NOW(3))`))}
            ON DUPLICATE KEY UPDATE qty = qty + VALUES(qty), updatedAt = NOW(3)`;
      },
      { timeout: 120_000, maxWait: 20_000 },
    );
  }

  // البيانات القديمة: الطريقة العادية (زي شاشة الصنف)
  for (const p of list.filter((x) => legacy.has(x.id))) {
    await prisma.$transaction([
      prisma.product.update({ where: { id: p.id }, data: { startStock: qty } }),
      prisma.productUnit.updateMany({ where: { productId: p.id }, data: { startStock: 0 } }),
    ]);
    await syncOpeningStock(p.id, qty, Number(p.cost ?? 0), null);
  }
  // المتتبع بالصلاحية: الدفعات على الرصيد الجديد
  for (const p of list.filter((x) => x.trackExpiry)) await alignBatches(prisma, p.id);

  return {
    done: list.length,
    lastId: list.at(-1).id,
    finished: list.length < OPENING_CHUNK,
  };
}
