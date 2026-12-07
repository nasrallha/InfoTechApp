// ============================================================
// الأكل الصحي والرجيم (وحدة mealPlans): حسابات مشتركة (الشاشة والسيرفر)
// ============================================================

// سياسة انتهاء الباقة:
// end: تنتهي في تاريخها | grace: تكمل أيام سماح بعده | balance: لحد ما الرصيد يخلص
export const EXPIRY_MODES = ["end", "grace", "balance"];
export const GOALS = ["lose", "maintain", "gain"];
export const ACTIVITY_LEVELS = ["sedentary", "light", "moderate", "active", "veryActive"];
export const GENDERS = ["male", "female"];

// معامل النشاط (Mifflin-St Jeor × النشاط)
const ACTIVITY_FACTOR = {
  sedentary: 1.2,
  light: 1.375,
  moderate: 1.55,
  active: 1.725,
  veryActive: 1.9,
};
// الهدف: عجز / زيادة 500 سعر في اليوم
const GOAL_DELTA = { lose: -500, maintain: 0, gain: 400 };

const addDaysStr = (day, n) => {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
export const addDays = addDaysStr;

// الفرق بالأيام بين يومين (b - a)
export const daysBetween = (a, b) =>
  Math.round(
    (new Date(`${b}T12:00:00Z`) - new Date(`${a}T12:00:00Z`)) / 86_400_000,
  );

// العمر بالسنين من تاريخ الميلاد (YYYY-MM-DD) في يوم معيّن
export function ageOn(birthDate, day) {
  if (!birthDate) return null;
  const [by, bm, bd] = birthDate.split("-").map(Number);
  const [y, m, d] = day.split("-").map(Number);
  let age = y - by;
  if (m < bm || (m === bm && d < bd)) age -= 1;
  return age >= 0 ? age : null;
}

// السعرات اليومية المقترحة (Mifflin-St Jeor): محتاجة النوع والعمر والطول والوزن
// ← null لو بيانات ناقصة
export function suggestCalories({ gender, age, heightCm, weightKg, activityLevel, goal }) {
  if (!gender || !(age > 0) || !(heightCm > 0) || !(weightKg > 0)) return null;
  const bmr =
    10 * weightKg + 6.25 * heightCm - 5 * age + (gender === "male" ? 5 : -161);
  const tdee = bmr * (ACTIVITY_FACTOR[activityLevel] ?? 1.2);
  const kcal = tdee + (GOAL_DELTA[goal] ?? 0);
  // مايقلش عن حد آمن
  const floor = gender === "male" ? 1500 : 1200;
  return Math.round(Math.max(floor, kcal) / 10) * 10;
}

// مؤشر كتلة الجسم
export function bmiOf(weightKg, heightCm) {
  if (!(weightKg > 0) || !(heightCm > 0)) return null;
  const m = heightCm / 100;
  return Math.round((weightKg / (m * m)) * 10) / 10;
}

// آخر يوم مسموح فيه الصرف حسب السياسة (null = مفيش نهاية)
export function lastUseDay(endDate, { expiry = "end", graceDays = 0 } = {}) {
  if (expiry === "balance") return null;
  if (expiry === "grace") return addDaysStr(endDate, Math.max(0, graceDays));
  return endDate;
}

// حالة الاشتراك للعرض
// cancelled | frozen | upcoming (لسه مابدأش) | finished (الرصيد خلص) | expired | active
export function planState(p, settings, day) {
  if (p.planStatus === "cancelled") return "cancelled";
  if (p.planStatus === "frozen") return "frozen";
  if (p.remaining <= 0) return "finished";
  if (p.startDate > day) return "upcoming";
  const last = lastUseDay(p.endDate, settings);
  if (last && day > last) return "expired";
  return "active";
}

// سطر الكاشير المصروف من الباقة: سعره اللي هيتدفع
// العادي: صفر | المطعم: فرق الحجم والإضافات (السعر - سعر أصغر حجم من غير إضافات)
export function planLinePrice(l) {
  if (!l?.plan) return Number(l?.price) || 0;
  if (!l.rest) return 0;
  const extra = (Number(l.price) || 0) - (Number(l.planBase) || 0);
  return extra > 0.0001 ? Math.round(extra * 100) / 100 : 0;
}

// بند الباقة يغطي الصنف؟ (الأصناف المحددة / الأقسام وفروعها / الاتنين فاضيين = أي صنف)
// cats: أقسام البند بفروعها (Set)
export function bucketCovers(b, productId, categoryId) {
  const pids = b.productIds ?? [];
  const cids = b.catSet ?? new Set(b.categoryIds ?? []);
  if (!pids.length && !cids.size) return true;
  return pids.includes(productId) || (categoryId != null && cids.has(categoryId));
}

// الأقسام وفروعها (القسم الرئيسي بيغطي الفرعي)
// categories: [{ id, parentId }]
export function expandCategories(ids, categories) {
  const out = new Set(ids ?? []);
  let grew = true;
  while (grew) {
    grew = false;
    for (const c of categories) {
      if (c.parentId && out.has(c.parentId) && !out.has(c.id)) {
        out.add(c.id);
        grew = true;
      }
    }
  }
  return out;
}
