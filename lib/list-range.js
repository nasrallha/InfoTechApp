// ============================================================
// فترة قوايم المستندات (السندات / الإشعارات / المخزون / المستخلصات ...)
// الافتراضي: النهارده (lib/purchase-pages: parseListRange) ← مش كل المستندات مرة واحدة
// ============================================================
import { dayEnd, dayStart } from "@/lib/dates";

// شرط Prisma على حقل التاريخ (فاضي = من غير قيد)
export const dateRangeWhere = (from, to, field = "date") =>
  from || to
    ? {
        [field]: {
          ...(from ? { gte: dayStart(from) } : {}),
          ...(to ? { lte: dayEnd(to) } : {}),
        },
      }
    : {};
