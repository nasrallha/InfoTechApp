import { z } from "zod";
import { idField, nameField, optionalText, requestIdField } from "./common.schema";
import { isDay } from "@/lib/dates";

// ============================================================
// الولاء والقسائم (وحدات cashback / coupons / giftCards)
// ============================================================

const dayField = z.string({ error: "RequiredField" }).refine(isDay, "InvalidDate");
const money = z
  .number({ error: "RequiredField" })
  .min(0, "MustBePositive")
  .max(1_000_000_000, "ValueOutOfRange");
const positiveMoney = z
  .number({ error: "RequiredField" })
  .positive("MustBePositive")
  .max(1_000_000_000, "ValueOutOfRange");
const percent = z
  .number({ error: "RequiredField" })
  .min(0, "MustBePositive")
  .max(100, "PercentMax");
const days = z
  .number({ error: "RequiredField" })
  .int("ValidationError")
  .min(0, "MustBePositive")
  .max(3650, "ValueOutOfRange");
const optionalCount = z
  .number()
  .int("ValidationError")
  .min(1, "MustBePositive")
  .max(1_000_000, "ValueOutOfRange")
  .nullish()
  .transform((v) => v ?? null);

// ---------- الكاش باك ----------
export const cashbackSettingsSchema = z.object({
  percent,
  minInvoice: money,
  activationDays: days,
  expiryDays: days,
  maxUsePercent: percent,
  // فترة الاكتساب (فاضي = مفتوح)
  from: dayField.nullish(),
  to: dayField.nullish(),
}).refine((d) => !d.from || !d.to || d.from <= d.to, {
  message: "EndBeforeStart",
  path: ["to"],
});

export const manualCreditSchema = z.object({
  customerId: idField,
  amount: positiveMoney,
  notes: optionalText(255),
});

// تعديل رصيد يدوي (لسه ما اتصرفش منه)
export const manualCreditUpdateSchema = z.object({
  id: idField,
  amount: positiveMoney,
  notes: optionalText(255),
});

// خصم يدوي من رصيد العميل (السبب لازم)
export const cashbackDeductSchema = z.object({
  customerId: idField,
  amount: positiveMoney,
  notes: z.string().trim().min(1, "RequiredField").max(255, "ValueOutOfRange"),
});

export const cashbackListSchema = z.object({
  q: z.string().trim().max(100).default(""),
  page: z.number().int().min(1).max(100000).default(1),
});

// ---------- الكوبونات ----------
// الكود: حروف إنجليزية وأرقام وشرطة (بيتحفظ كابيتال)
export const couponCodeSchema = z
  .string({ error: "RequiredField" })
  .trim()
  .toUpperCase()
  .min(3, "CouponCodeInvalid")
  .max(30, "CouponCodeInvalid")
  .regex(/^[A-Z0-9_-]+$/, "CouponCodeInvalid");

export const couponSchema = z
  .object({
    id: idField.nullish(),
    code: couponCodeSchema,
    arName: nameField(150),
    enName: nameField(150),
    discountType: z.enum(["percent", "amount"]),
    value: positiveMoney,
    maxDiscount: money.nullish().transform((v) => (v ? v : null)),
    minInvoice: money.nullish().transform((v) => (v ? v : null)),
    startDate: dayField,
    endDate: dayField,
    maxUses: optionalCount,
    perCustomer: optionalCount,
    isActive: z.boolean().default(true),
    notes: optionalText(500),
  })
  .refine((d) => d.discountType !== "percent" || d.value <= 100, {
    message: "PercentMax",
    path: ["value"],
  })
  .refine((d) => d.endDate >= d.startDate, {
    message: "EndBeforeStart",
    path: ["endDate"],
  });

export const couponCheckSchema = z.object({
  code: couponCodeSchema,
  customerId: idField.nullish(),
});

export const couponToggleSchema = z.object({ id: idField, isActive: z.boolean() });

// ---------- كروت الهدايا ----------
// مدة الصلاحية: أيام (لحد 3650) أو شهور (لحد 120)، 0 = مابينتهيش
export const giftCardSettingsSchema = z
  .object({
    validity: z
      .number({ error: "RequiredField" })
      .int("ValidationError")
      .min(0, "MustBePositive")
      .max(3650, "ValueOutOfRange"),
    unit: z.enum(["day", "month"]),
  })
  .refine((d) => d.unit === "day" || d.validity <= 120, {
    message: "ValueOutOfRange",
    path: ["validity"],
  });

export const sellGiftCardSchema = z.object({
  amount: positiveMoney,
  paymentMethodId: idField,
  reference: optionalText(100),
  customerId: idField.nullish(),
  buyerName: optionalText(150),
  recipientName: optionalText(150),
  notes: optionalText(255),
  // تاريخ الانتهاء: من الشاشة (null = مابينتهيش)، ولو مش متبعت ← من الإعدادات
  expiresAt: dayField.nullish(),
  requestId: requestIdField,
});

// تعديل الكرت: تاريخ الانتهاء (null = مابينتهيش) والعميل
export const giftCardUpdateSchema = z.object({
  id: idField,
  expiresAt: dayField.nullable(),
  customerId: idField.nullable(),
});

export const giftCardListSchema = z.object({
  q: z.string().trim().max(100).default(""),
  status: z.enum(["all", "active", "used", "expired", "cancelled"]).default("active"),
  page: z.number().int().min(1).max(100000).default(1),
});

export const giftCodeSchema = z.string().trim().min(1, "RequiredField").max(20, "ValueOutOfRange");

// ---------- التقرير (قسم واحد بفلاتره وصفحته) ----------
export const rewardsReportSchema = z
  .object({
    section: z.enum(["cashback", "coupons", "giftCards"]),
    from: dayField,
    to: dayField,
    branchId: idField.nullish(),
    customerId: idField.nullish(),
    // الكاش باك: نوع الحركة
    kind: z.enum(["earned", "manual", "refund", "used", "reversed", "deducted", "expired"]).nullish(),
    // الكوبونات: كوبون معيّن
    couponId: idField.nullish(),
    // كروت الهدايا: المباعة أو حركة الصرف + الحالة والبحث بالكود
    view: z.enum(["sold", "uses"]).default("sold"),
    status: z.enum(["all", "active", "used", "expired", "cancelled"]).default("all"),
    q: z.string().trim().max(100).optional(),
    page: z.number().int().min(1).max(100000).default(1),
  })
  .refine((d) => d.to >= d.from, { message: "EndBeforeStart", path: ["to"] });
