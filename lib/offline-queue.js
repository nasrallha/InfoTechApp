// ============================================================
// منطق الأوفلاين النقي (من غير متصفح ولا قاعدة بيانات) - قابل للاختبار
// - ترتيب المزامنة: البيانات الأساسية الأول، وبعدها المستندات
//   وكل مجموعة بترتيب وقت الإنشاء على الجهاز
// - رقم مؤقت واضح على الإيصال: OFF-<device>-<seq>
// - المخزون المحلي = لقطة آخر اتصال + أثر العمليات المعلّقة
// - استبدال المعرفات المؤقتة (أصناف/عملاء/موردين اتعملوا أوفلاين)
//   بالمعرفات الرسمية بعد مزامنة البيانات الأساسية
// ============================================================

export const OFFLINE_KINDS = [
  "product",
  "customer",
  "supplier",
  "sale",
  "purchase",
  "saleReturn",
  "purchaseReturn",
];

const MASTER = new Set(["product", "customer", "supplier"]);

export const isMasterKind = (kind) => MASTER.has(kind);

// ترتيب الإرسال للسيرفر: أساسي الأول (بترتيب الإنشاء)،
// وبعده البيع والشراء مخلوطين بترتيب وقت حدوثهم على الجهاز
// ← الرقم الرسمي بيطلع بالتسلسل الطبيعي لوقت البيع
export function sortForSync(entries) {
  const byTime = (a, b) =>
    String(a.createdAt).localeCompare(String(b.createdAt)) ||
    (a.localSeq ?? 0) - (b.localSeq ?? 0);
  const masters = entries.filter((e) => isMasterKind(e.kind)).sort(byTime);
  const docs = entries.filter((e) => !isMasterKind(e.kind)).sort(byTime);
  return [...masters, ...docs];
}

// الرقم المؤقت اللي يطبع على الإيصال قبل المزامنة
export function tempNumber(deviceId, localSeq) {
  const dev = String(deviceId ?? "dev").replace(/[^a-zA-Z0-9]/g, "").slice(-6) || "dev";
  return `OFF-${dev}-${localSeq}`;
}

// معرف مؤقت لصنف/عميل/مورد اتعمل أوفلاين (سالب عشان ما يتصادمش مع الرسمي)
// بيتحول للمعرف الرسمي وقت المزامنة من خريطة tempId -> id
export const isTempId = (id) => typeof id === "number" && id < 0;

// استبدال المعرفات المؤقتة في حمولة مستند بخريطة المزامنة
// بيرجع { payload, missing: [tempIds لسه ما اتزامنتش] }
export function resolveTempIds(payload, mapping) {
  const missing = [];
  const swap = (id) => {
    if (!isTempId(id)) return id;
    const real = mapping[String(id)] ?? mapping[id];
    if (!real) {
      missing.push(id);
      return id;
    }
    return real;
  };
  const next = { ...payload };
  if (isTempId(next.customerId)) next.customerId = swap(next.customerId);
  if (isTempId(next.supplierId)) next.supplierId = swap(next.supplierId);
  if (isTempId(next.saleId)) next.saleId = swap(next.saleId);
  if (isTempId(next.purchaseId)) next.purchaseId = swap(next.purchaseId);
  if (Array.isArray(next.items)) {
    next.items = next.items.map((l) =>
      isTempId(l.productId) ? { ...l, productId: swap(l.productId) } : l,
    );
  }
  return { payload: next, missing: [...new Set(missing)] };
}

// أثر العمليات المعلّقة على رصيد كل صنف (بالوحدة الأساسية)
// بيع: ناقص | شراء: زائد | صنف جديد برصيد افتتاحي: زائد
export function pendingStockDelta(entries) {
  const delta = new Map();
  const add = (id, qty) => {
    if (id == null) return;
    delta.set(id, (delta.get(id) ?? 0) + qty);
  };
  for (const e of entries) {
    const p = e.payload ?? {};
    if (["sale", "purchase", "saleReturn", "purchaseReturn"].includes(e.kind)) {
      // بيع ومرتجع شراء: خروج | شراء ومرتجع بيع: دخول
      const sign = e.kind === "sale" || e.kind === "purchaseReturn" ? -1 : 1;
      for (const l of p.items ?? []) {
        add(l.productId, sign * Number(l.qty || 0) * Number(l.factor || 1));
      }
    } else if (e.kind === "product" && e.tempId != null) {
      add(e.tempId, Number(p.startStock || 0));
    }
  }
  return delta;
}

// الرصيد المحلي المعروض = رصيد اللقطة + أثر المعلّق
export function localStock(snapshotStock, productId, delta) {
  return Number(snapshotStock || 0) + (delta?.get(productId) ?? 0);
}

// بحث في لقطة الأصناف (نفس سلوك بحث السيرفر تقريباً):
// باركود/كود مطابق تماماً الأول، وبعده بحث بالاسم/الكود
export function searchSnapshot(products, query, limit = 20) {
  const q = String(query ?? "").trim();
  if (!q) return [];
  const exact = [];
  const partial = [];
  const ql = q.toLowerCase();
  for (const p of products ?? []) {
    const unit = (p.units ?? []).find((u) => u.barcode === q);
    if (p.code === q || unit) {
      exact.push({ ...p, exactUnitId: unit?.unit?.id ?? p.units?.[0]?.unit?.id ?? null });
      continue;
    }
    if (
      String(p.code ?? "").includes(q) ||
      String(p.arName ?? "").includes(q) ||
      String(p.enName ?? "").toLowerCase().includes(ql)
    ) {
      partial.push(p);
    }
  }
  return [...exact, ...partial].slice(0, limit);
}

// تصفح اللقطة بالفئة والصفحات (شبكة الكاشير أوفلاين)
export function browseSnapshot(products, { categoryId, page = 1, pageSize = 24, excludeIds = [] } = {}) {
  const excluded = new Set(excludeIds);
  const rows = (products ?? []).filter(
    (p) =>
      !excluded.has(p.id) &&
      (!categoryId || p.categoryId === categoryId || p.parentCategoryId === categoryId),
  );
  const start = (page - 1) * pageSize;
  return { total: rows.length, page, rows: rows.slice(start, start + pageSize) };
}

// حد صلب أوفلاين: الرصيد المحلي (لقطة آخر اتصال - بيع أوفلاين
// + شراء/مرتجع بيع أوفلاين) هو أقصى ما يمكن بيعه، حتى لو البيع
// بالسالب مفعّل أونلاين. الخدمات من غير مخزون.
// lines: [{ productId, qty, factor }] و products برصيدها المحلي
export function offlineStockViolations(products, lines) {
  const byId = new Map((products ?? []).map((p) => [p.id, p]));
  const wanted = new Map();
  for (const l of lines ?? []) {
    wanted.set(
      l.productId,
      (wanted.get(l.productId) ?? 0) + Number(l.qty || 0) * Number(l.factor || 1),
    );
  }
  const violations = [];
  for (const [productId, qty] of wanted) {
    const p = byId.get(productId);
    if (!p || p.isService) continue;
    const available = Math.max(0, Number(p.stock || 0));
    if (qty > available + 1e-9) {
      violations.push({ productId, arName: p.arName, enName: p.enName, available, wanted: qty });
    }
  }
  return violations;
}

// مدفوعات فاتورة أوفلاين: اختيار طريقة دفع (نقدي مثلاً) من غير مبلغ
// مدخل = دفع الإجمالي كله بيها (زي شاشة البيع الأونلاين بالظبط).
// قبل كده كان المدفوع صفر فالمدفوعات فاضية والسيرفر اعتبرها آجل
// ورفضها CustomerRequiredForCredit رغم اختيار النقدي.
// methodId فاضي + paid فاضي = آجل (لازم عميل، الشاشة تتحقق).
export function offlinePayments({ methods = [], total = 0, methodId = null, paid = null }) {
  const amount = Number(paid);
  if (methodId && amount > 0) return [{ paymentMethodId: methodId, amount }];
  if (methodId && total > 0) return [{ paymentMethodId: methodId, amount: total }];
  if (!methodId && amount > 0) {
    const cash = methods.find((m) => m.type === "cash") ?? methods[0];
    if (cash) return [{ paymentMethodId: cash.id, amount }];
  }
  return [];
}

// إصلاح عملية بيع عالقة اتعملت بالنسخة القديمة: نقدي مختار لكن
// المدفوعات ما اتبعتتش، ومفيش عميل (الآجل من غير عميل مستحيل)
// ← المقصود نقدي مدفوع بالكامل. بيرجع payload مصلح أو نفسه.
export function repairOfflineSalePayload(payload, { methods = [], total = 0 } = {}) {
  const p = payload ?? {};
  const paid = (p.payments ?? []).reduce((s, x) => s + Number(x.amount || 0), 0);
  if (p.customerId || paid > 0 || !(total > 0)) return p;
  const method =
    methods.find((m) => m.id === p.paymentMethodId) ??
    methods.find((m) => m.type === "cash") ??
    methods[0];
  if (!method) return p;
  return { ...p, payments: [{ paymentMethodId: method.id, amount: total }] };
}
