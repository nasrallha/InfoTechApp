// ============================================================
// حساب الفواتير (مشترك بين الشاشة والسيرفر)
// - الشاشة تستخدمه لتحديث الأرقام أول بأول
// - السيرفر يعيد الحساب بنفسه ولا يثق في أرقام المتصفح
//
// أوضاع الضريبة (taxMode):
//   exclusive = السعر غير شامل: الضريبة تُضاف فوق الصافي
//   inclusive = السعر شامل: الضريبة تُستخرج من الإجمالي
//   none      = بدون ضريبة: النسبة صفر لكل الأصناف
//
// الخصم دائماً قبل الضريبة:
//   1) خصم الصنف (نسبة أو مبلغ) من (الكمية × السعر)
//   2) خصم الفاتورة (نسبة أو مبلغ) يتوزع على الأصناف حسب قيمة كل صنف
//      (حتى تكون ضريبة كل صنف صحيحة، ويُرجَّع الصنف بالمبلغ الذي دُفع فعلاً)
// المبالغ تُقرّب على مستوى كل سطر (خانات العملة)، والإجماليات = مجموع السطور
// ============================================================

// تقريب لعدد خانات معيّن
export const round = (value, decimals = 2) => {
  const f = 10 ** decimals;
  return Math.round((Number(value) + Number.EPSILON) * f) / f;
};

const sum = (list, key) => list.reduce((s, x) => s + (x[key] ?? 0), 0);

// قيمة الخصم من مبلغ: نسبة أو مبلغ ثابت (لا يتجاوز المبلغ نفسه)
export function discountOf(base, type, value, decimals = 2) {
  const v = Math.max(0, Number(value) || 0);
  const raw = type === "percent" ? (base * Math.min(v, 100)) / 100 : v;
  return Math.min(round(raw, decimals), Math.max(0, base));
}

// الصافي والضريبة والإجمالي من مبلغ بعد الخصم
function applyTax(amount, rate, taxMode, decimals) {
  if (taxMode === "inclusive") {
    const net = round(amount / (1 + rate / 100), decimals);
    return { net, tax: round(amount - net, decimals), total: amount };
  }
  const tax = round((amount * rate) / 100, decimals);
  return { net: amount, tax, total: round(amount + tax, decimals) };
}

// ------------------------------------------------------------
// حساب فاتورة كاملة
// items: [{ qty, price, discountType, discountValue, taxRate, ...أي بيانات أخرى }]
//   taxMode في السطر (اختياري): وضع ضريبة خاص بالصنف (المبيعات: كل صنف
//   حسب شاشته شامل أو غير شامل)، وإلا وضع الفاتورة
// يرجع: { lines: [...items + المبالغ], totals }
// ------------------------------------------------------------
// coupon (اختياري): كوبون الخصم { discountType, value, maxDiscount } - بعد خصم الفاتورة
// cashback (اختياري): المطلوب صرفه من رصيد الكاش باك (خصم بعد الكوبون)
//   بحد أقصى cashbackMaxPercent% من الفاتورة بعد خصمها
// الاتنين بيتوزعوا على السطور زي خصم الفاتورة (totals.couponDiscount / cashbackDiscount للعرض)
export function calcInvoice({
  items,
  taxMode = "exclusive",
  discountType = "amount",
  discountValue = 0,
  decimals = 2,
  coupon = null,
  cashback = 0,
  cashbackMaxPercent = 100,
  // أصناف مالهاش دعوة بالكاش باك (الباقات): مالهاش نصيب في خصمه
  noCashbackIds = [],
}) {
  const d = decimals;

  // 1) كل سطر: الإجمالي وخصم الصنف
  const lines = items.map((it) => {
    const qty = Number(it.qty) || 0;
    const price = Number(it.price) || 0;
    const gross = round(qty * price, d);
    const itemDiscount = discountOf(
      gross,
      it.discountType,
      it.discountValue,
      d,
    );
    return {
      ...it,
      gross,
      itemDiscount,
      afterItem: round(gross - itemDiscount, d),
    };
  });

  // 2) خصم الفاتورة وتوزيعه على السطور حسب قيمة كل سطر
  // (السطر اللي noInvoiceDiscount: مالوش نصيب في خصم الفاتورة، زي رسوم المطعم:
  //  الخدمة / التوصيل / التبغ ← بتفضل بقيمتها الكاملة)
  const share = (l) => (l.noInvoiceDiscount ? 0 : l.afterItem);
  const base = round(lines.reduce((s, l) => s + share(l), 0), d);
  const noCb = new Set(noCashbackIds.map(Number));
  const cbShare = (l) => (noCb.has(Number(l.productId)) ? 0 : share(l));
  const cbRaw = round(lines.reduce((s, l) => s + cbShare(l), 0), d);
  const manualDiscount = discountOf(base, discountType, discountValue, d);
  // الكوبون والكاش باك على الباقي بعد خصم الفاتورة
  const afterManual = round(base - manualDiscount, d);
  const couponDiscount = coupon ? couponDiscountOf(coupon, afterManual, d) : 0;
  // أساس الكاش باك: نصيب الأصناف المسموحة من الباقي بعد خصم الفاتورة والكوبون
  const cbBase =
    cbRaw === base ? round(afterManual - couponDiscount, d)
      : base > 0 ? round((cbRaw * (afterManual - couponDiscount)) / base, d) : 0;
  const cashbackCap = round(
    (cbBase * Math.min(100, Math.max(0, Number(cashbackMaxPercent) || 0))) / 100,
    d,
  );
  const cashbackDiscount = Math.max(
    0,
    Math.min(round(Number(cashback) || 0, d), cbBase, cashbackCap),
  );
  const invoiceDiscount = round(manualDiscount + couponDiscount + cashbackDiscount, d);

  // توزيع مبلغ على السطور حسب weight (آخر سطر له قيمة يأخذ الباقي بالظبط)
  const spread = (amount, weight, total) => {
    let last = -1;
    lines.forEach((l, i) => {
      if (weight(l) > 0) last = i;
    });
    let done = 0;
    return lines.map((l, i) => {
      if (!(amount > 0) || !(weight(l) > 0)) return 0;
      const part = i === last ? round(amount - done, d) : round((amount * weight(l)) / total, d);
      done = round(done + part, d);
      return part;
    });
  };
  // مفيش أصناف مستثناة من الكاش باك (أو مفيش كاش باك): الخصم كله توزيعة واحدة
  const parts =
    cbRaw === base || !(cashbackDiscount > 0)
      ? spread(invoiceDiscount, share, base)
      : (() => {
          const other = spread(round(manualDiscount + couponDiscount, d), share, base);
          const cb = spread(cashbackDiscount, cbShare, cbRaw);
          return other.map((x, i) => round(x + cb[i], d));
        })();

  const result = lines.map((l, i) => {
    const part = Math.min(parts[i], l.afterItem);

    // 3) الضريبة (وضع السطر لو موجود، وإلا وضع الفاتورة)
    const mode = l.taxMode ?? taxMode;
    const rate = mode === "none" ? 0 : Number(l.taxRate) || 0;
    const amount = round(l.afterItem - part, d);
    const { net, tax, total } = applyTax(amount, rate, mode, d);

    return { ...l, taxRate: rate, invoiceDiscount: part, net, tax, total };
  });

  return {
    lines: result,
    totals: { ...totalsOf(result, d), couponDiscount, cashbackDiscount },
  };
}

// خصم الكوبون من مبلغ: نسبة (بحد أقصى maxDiscount لو موجود) أو مبلغ ثابت
// (أقل فاتورة بتتفحص في السيرفر برسالة واضحة - هنا الحساب بس)
export function couponDiscountOf(coupon, base, decimals = 2) {
  const amount = discountOf(base, coupon.discountType, coupon.value, decimals);
  const max = Number(coupon.maxDiscount) || 0;
  return max > 0 ? Math.min(amount, round(max, decimals)) : amount;
}

// إجماليات مجموعة سطور
export function totalsOf(lines, decimals = 2) {
  const d = decimals;
  return {
    subtotal: round(sum(lines, "gross"), d),
    itemsDiscount: round(sum(lines, "itemDiscount"), d),
    invoiceDiscount: round(sum(lines, "invoiceDiscount"), d),
    net: round(sum(lines, "net"), d),
    tax: round(sum(lines, "tax"), d),
    total: round(sum(lines, "total"), d),
  };
}

// ------------------------------------------------------------
// سطر مرتجع من سطر أصلي
// original: السطر الأصلي { qty, price, itemDiscount, invoiceDiscount, net, tax, total }
// returned: ما رُجّع منه قبل ذلك (نفس الحقول، أصفار لو لا يوجد)
// qty: الكمية المرتجعة الآن
// - لو يرجّع كل الباقي: يأخذ الباقي من المبالغ بالظبط (بدون فروق تقريب)
// - غير ذلك: بنسبة الكمية من السطر الأصلي
// ------------------------------------------------------------
const QTY_SCALE = 1000; // الكميات بـ 3 خانات عشرية

export const sameQty = (a, b) =>
  Math.round(Number(a) * QTY_SCALE) === Math.round(Number(b) * QTY_SCALE);

export const qtyMinus = (a, b) => round(Number(a) - Number(b), 3);

export function calcReturnLine(original, returned, qty, decimals = 2) {
  const d = decimals;
  const remaining = qtyMinus(original.qty, returned.qty ?? 0);
  const gross = round(qty * original.price, d);

  if (sameQty(qty, remaining)) {
    const rest = (key) => round((original[key] ?? 0) - (returned[key] ?? 0), d);
    return {
      qty,
      gross,
      itemDiscount: rest("itemDiscount"),
      invoiceDiscount: rest("invoiceDiscount"),
      net: rest("net"),
      tax: rest("tax"),
      total: rest("total"),
    };
  }

  const ratio = qty / Number(original.qty);
  const part = (key) => round((original[key] ?? 0) * ratio, d);
  const net = part("net");
  const tax = part("tax");
  return {
    qty,
    gross,
    itemDiscount: part("itemDiscount"),
    invoiceDiscount: part("invoiceDiscount"),
    net,
    tax,
    total: round(net + tax, d),
  };
}

// ------------------------------------------------------------
// سعر الوحدة من إجمالي سطر مكتوب يدويًا (تعديل إجمالي السطر)
// total: الإجمالي النهائي المطلوب للسطر (شامل الضريبة)
// invoiceDiscount: نصيب السطر الحالي من خصم الفاتورة (مبلغ ثابت في الحساب؛
//   ده تقدير أولي بس — لو فيه خصم فاتورة/كوبون/كاش باك، التوزيع بيتغير
//   مع السعر، فالدقة النهائية من solvePriceForLineTotal تحت)
// يرجع { price, total, drift } أو null لو المدخلات غير صالحة
// السعر بـ 4 خانات عشرية (زي ما السيرفر بيحفظه)، وبنختار أقرب سعر
// يخلي إجمالي السطر المحسوب أقرب ما يمكن للمكتوب
// ------------------------------------------------------------
export function priceFromLineTotal({
  total,
  qty,
  discountType = "amount",
  discountValue = 0,
  invoiceDiscount = 0,
  taxRate = 0,
  taxMode = "exclusive",
  decimals = 2,
}) {
  const d = decimals;
  const target = round(total, d);
  const q = Number(qty) || 0;
  if (!(target > 0) || !(q > 0)) return null;
  const rate = taxMode === "none" ? 0 : Number(taxRate) || 0;
  // المبلغ بعد كل الخصومات وقبل الضريبة (أو شاملها في inclusive)
  const amount =
    taxMode === "inclusive" ? target : target / (1 + rate / 100);
  const afterItem = amount + (Number(invoiceDiscount) || 0);
  let gross;
  if (discountType === "percent") {
    const p = Math.min(100, Math.max(0, Number(discountValue) || 0));
    if (p >= 100) return null;
    gross = afterItem / (1 - p / 100);
  } else {
    gross = afterItem + Math.max(0, Number(discountValue) || 0);
  }
  if (!(gross > 0)) return null;

  const lineTotal = (price) => {
    const g = round(q * price, d);
    const disc = discountOf(g, discountType, discountValue, d);
    const amt = round(g - disc - (Number(invoiceDiscount) || 0), d);
    return applyTax(Math.max(0, amt), rate, taxMode, d).total;
  };
  const base = round(gross / q, 4);
  let best = null;
  for (const k of [0, -1, 1, -2, 2, -3, 3]) {
    const price = round(base + k * 0.0001, 4);
    if (!(price > 0)) continue;
    const t = lineTotal(price);
    const drift = round(Math.abs(t - target), d);
    if (!best || drift < best.drift) best = { price, total: t, drift };
    if (drift === 0) break;
  }
  return best;
}

// ------------------------------------------------------------
// حل سعر الوحدة اللي يخلي إجمالي السطر = المكتوب، بحساب الفاتورة كاملة
// lineTotalAt(price): إجمالي السطر بعد حساب الفاتورة كلها بالسعر ده
//   (خصم الفاتورة والكوبون والكاش باك والعروض بيتوزعوا من جديد كل مرة،
//   فمعاملة نصيب السطر كمبلغ ثابت كانت بتفرق كتير مع خصم نسبة)
// بحث ثنائي (الإجمالي بيزيد مع السعر) + أقرب سعر بـ 4 خانات عشرية
// يرجع { price, total, drift } — drift صفر في الغالب، وممكن هللة واحدة
// لو خطوة السعر (0.0001 × الكمية × الضريبة) عدّت الإجمالي المطلوب
// ------------------------------------------------------------
export function solvePriceForLineTotal({ total, initialPrice, lineTotalAt, decimals = 2 }) {
  const d = decimals;
  const target = round(total, d);
  const initial = Number(initialPrice) || 0;
  if (!(target > 0) || !(initial > 0) || typeof lineTotalAt !== "function") return null;
  let lo = 0.0001;
  let hi = Math.max(initial * 2, initial + 1);
  while (lineTotalAt(hi) < target && hi < 1e7) hi *= 2;
  for (let i = 0; i < 80; i++) {
    const mid = (lo + hi) / 2;
    if (lineTotalAt(mid) < target) lo = mid;
    else hi = mid;
  }
  const base = round((lo + hi) / 2, 4);
  let best = null;
  for (let k = -10; k <= 10; k++) {
    const price = round(base + k * 0.0001, 4);
    if (!(price > 0)) continue;
    const t = round(lineTotalAt(price), d);
    const drift = round(Math.abs(t - target), d);
    if (!best || drift < best.drift) best = { price, total: t, drift };
    if (drift === 0 && k >= 0) break;
  }
  return best;
}
