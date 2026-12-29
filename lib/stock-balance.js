// رصيد الصنف في شاشة البيع (حساب نقي)
// stock: رصيد مستودع الفرع بالوحدة الأساسية، neededBase: المطلوب في
// سطور الفاتورة كلها بالوحدة الأساسية، factor: عامل الوحدة المختارة
const n = (v) => (v == null || Number.isNaN(Number(v)) ? 0 : Number(v));
const r3 = (v) => Math.round((v + Number.EPSILON) * 1000) / 1000;

export function stockBalance({ stock, neededBase = 0, factor = 1 } = {}) {
  if (stock == null) return null;
  const f = n(factor) || 1;
  const remainingBase = r3(n(stock) - n(neededBase));
  return {
    stockBase: r3(n(stock)),
    remainingBase,
    stockInUnit: r3(n(stock) / f),
    remainingInUnit: r3(remainingBase / f),
    short: remainingBase < -1e-9,
  };
}
