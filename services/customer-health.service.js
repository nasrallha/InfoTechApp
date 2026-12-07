import "server-only";
import { prisma } from "@/lib/prisma";
import { AppError } from "@/lib/errors";
import { assertModule } from "@/lib/modules";
import { dayToDbDate } from "@/lib/dates";

// ============================================================
// الأكل الصحي (وحدة mealPlans) - الملف الصحي للعميل ومتابعة الوزن
// - الطول والنوع والميلاد والهدف والنشاط ← السعرات المقترحة (والمالك يعدّلها)
// - الأصناف / الأقسام الممنوعة ← تنبيه في الكاشير لما تتضاف للعميل ده
// ============================================================

async function assertCustomer(customerId) {
  const ok = await prisma.customer.count({ where: { id: customerId } });
  if (!ok) throw new AppError("CustomerNotFound");
}

export async function saveHealth(d) {
  await assertModule("mealPlans");
  await assertCustomer(d.customerId);
  const data = {
    gender: d.gender ?? null,
    birthDate: d.birthDate ? dayToDbDate(d.birthDate) : null,
    heightCm: d.heightCm ?? null,
    goal: d.goal ?? null,
    activityLevel: d.activityLevel ?? null,
    targetCalories: d.targetCalories ?? null,
    excludedProductIds: d.excludedProductIds,
    excludedCategoryIds: d.excludedCategoryIds,
    allergies: d.allergies,
    notes: d.notes,
  };
  await prisma.customerHealth.upsert({
    where: { customerId: d.customerId },
    create: { customerId: d.customerId, ...data },
    update: data,
  });
  return { customerId: d.customerId };
}

export async function addWeight(d, user) {
  await assertModule("mealPlans");
  await assertCustomer(d.customerId);
  const row = await prisma.customerWeight.create({
    data: {
      customerId: d.customerId,
      weighDate: dayToDbDate(d.weighDate),
      weightKg: d.weightKg,
      bodyFat: d.bodyFat ?? null,
      waistCm: d.waistCm ?? null,
      note: d.note,
      createdById: user.id,
    },
    select: { id: true },
  });
  return row;
}

export async function deleteWeight(id) {
  await assertModule("mealPlans");
  const { count } = await prisma.customerWeight.deleteMany({ where: { id } });
  if (!count) throw new AppError("NotFound");
  return { id };
}
