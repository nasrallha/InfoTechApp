import { z } from "zod";
import { idField, nameField, optionalText, requestIdField } from "./common.schema";
import { isDay } from "@/lib/dates";
import {
  ACTIVITY_LEVELS,
  EXPIRY_MODES,
  GENDERS,
  GOALS,
} from "@/lib/meal-plans";

// ============================================================
// الأكل الصحي والرجيم (وحدة mealPlans)
// ============================================================
const dayField = z.string({ error: "RequiredField" }).refine(isDay, "InvalidDate");
const optionalDay = z
  .string()
  .refine(isDay, "InvalidDate")
  .nullish()
  .or(z.literal("").transform(() => null));
const idList = z.array(idField).max(500).default([]);
const wholeQty = z
  .number({ error: "RequiredField" })
  .int("QtyWhole")
  .positive("MustBePositive")
  .max(100_000, "ValueOutOfRange");

// ---------- الباقات ----------
const bucketSchema = z.object({
  arName: nameField(150),
  enName: nameField(150),
  qty: wholeQty,
  categoryIds: idList,
  productIds: idList,
});

export const planSaveSchema = z.object({
  id: idField.nullish(),
  arName: nameField(150),
  enName: nameField(150),
  price: z.number({ error: "RequiredField" }).min(0, "MustBePositive").max(1_000_000_000),
  priceIncludesTax: z.boolean().default(true),
  validDays: z.number({ error: "RequiredField" }).int().min(1, "ValueOutOfRange").max(3650, "ValueOutOfRange"),
  isActive: z.boolean().default(true),
  notes: optionalText(500),
  buckets: z.array(bucketSchema).min(1, "MealPlanBucketsRequired").max(30),
});

export const planSettingsSchema = z.object({
  expiry: z.enum(EXPIRY_MODES),
  graceDays: z.number().int().min(0).max(365).default(0),
});

// ---------- الاشتراكات ----------
export const SUB_FILTERS = [
  "all",
  "active",
  "expiring",
  "low",
  "expired",
  "frozen",
  "finished",
  "upcoming",
  "cancelled",
];
export const subListSchema = z.object({
  q: z.string().trim().max(60).default(""),
  status: z.enum(SUB_FILTERS).default("active"),
  planId: idField.nullish(),
  // قرب الانتهاء: خلال كام يوم | الرصيد القليل: الباقي أقل من أو يساوي
  days: z.number().int().min(1).max(365).default(7),
  low: z.number().int().min(0).max(1000).default(3),
});

export const subActionSchema = z.object({
  id: idField,
  action: z.enum(["freeze", "unfreeze", "extend"]),
  days: z.number().int().min(1, "ValueOutOfRange").max(365, "ValueOutOfRange").nullish(),
  note: optionalText(500),
});

export const customerIdSchema = z.object({ customerId: idField });

// سطر مصروف من الباقة (الكاشير العادي)
export const planLineSchema = z.object({
  productId: idField,
  unitId: idField,
  qty: wholeQty,
  name: optionalText(150),
});

// صرف من الباقة من غير فاتورة (كل السطور من الباقة)
export const planCheckoutSchema = z.object({
  customerId: idField,
  lines: z.array(planLineSchema).min(1, "RequiredField").max(100),
  requestId: requestIdField,
});

// ---------- الملف الصحي ----------
const optNum = (min, max) =>
  z.number().min(min, "ValueOutOfRange").max(max, "ValueOutOfRange").nullish();

export const healthSchema = z.object({
  customerId: idField,
  gender: z.enum(GENDERS).nullish(),
  birthDate: optionalDay,
  heightCm: optNum(50, 260),
  goal: z.enum(GOALS).nullish(),
  activityLevel: z.enum(ACTIVITY_LEVELS).nullish(),
  targetCalories: z.number().int().min(500, "ValueOutOfRange").max(10_000, "ValueOutOfRange").nullish(),
  excludedProductIds: idList,
  excludedCategoryIds: idList,
  allergies: optionalText(500),
  notes: optionalText(1000),
});

export const weightSchema = z.object({
  customerId: idField,
  weighDate: dayField,
  weightKg: z.number({ error: "RequiredField" }).min(20, "ValueOutOfRange").max(400, "ValueOutOfRange"),
  bodyFat: optNum(1, 80),
  waistCm: optNum(30, 300),
  note: optionalText(500),
});

// ---------- التقارير ----------
export const periodSchema = z.object({
  from: dayField,
  to: dayField,
});

// الإيراد المؤجل: balance = الرصيد في يوم (الشغالة بس) | period = الباقات المباعة في فترة
export const deferredSchema = z.object({
  mode: z.enum(["balance", "period"]).default("balance"),
  day: dayField,
  from: optionalDay,
  to: optionalDay,
  planId: idField.nullish(),
  page: z.coerce.number().int().min(1).max(100000).default(1),
});

export const statementSchema = z.object({
  customerId: idField,
  from: optionalDay,
  to: optionalDay,
});
