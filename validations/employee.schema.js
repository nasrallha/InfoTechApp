import { z } from "zod";
import { idField, optionalText, requestIdField } from "./common.schema";
import { isDay } from "@/lib/dates";

// الموظفون والمرتبات (وحدة employees)
const dayField = z
  .string({ error: "RequiredField" })
  .refine(isDay, "InvalidDate");

// شهر الاستحقاق "YYYY-MM"
export const monthField = z
  .string({ error: "RequiredField" })
  .regex(/^\d{4}-(0[1-9]|1[0-2])$/, "InvalidDate");

const money = z
  .number({ error: "RequiredField" })
  .min(0, "MustBePositive")
  .max(1_000_000_000, "ValueOutOfRange");

export const employeeSchema = z.object({
  id: idField.optional(),
  name: z.string({ error: "RequiredField" }).trim().min(1, "RequiredField").max(100, "TextTooLong"),
  mobile: optionalText(30),
  job: optionalText(100),
  branchId: idField,
  hireDate: dayField.nullish(),
  baseSalary: money.default(0),
  allowances: money.default(0),
  isActive: z.boolean().default(true),
  notes: optionalText(500),
});

// حركة شهرية: سلفة / خصم / إضافي / مكافأة / غياب
// السلفة تحتاج طريقة دفع (كاش/شبكة) لأن فلوسها بتخرج وقتها
// الغياب بالأيام والمبلغ بيتحسب في السيرفر من الراتب اليومي
export const movementSchema = z.object({
  requestId: requestIdField,
  id: idField.optional(),
  employeeId: idField,
  type: z.enum(["advance", "partial", "deduction", "overtime", "bonus", "absence"]),
  month: monthField,
  date: dayField.optional(),
  amount: money.optional(),
  days: z.number().positive("MustBePositive").max(31, "ValueOutOfRange").nullish(),
  reason: optionalText(500),
  paymentMethodId: idField.nullish(),
});

// صرف مرتب شهر لموظف (أو إلغاء الصرف)
export const payPayrollSchema = z.object({
  requestId: requestIdField,
  employeeId: idField,
  month: monthField,
  paymentMethodId: idField.nullish(),
  // تقسيم المتبقي على طريقتين (كاش + تحويل/شبكة) - مجموعهم = المتبقي
  splits: z
    .array(z.object({ paymentMethodId: idField, amount: money.positive("MustBePositive") }))
    .max(2)
    .nullish(),
});
