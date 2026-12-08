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
});

export const manualCreditSchema = z.object({
  customerId: idField,
  amount: positiveMoney,
  notes: optionalText(255),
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
export const giftCardSettingsSchema = z.object({
  months: z
    .number({ error: "RequiredField" })
    .int("ValidationError")
    .min(0, "MustBePositive")
    .max(120, "ValueOutOfRange"),
});

export const sellGiftCardSchema = z.object({
  amount: positiveMoney,
  paymentMethodId: idField,
  reference: optionalText(100),
  customerId: idField.nullish(),
  buyerName: optionalText(150),
  recipientName: optionalText(150),
  notes: optionalText(255),
  requestId: requestIdField,
});

export const giftCardListSchema = z.object({
  q: z.string().trim().max(100).default(""),
  status: z.enum(["all", "active", "used", "expired", "cancelled"]).default("active"),
  page: z.number().int().min(1).max(100000).default(1),
});

export const giftCodeSchema = z.string().trim().min(1, "RequiredField").max(20, "ValueOutOfRange");

// ---------- التقرير ----------
export const rewardsPeriodSchema = z
  .object({ from: dayField, to: dayField })
  .refine((d) => d.to >= d.from, { message: "EndBeforeStart", path: ["to"] });
