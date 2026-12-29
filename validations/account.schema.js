import { z } from "zod";
import {
  idField,
  nameField,
  optionalText,
  requestIdField,
} from "./common.schema";
import { isDay } from "@/lib/dates";

const dayField = z
  .string({ error: "RequiredField" })
  .refine(isDay, "InvalidDate");

const amountField = z
  .number({ error: "RequiredField" })
  .positive("MustBePositive")
  .max(1_000_000_000, "ValueOutOfRange");

// ------------------------------------------------------------
// سند قبض / صرف / تسوية
// ------------------------------------------------------------
export const createVoucherSchema = z.object({
  requestId: requestIdField,
  type: z.enum(["receipt", "payment", "settlement"]),
  partyType: z.enum(["customer", "supplier", "expense", "other"]),
  customerId: idField.nullish(),
  supplierId: idField.nullish(),
  expenseCategoryId: idField.nullish(),
  partyName: optionalText(255),
  paymentMethodId: idField.nullish(),
  amount: amountField,
  reference: optionalText(100),
  date: dayField.optional(),
  notes: optionalText(500),
});

// تعديل سند: نفس الحقول + رقمه (النوع مبيتغيرش)
export const updateVoucherSchema = createVoucherSchema
  .omit({ requestId: true })
  .extend({ id: idField });

export const listVouchersSchema = z.object({
  type: z.enum(["receipt", "payment", "settlement", "offset"]),
  q: z.string().trim().max(100).default(""),
  page: z.number().int().min(1).max(10_000).default(1),
  from: dayField.nullish(),
  to: dayField.nullish(),
});

// رصيد طرف وفواتيره المفتوحة (لشاشة السند)
export const partyAccountSchema = z.object({
  kind: z.enum(["customer", "supplier"]),
  id: idField,
  // تعديل سند: الرصيد والفواتير كأنه مش موجود
  excludeVoucherId: idField.nullish(),
});

// كشف حساب
export const statementSchema = z.object({
  kind: z.enum(["customer", "supplier"]),
  id: idField,
  from: dayField.optional(),
  to: dayField.optional(),
});

// ------------------------------------------------------------
// بنود المصروفات
// ------------------------------------------------------------
export const expenseCategorySchema = z.object({
  id: idField.optional(),
  arName: nameField(100),
  enName: nameField(100),
  isActive: z.boolean().default(true),
});

// ------------------------------------------------------------
// سحب / إضافة نقدية للدرج
// ------------------------------------------------------------
export const cashMovementSchema = z.object({
  type: z.enum(["in", "out"]),
  amount: amountField,
  reason: optionalText(255),
});

// ربط عميل بمورد (نفس الطرف) / فك الربط
export const linkPartiesSchema = z.object({
  customerId: idField,
  supplierId: idField.nullish(),
});

// سند مقاصة: يقفل رصيد العميل في رصيده كمورد
export const createOffsetSchema = z.object({
  requestId: requestIdField,
  customerId: idField,
  supplierId: idField,
  amount: amountField,
  date: dayField.optional(),
  notes: optionalText(500),
});

// ------------------------------------------------------------
// المصروفات: بند + مبلغ + تاريخ + سبب + كاش/شبكة (بدون ضريبة)
// بتتحفظ سند صرف ببند مصروف (نفس منطق السندات المحاسبي)
// ------------------------------------------------------------
export const expenseSchema = z.object({
  requestId: requestIdField,
  expenseCategoryId: idField,
  amount: amountField,
  date: dayField.optional(),
  reason: optionalText(500),
  paymentMethodId: idField,
});

export const updateExpenseSchema = expenseSchema
  .omit({ requestId: true })
  .extend({ id: idField });
