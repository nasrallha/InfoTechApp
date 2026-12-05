import { z } from "zod";
import { nameField, idField, idsField } from "./common.schema";
import { RENT_PERIODS } from "@/lib/rent-period";

// بيانات إضافة وحدة
export const createUnitSchema = z.object({
  arName: nameField(),
  enName: nameField(),
  isActive: z.boolean().default(true),
  // تقبل كسور (كيلو 0.250) ولا لأ (حبة)
  allowDecimals: z.boolean().default(true),
  // مدة الإيجار (وحدة carRental): ساعة / يوم / أسبوع / شهر - فاضي = مش وحدة إيجار
  // (undefined = الشاشة مبعتتهاش ← متتلمسش)
  rentPeriod: z.enum(RENT_PERIODS).nullish(),
});

// بيانات تعديل وحدة = بيانات الإضافة + رقم الوحدة
export const updateUnitSchema = createUnitSchema.extend({
  id: idField,
});

// حذف وحدة أو أكثر
export const deleteUnitsSchema = idsField;
