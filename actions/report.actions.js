"use server";

// التقارير: جلب كل صفوف تقرير مقسم صفحات وقت التصدير

import { z } from "zod";
import { runAction } from "@/lib/action";
import { invoiceProfitReport } from "@/services/report.service";

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "ValidationError");
const id = z.number().int().positive().nullish();

// أرباح الفواتير التفصيلي: كل الصفوف (لحد سقف التصدير) بنفس فلاتر الشاشة
export async function invoiceProfitExportAction(input) {
  return runAction(
    z.object({
      from: day,
      to: day,
      fromTime: z.string().max(5).nullish(),
      toTime: z.string().max(5).nullish(),
      branchId: id,
      userId: id,
      customerId: id,
      q: z.string().max(30).nullish(),
    }),
    input,
    (f, user) => invoiceProfitReport(f, user, { all: true }),
    { permission: "reports.profit" },
  );
}
