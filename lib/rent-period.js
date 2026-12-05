// ============================================================
// مدد الإيجار (وحدة carRental): الوحدة اللي ليها مدة بتتأجّر بيها السيارة
// endOfRent: نهاية المدة = البداية + الكمية × المدة
//   (الشهر بالتقويم: 15/1 + شهر = 15/2، وكسر الشهر بـ 30 يوم)
// ============================================================
export const RENT_PERIODS = ["hour", "day", "week", "month"];

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

export function endOfRent(start, period, qty) {
  const q = Number(qty) || 0;
  const t = new Date(start).getTime();
  if (period === "hour") return new Date(t + q * HOUR);
  if (period === "day") return new Date(t + q * DAY);
  if (period === "week") return new Date(t + q * 7 * DAY);
  if (period === "month") {
    const whole = Math.trunc(q);
    const d = new Date(t);
    const day = d.getDate();
    d.setMonth(d.getMonth() + whole);
    // 31/1 + شهر = آخر فبراير (مش 3 مارس)
    if (d.getDate() !== day) d.setDate(0);
    return new Date(d.getTime() + (q - whole) * 30 * DAY);
  }
  return new Date(t);
}
