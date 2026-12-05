import "server-only";
import { prisma } from "@/lib/prisma";
import { AppError } from "@/lib/errors";
import { hasModule } from "@/lib/modules";
import { runTx } from "@/lib/transaction";
import { endOfRent } from "@/lib/rent-period";
import { saleDocNo } from "@/lib/doc-number";
import { dayStart, dayEnd } from "@/lib/dates";
import {
  getBranchSaleContext,
  saleProductSelect,
  toSaleProduct,
} from "./sale-catalog.service";

// ============================================================
// تأجير السيارات (وحدة carRental)
// - السيارة = صنف خدمة (rental_cars) بوحدات إيجار (units.rentPeriod) وكل وحدة بسعرها
// - فاتورة البيع (الفاتورة العادية أو الكاشير) على السيارة ← عقد تأجير والسيارة «مؤجرة»
// - «تم الاستلام» يدوي بس بيرجّعها متاحة، وطول ما هي مش متاحة ممنوع بيعها
// - النهاية = البداية + الكمية × مدة الوحدة (بعدها «متأخرة» لحد الاستلام)
// ============================================================

const n = (v) => Number(v) || 0;

// ------------------------------------------------------------
// قبل حفظ الفاتورة: سطور السيارات في الفاتورة والتأكد إنها متاحة
// lines: [{ productId, unitId, qty, arName, enName }] (نفس ترتيب سطور الفاتورة)
// existingSaleId: التعديل ← السيارة المؤجرة بنفس الفاتورة مسموحة
// يرجّع [{ carId, unitId, qty, period }]
// ------------------------------------------------------------
export async function prepareRentals(lines, existingSaleId = null) {
  if (!lines.length || !(await hasModule("carRental"))) return [];
  const productIds = [...new Set(lines.map((l) => l.productId))];
  const cars = await prisma.rentalCar.findMany({
    where: { productId: { in: productIds } },
    select: {
      id: true,
      productId: true,
      carStatus: true,
      rentals: {
        where: { rentalStatus: "active" },
        select: { saleId: true },
      },
    },
  });
  if (!cars.length) return [];
  const carOf = new Map(cars.map((c) => [c.productId, c]));
  const carLines = lines
    .map((l, i) => ({ ...l, i, car: carOf.get(l.productId) }))
    .filter((l) => l.car);
  if (!carLines.length) return [];

  const units = await prisma.unit.findMany({
    where: { id: { in: [...new Set(carLines.map((l) => l.unitId))] } },
    select: { id: true, rentPeriod: true },
  });
  const periodOf = new Map(units.map((u) => [u.id, u.rentPeriod]));

  const seen = new Set();
  return carLines.map((l) => {
    const name = [{ arName: l.arName, enName: l.enName }];
    const field = { [`items.${l.i}.productId`]: "CarNotAvailable" };
    // نفس السيارة مرتين في فاتورة واحدة
    if (seen.has(l.car.id)) throw new AppError("CarTwiceInInvoice", name, field);
    seen.add(l.car.id);
    // الوحدة لازم تكون مدة إيجار (ساعة / يوم / أسبوع / شهر)
    const period = periodOf.get(l.unitId);
    if (!period)
      throw new AppError("RentUnitRequired", name, {
        [`items.${l.i}.unitId`]: "RentUnitRequired",
      });
    // مؤجرة بنفس الفاتورة (التعديل): مسموحة
    const mine =
      existingSaleId &&
      l.car.carStatus === "rented" &&
      l.car.rentals.some((r) => r.saleId === existingSaleId);
    if (l.car.carStatus !== "available" && !mine)
      throw new AppError(
        l.car.carStatus === "maintenance" ? "CarInMaintenance" : "CarNotAvailable",
        name,
        field,
      );
    if (!(n(l.qty) > 0))
      throw new AppError("RentQtyRequired", name, {
        [`items.${l.i}.qty`]: "RentQtyRequired",
      });
    return { carId: l.car.id, unitId: l.unitId, qty: n(l.qty), period };
  });
}

// ------------------------------------------------------------
// جوه عملية حفظ الفاتورة: السيارات تبقى مؤجرة + عقود التأجير
// starts: بداية كل سيارة في التعديل (carId ← التاريخ)، والجديدة من تاريخ الفاتورة
// ------------------------------------------------------------
export async function attachRentals(tx, saleId, rentals, { date, starts = null }) {
  for (const r of rentals) {
    // مشروطة بإنها متاحة: لو اتأجرت في نفس اللحظة من فاتورة تانية ← خطأ
    const { count } = await tx.rentalCar.updateMany({
      where: { id: r.carId, carStatus: "available" },
      data: { carStatus: "rented" },
    });
    if (!count) throw new AppError("CarNotAvailable");
    const startAt = starts?.get(r.carId) ?? date;
    await tx.carRental.create({
      data: {
        carId: r.carId,
        saleId,
        unitId: r.unitId,
        qty: r.qty,
        startAt,
        endAt: endOfRent(startAt, r.period, r.qty),
      },
    });
  }
}

// ------------------------------------------------------------
// حذف / تعديل الفاتورة: العقود بتاعتها تتشال والسيارات المؤجرة بيها ترجع متاحة
// forEdit: التعديل ممنوع لو سيارة فيها اتسلمت (العقد اتقفل)
// يرجّع بداية كل سيارة (عشان التعديل يحافظ عليها)
// ------------------------------------------------------------
export async function releaseSaleRentals(tx, saleId, { forEdit = false } = {}) {
  const rows = await tx.carRental.findMany({
    where: { saleId },
    select: { id: true, carId: true, rentalStatus: true, startAt: true },
  });
  const starts = new Map();
  if (!rows.length) return starts;
  if (forEdit && rows.some((r) => r.rentalStatus === "returned"))
    throw new AppError("SaleRentalReturned");
  for (const r of rows) {
    if (r.rentalStatus === "active") {
      await tx.rentalCar.updateMany({
        where: { id: r.carId, carStatus: "rented" },
        data: { carStatus: "available" },
      });
      starts.set(r.carId, r.startAt);
    }
  }
  await tx.carRental.deleteMany({ where: { saleId } });
  return starts;
}

// ------------------------------------------------------------
// شاشة حالة السيارات
// status: available | rented | late | maintenance (فاضي = الكل)
// ------------------------------------------------------------
const nameSel = { arName: true, enName: true };
const saleSel = {
  id: true,
  type: true,
  number: true,
  docCode: true,
  date: true,
  totalAmount: true,
  customerArName: true,
  customerEnName: true,
};

const rentalRow = (r) =>
  r && {
    id: r.id,
    qty: n(r.qty),
    unit: r.unit,
    startAt: r.startAt,
    endAt: r.endAt,
    rentalStatus: r.rentalStatus,
    returnedAt: r.returnedAt ?? null,
    odometerIn: r.odometerIn ?? null,
    returnNote: r.returnNote ?? null,
    saleId: r.sale.id,
    saleNo: saleDocNo(r.sale.type, r.sale.number, r.sale.docCode),
    total: n(r.sale.totalAmount),
    customer:
      r.sale.customerArName || r.sale.customerEnName
        ? { arName: r.sale.customerArName, enName: r.sale.customerEnName }
        : null,
  };

// ------------------------------------------------------------
// زرار «تأجير» في شاشة السيارات ← فاتورة بيع جديدة والسيارة فيها (?car=رقم الصنف)
// السيارة لازم تكون متاحة وصنفها نشط، وإلا الفاتورة بتفتح فاضية
// ------------------------------------------------------------
export async function carForSale(productId, user) {
  if (!(await hasModule("carRental"))) return null;
  const car = await prisma.rentalCar.findUnique({
    where: { productId },
    select: { carStatus: true },
  });
  if (car?.carStatus !== "available") return null;
  const ctx = await getBranchSaleContext(user.branch.id);
  const product = await prisma.product.findFirst({
    where: { id: productId, isActive: true },
    select: saleProductSelect(ctx),
  });
  return product ? { product: toSaleProduct(product) } : null;
}

export async function listCars({ q = "", status = null } = {}) {
  const s = q.trim();
  const now = new Date();
  const cars = await prisma.rentalCar.findMany({
    where: {
      ...(s
        ? {
            OR: [
              { plateNo: { contains: s } },
              { make: { contains: s } },
              { modelName: { contains: s } },
              { color: { contains: s } },
              { product: { arName: { contains: s } } },
              { product: { enName: { contains: s } } },
              { product: { code: { contains: s } } },
            ],
          }
        : {}),
      ...(status === "late"
        ? {
            carStatus: "rented",
            rentals: { some: { rentalStatus: "active", endAt: { lt: now } } },
          }
        : status
          ? { carStatus: status }
          : {}),
    },
    orderBy: { id: "asc" },
    select: {
      id: true,
      plateNo: true,
      make: true,
      modelName: true,
      modelYear: true,
      color: true,
      odometer: true,
      carStatus: true,
      notes: true,
      product: {
        select: {
          id: true,
          code: true,
          isActive: true,
          ...nameSel,
          baseUnit: { select: { id: true, ...nameSel } },
          price: true,
          productUnits: {
            orderBy: { id: "asc" },
            select: { price: true, unit: { select: { id: true, ...nameSel } } },
          },
        },
      },
      rentals: {
        where: { rentalStatus: "active" },
        take: 1,
        orderBy: { id: "desc" },
        select: {
          id: true,
          qty: true,
          startAt: true,
          endAt: true,
          rentalStatus: true,
          unit: { select: nameSel },
          sale: { select: saleSel },
        },
      },
    },
  });
  return cars.map(({ rentals, product, ...c }) => {
    const active = rentalRow(rentals[0]);
    return {
      ...c,
      productId: product.id,
      code: product.code,
      arName: product.arName,
      enName: product.enName,
      isActive: product.isActive,
      // أسعار الإيجار: الوحدة الأساسية + الوحدات الإضافية
      prices: [
        { unit: product.baseUnit, price: n(product.price) },
        ...product.productUnits.map((u) => ({ unit: u.unit, price: n(u.price) })),
      ],
      rental: active,
      late: Boolean(active && new Date(active.endAt) < now),
    };
  });
}

// ------------------------------------------------------------
// سجل التأجير (كل العقود أو عقود سيارة واحدة)
// ------------------------------------------------------------
export async function listRentals({
  carId = null,
  q = "",
  status = null,
  from = null,
  to = null,
} = {}) {
  const s = q.trim();
  const rows = await prisma.carRental.findMany({
    where: {
      ...(carId ? { carId } : {}),
      ...(status ? { rentalStatus: status } : {}),
      ...(from || to
        ? {
            startAt: {
              ...(from ? { gte: dayStart(from) } : {}),
              ...(to ? { lte: dayEnd(to) } : {}),
            },
          }
        : {}),
      ...(s
        ? {
            OR: [
              { car: { plateNo: { contains: s } } },
              { car: { product: { arName: { contains: s } } } },
              { car: { product: { enName: { contains: s } } } },
              { sale: { customerArName: { contains: s } } },
              { sale: { customerEnName: { contains: s } } },
            ],
          }
        : {}),
    },
    orderBy: { id: "desc" },
    take: 500,
    select: {
      id: true,
      qty: true,
      startAt: true,
      endAt: true,
      rentalStatus: true,
      returnedAt: true,
      odometerIn: true,
      returnNote: true,
      unit: { select: nameSel },
      sale: { select: saleSel },
      car: {
        select: {
          id: true,
          plateNo: true,
          product: { select: nameSel },
        },
      },
    },
  });
  return rows.map((r) => ({
    ...rentalRow(r),
    car: {
      id: r.car.id,
      plateNo: r.car.plateNo,
      arName: r.car.product.arName,
      enName: r.car.product.enName,
    },
  }));
}

// ------------------------------------------------------------
// تم الاستلام: العقد يتقفل والسيارة ترجع متاحة (+ قراءة العداد لو اتكتبت)
// ------------------------------------------------------------
export async function receiveCar({ rentalId, odometerIn = null, note = null }, user) {
  return runTx(async (tx) => {
    const r = await tx.carRental.findUnique({
      where: { id: rentalId },
      select: { id: true, carId: true, rentalStatus: true },
    });
    if (!r) throw new AppError("RentalNotFound");
    if (r.rentalStatus !== "active") throw new AppError("RentalAlreadyReturned");
    await tx.carRental.update({
      where: { id: r.id },
      data: {
        rentalStatus: "returned",
        returnedAt: new Date(),
        returnedById: user.id,
        odometerIn,
        returnNote: note,
      },
    });
    await tx.rentalCar.update({
      where: { id: r.carId },
      data: {
        carStatus: "available",
        ...(odometerIn !== null ? { odometer: odometerIn } : {}),
      },
    });
    return { id: r.id };
  });
}

// ------------------------------------------------------------
// الصيانة: متاحة ↔ صيانة (المؤجرة لازم تتسلم الأول)
// ------------------------------------------------------------
export async function setCarMaintenance({ carId, on }) {
  const { count } = await prisma.rentalCar.updateMany({
    where: { id: carId, carStatus: on ? "available" : "maintenance" },
    data: { carStatus: on ? "maintenance" : "available" },
  });
  if (!count) throw new AppError(on ? "CarNotAvailable" : "CarNotInMaintenance");
  return { id: carId };
}
