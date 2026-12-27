// طرق الدفع في الكاشير: التحويل البنكي مش بيظهر في شاشة الكاشير
// (لسه موجود في الفواتير والسندات وباقي الشاشات)
export const cashierMethods = (methods = []) =>
  methods.filter((m) => m?.type !== "transfer");

const roundTo = (value, decimals = 2) => {
  const f = 10 ** decimals;
  return Math.round((Number(value) || 0) * f) / f;
};

// تقسيم على طريقتين: كتابة مبلغ في واحدة تملأ المتبقي في التانية تلقائياً
// (نقدي 100 من 117.90 ← مدى 17.90، والعكس) والمجموع دايماً = الإجمالي بالظبط
export function splitRows(total, rows, changedKey, amount, decimals = 2) {
  const grand = roundTo(Math.max(0, total), decimals);
  const value = roundTo(Math.min(grand, Math.max(0, amount)), decimals);
  if (rows.length !== 2) {
    return rows.map((r) => (r.key === changedKey ? { ...r, amount: value } : r));
  }
  return rows.map((r) =>
    r.key === changedKey
      ? { ...r, amount: value }
      : { ...r, amount: roundTo(grand - value, decimals) },
  );
}
