import "server-only";
import { assertPlanLimit } from "@/lib/plan-limits";
import { prisma } from "@/lib/prisma";
import { AppError } from "@/lib/errors";
import { suggestBranchCode } from "./sequence.service";
import { deleteImage, saveImage } from "@/lib/upload";
import { invalidateCache } from "@/lib/server-cache";

// الحقول التي نرجعها للواجهة
const branchSelect = {
  id: true,
  arName: true,
  enName: true,
  // رمز الفرع (DM) + مقفول؟ (عليه مستندات مترقّمة)
  code: true,
  codeLocked: true,
  address: true,
  isActive: true,
  phone: true,
  arTradeName: true,
  enTradeName: true,
  idScheme: true,
  registrationNo: true,
  city: true,
  district: true,
  street: true,
  buildingNo: true,
  additionalNo: true,
  postalCode: true,
  // شعار الفرع (فاضي = شعار الشركة)
  logo: true,
  warehouseId: true,
  priceListId: true,
  warehouse: { select: { id: true, arName: true, enName: true } },
  priceList: { select: { id: true, arName: true, enName: true } },
};

// ------------------------------------------------------------
// القراءة
// ------------------------------------------------------------

// كل الفروع (لجدول الفروع)
export async function getBranches() {
  return prisma.branch.findMany({
    orderBy: { id: "asc" },
    select: branchSelect,
  });
}

// الفروع النشطة فقط (لقوائم الاختيار في فورم المستخدم)
export async function getActiveBranches() {
  return prisma.branch.findMany({
    where: { isActive: true },
    orderBy: { id: "asc" },
    select: branchSelect,
  });
}

// ------------------------------------------------------------
// قواعد مساعدة
// ------------------------------------------------------------

// P2002 = مخالفة @unique (اسم الفرع مكرر)
function handleUniqueError(error) {
  if (error?.code === "P2002") {
    // رمز الفرع مستخدم لفرع تاني
    if (String(error?.meta?.target ?? "").includes("code"))
      throw new AppError("BranchCodeExists", null, { code: "BranchCodeExists" });
    throw new AppError("BranchNameExists");
  }
  throw error;
}

// الرمز: المكتوب، أو تلقائي من الاسم الإنجليزي لو فاضي
async function withCode(tx, data, id = null) {
  if (data.code) return data;
  return {
    ...data,
    code: await suggestBranchCode(tx, { id: id ?? 0, enName: data.enName }, id),
  };
}

// ------------------------------------------------------------
// الإضافة والتعديل
// ------------------------------------------------------------

// مستودع باسم الفرع: «مستودع الخبر» / «Al Khobar Warehouse»
// (لو الاسم موجود: رقم في الآخر)
// («فرع الخبر» ← «مستودع الخبر»، «Khobar Branch» ← «Khobar Warehouse»)
const bareAr = (n) => n.trim().replace(/^فرع\s+/, "");
const bareEn = (n) =>
  n.trim().replace(/^branch\s+/i, "").replace(/\s+branch$/i, "");
async function createBranchWarehouse(tx, branch) {
  const arName = bareAr(branch.arName) || branch.arName;
  const enName = bareEn(branch.enName) || branch.enName;
  for (let i = 1; i <= 50; i++) {
    const suffix = i === 1 ? "" : ` ${i}`;
    const ar = `مستودع ${arName}${suffix}`.slice(0, 100);
    const en = `${enName} Warehouse${suffix}`.slice(0, 100);
    const taken = await tx.warehouse.findFirst({
      where: { OR: [{ arName: ar }, { enName: en }] },
      select: { id: true },
    });
    if (taken) continue;
    const w = await tx.warehouse.create({
      data: { arName: ar, enName: en, isMain: false, isActive: true },
      select: { id: true },
    });
    return w.id;
  }
  throw new AppError("WarehouseNameTaken");
}

// الفرع + (اختياري) مستودع جديد باسمه في نفس العملية
async function withNewWarehouse(tx, { newWarehouse, ...data }) {
  if (!newWarehouse) return data;
  return { ...data, warehouseId: await createBranchWarehouse(tx, data) };
}

export async function createBranch(input, user) {
  // حد الفروع في الباقة
  await assertPlanLimit("branches", user);
  try {
    const created = await prisma.$transaction(async (tx) =>
      tx.branch.create({
        data: await withCode(tx, await withNewWarehouse(tx, input)),
        select: branchSelect,
      }),
    );
    await invalidateCache("catalog:");
    return created;
  } catch (error) {
    handleUniqueError(error);
  }
}

export async function updateBranch({ id, ...input }) {
  const exists = await prisma.branch.findUnique({
    where: { id },
    select: { id: true, code: true, codeLocked: true },
  });
  if (!exists) throw new AppError("BranchNotFound");
  // الرمز المقفول (عليه مستندات) مبيتغيرش أبداً
  if (exists.codeLocked && exists.code) input = { ...input, code: exists.code };

  try {
    // فرع موجود على الرئيسي: «مستودع جديد باسم الفرع» بيتعمل ويتربط
    const updated = await prisma.$transaction(async (tx) =>
      tx.branch.update({
        where: { id },
        data: await withCode(tx, await withNewWarehouse(tx, input), id),
        select: branchSelect,
      }),
    );
    await invalidateCache("catalog:");
    return updated;
  } catch (error) {
    handleUniqueError(error);
  }
}

// ------------------------------------------------------------
// الحذف
// ------------------------------------------------------------

// شعار الفرع: صورة جديدة، أو null = حذف (يرجع لشعار الشركة)
export async function setBranchLogo({ id, image }) {
  const current = await prisma.branch.findUnique({ where: { id }, select: { logo: true } });
  if (!current) throw new AppError("BranchNotFound");
  const path = image ? await saveImage(image, "branches") : null;
  try {
    await prisma.branch.update({ where: { id }, data: { logo: path } });
  } catch (e) {
    await deleteImage(path);
    throw e;
  }
  if (current.logo) await deleteImage(current.logo);
  return { id, logo: path };
}

export async function deleteBranches(ids) {
  // لا نحذف فرعاً عليه مستخدمون
  const blocked = await prisma.branch.findMany({
    where: {
      id: { in: ids },
      OR: [
        { users: { some: {} } },
        { purchases: { some: {} } },
        { sales: { some: {} } },
        { quotations: { some: {} } },
        { shifts: { some: {} } },
      ],
    },
    select: { arName: true, enName: true },
  });

  if (blocked.length > 0) throw new AppError("BranchInUse", blocked);

  const { count } = await prisma.branch.deleteMany({
    where: { id: { in: ids } },
  });
  return { deleted: count };
}
