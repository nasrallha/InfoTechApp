// حالة قائمة الأصناف (صفحة/حجم/فلاتر/ترتيب) تسافر في الرابط رايح جاي
// بين القائمة وفورم التعديل، عشان الرجوع يقف على نفس الصنف بنفس الفلترة
// بدل ما يرجع لأول صفحة ويدوّر من الأول.

export const PRODUCTS_PAGE_SIZES = [20, 50, 100, 200];
const SORT_FIELDS = ["code", "name", "cost", "price"];

const intOr = (v, fallback) => {
  const n = Number(Array.isArray(v) ? v[0] : v);
  return Number.isInteger(n) && n > 0 ? n : fallback;
};
const textOr = (v) =>
  String(Array.isArray(v) ? (v[0] ?? "") : (v ?? "")).trim().slice(0, 100);
const boolOrNull = (v) => {
  const s = Array.isArray(v) ? v[0] : v;
  if (s === "1" || s === true) return true;
  if (s === "0" || s === false) return false;
  return null;
};

// من باراميترات الرابط (searchParams) أو من حالة الجدول → حالة نظيفة موحّدة
export function parseProductsListState(params = {}) {
  const pageSize = intOr(params.pageSize, 50);
  const sortField = SORT_FIELDS.includes(params.sortField)
    ? params.sortField
    : null;
  return {
    page: intOr(params.page, 1),
    pageSize: PRODUCTS_PAGE_SIZES.includes(pageSize) ? pageSize : 50,
    code: textOr(params.code),
    name: textOr(params.name),
    category: textOr(params.category),
    warehouseId: intOr(params.warehouseId, null),
    serial: boolOrNull(params.serial),
    status: boolOrNull(params.status),
    sortField,
    sortOrder: sortField
      ? params.sortOrder === "ascend"
        ? "ascend"
        : "descend"
      : null,
    // الصنف اللي نرجع نقف عليه مظلّل (بعد تعديل/إضافة)
    focusId: intOr(params.focus, null),
  };
}

// الحالة → نص باراميترات (الفاضي/الافتراضي مبيتكتبش عشان الرابط يفضل قصير)
export function productsListQuery(state = {}) {
  const s = parseProductsListState({
    ...state,
    serial: state.serial === null || state.serial === undefined ? undefined : state.serial ? "1" : "0",
    status: state.status === null || state.status === undefined ? undefined : state.status ? "1" : "0",
    focus: state.focusId ?? state.focus,
  });
  const q = new URLSearchParams();
  if (s.page > 1) q.set("page", String(s.page));
  if (s.pageSize !== 50) q.set("pageSize", String(s.pageSize));
  if (s.code) q.set("code", s.code);
  if (s.name) q.set("name", s.name);
  if (s.category) q.set("category", s.category);
  if (s.warehouseId) q.set("warehouseId", String(s.warehouseId));
  if (s.serial !== null) q.set("serial", s.serial ? "1" : "0");
  if (s.status !== null) q.set("status", s.status ? "1" : "0");
  if (s.sortField) {
    q.set("sortField", s.sortField);
    q.set("sortOrder", s.sortOrder);
  }
  if (s.focusId) q.set("focus", String(s.focusId));
  return q.toString();
}

// رابط الرجوع للقائمة بنفس الحالة + تظليل الصنف
export function productsReturnUrl(state, focusId) {
  const q = productsListQuery({ ...state, focusId });
  return q ? `/products?${q}` : "/products";
}

// ترتيب الصنف (0-based) داخل النتيجة المفلترة → رقم صفحته
export const pageForIndex = (index, pageSize) =>
  Math.floor(Math.max(index, 0) / pageSize) + 1;
