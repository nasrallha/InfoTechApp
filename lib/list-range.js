// ============================================================
// فترة قوايم المستندات (السندات / الإشعارات / المخزون / المستخلصات ...)
// الافتراضي: النهارده (lib/purchase-pages: parseListRange) ← مش كل المستندات مرة واحدة
// ============================================================
import { dayEnd, dayStart } from "./dates.js";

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

// فترة معكوسة (من بعد إلى) ← تتبدل بدل ما ترجع فاضية
export const normalizeRange = (from, to) =>
  from && to && from > to ? { from: to, to: from } : { from: from ?? null, to: to ?? null };
