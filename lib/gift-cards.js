import { today } from "./dates";

// ============================================================
// كروت الهدايا: تاريخ الانتهاء الافتراضي من الإعدادات (مشترك بين الشاشة والسيرفر)
// gs = { validity, unit: "day" | "month" } ← "YYYY-MM-DD" أو null (مابينتهيش)
// ============================================================
export function giftCardExpiry(gs, from = today()) {
  const v = Number(gs?.validity) || 0;
  if (v <= 0) return null;
  const t = new Date(`${from}T12:00:00Z`);
  if (gs.unit === "day") t.setUTCDate(t.getUTCDate() + v);
  else t.setUTCMonth(t.getUTCMonth() + v);
  return t.toISOString().slice(0, 10);
}
