// ============================================================
// ربح الفاتورة (حساب نقي - الشاشة والتقرير والاختبارات)
// الإيراد = صافي الفاتورة بدون ضريبة بعد خصم السطور وخصم الفاتورة
// التكلفة = مجموع (الكمية × تكلفة الوحدة اللي اتباعت بيها)
//   تكلفة الوحدة المختارة لو مكتوبة، وإلا تكلفة الوحدة الأساسية × عامل التحويل
//   (نفس حساب السيرفر وقت الحفظ في sale.service: lineUnitCost)
// الربح = الإيراد - التكلفة، والهامش = الربح ÷ الإيراد %
// ============================================================

const n = (v) => (v == null || Number.isNaN(Number(v)) ? 0 : Number(v));
const round = (v, d = 2) => {
  const f = 10 ** d;
  return Math.round((n(v) + Number.EPSILON) * f) / f;
};

// سطر شاشة البيع: { qty, cost (تكلفة الوحدة الأساسية), units, unitId }
// أو سطر جاهز: { qty, unitCost, factor, cost }
export function lineCost(line) {
  const unit = line?.units?.find((u) => u.unit?.id === line.unitId);
  const unitCost = n(unit?.cost ?? line?.unitCost);
  const factor = n(unit?.factor ?? line?.factor) || 1;
  const perUnit = unitCost > 0 ? unitCost : n(line?.cost) * factor;
  return round(n(line?.qty) * perUnit, 4);
}

// ربح فاتورة لسه بتتكتب: revenue = totals.net (بدون ضريبة بعد كل الخصومات)
export function calcInvoiceProfit({ revenue = 0, lines = [], decimals = 2 } = {}) {
  const cost = round(lines.reduce((s, l) => s + lineCost(l), 0), decimals);
  const rev = round(revenue, decimals);
  const profit = round(rev - cost, decimals);
  return {
    revenue: rev,
    cost,
    profit,
    margin: rev ? round((profit / rev) * 100, 2) : 0,
  };
}

// ربح مستند محفوظ (تقرير أرباح الفواتير): التكلفة المحفوظة وقت البيع
// المرتجع والإشعار الدائن بالسالب (بيقللوا الإيراد والتكلفة)، والمدين بالموجب
// (نفس إشارات تقرير الأرباح الحالي)
export function docProfit(doc = {}) {
  const sign = doc.type === "return" || doc.type === "credit" ? -1 : 1;
  const revenue = round(sign * n(doc.netAmount), 2);
  const cost = round(sign * n(doc.costAmount), 2);
  const profit = round(revenue - cost, 2);
  return {
    revenue,
    cost,
    profit,
    margin: revenue ? round((profit / revenue) * 100, 2) : 0,
  };
}
