import { z } from "zod";
import { idField, optionalText } from "./common.schema";
import { isDay } from "@/lib/dates";

// تأجير السيارات (وحدة carRental)
const optionalDay = z
  .string()
  .refine(isDay, "InvalidDate")
  .nullish()
  .or(z.literal("").transform(() => null));

// حالة السيارات: late = مؤجرة وعدّت نهاية مدتها
export const carListSchema = z.object({
  q: z.string().trim().max(50).default(""),
  status: z.enum(["available", "rented", "late", "maintenance"]).nullish(),
});

// سجل التأجير
export const rentalListSchema = z.object({
  carId: idField.nullish(),
  q: z.string().trim().max(50).default(""),
  status: z.enum(["active", "returned"]).nullish(),
  from: optionalDay,
  to: optionalDay,
});

// تم الاستلام
export const receiveCarSchema = z.object({
  rentalId: idField,
  odometerIn: z.number().int().min(0).max(10_000_000).nullish(),
  note: optionalText(500),
});

// الصيانة
export const carMaintenanceSchema = z.object({
  carId: idField,
  on: z.boolean(),
});
