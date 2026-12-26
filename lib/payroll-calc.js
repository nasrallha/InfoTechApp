// ============================================================
// حساب المرتب الشهري (دالة صافية - عليها اختبارات)
// الصافي = الراتب الأساسي + البدلات + الإضافي + المكافآت
//         - السلف - الخصومات - الغياب
// السلفة اتصرفت نقداً/شبكة وقت ما اتاخدت، فخصمها هنا من الصافي
// معناه إن صرف المرتب بيخرج الصافي بس = مفيش ازدواج في الخروج.
// الغياب: اليوم = (الأساسي + البدلات) / 30
// ============================================================

const r2 = (v) => Math.round((Number(v) || 0) * 100) / 100;

export const MOVEMENT_TYPES = ["advance", "partial", "deduction", "overtime", "bonus", "absence"];

// قيمة أيام الغياب من الراتب الشهري (الأساسي + البدلات) على 30 يوم
export function absenceAmount(baseSalary, allowances, days) {
  return r2(((Number(baseSalary) || 0) + (Number(allowances) || 0)) / 30 * (Number(days) || 0));
}

// employee: { baseSalary, allowances }
// movements: [{ type, amount }] حركات الشهر الواحد
export function calcPayroll(employee, movements = []) {
  const sum = (type) =>
    r2(movements.filter((m) => m.type === type).reduce((s, m) => s + (Number(m.amount) || 0), 0));
  const baseSalary = r2(employee?.baseSalary);
  const allowances = r2(employee?.allowances);
  const overtime = sum("overtime");
  const bonus = sum("bonus");
  const advances = sum("advance");
  const deductions = sum("deduction");
  const absence = sum("absence");
  const partials = sum("partial");
  const gross = r2(baseSalary + allowances + overtime + bonus);
  const net = r2(gross - advances - deductions - absence);
  // جزء من المرتب اتصرف فعلاً قبل آخر الشهر: المتبقي = الصافي - الأجزاء
  const remaining = r2(net - partials);
  return { baseSalary, allowances, overtime, bonus, advances, deductions, absence, partials, gross, net, remaining };
}
