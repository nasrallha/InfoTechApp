// وضع «مطعم فقط»: المطعم هو نشاط التشغيل الوحيد (ميزات الولاء/الموظفين/الأكل الصحي لا تكسره)
export const RESTAURANT_CONFLICTING_MODULES = ["laundry","realEstate","tailoring","contracting","carRental","bookings","technicians","vehicles","maintenanceContracts","warrantyClaims","serials"];
export function isRestaurantOnly(modules = []) {
  const m = new Set(modules || []);
  return m.has("restaurant") && !RESTAURANT_CONFLICTING_MODULES.some((k) => m.has(k));
}
// مسارات لا تظهر ولا تُفتح في وضع المطعم فقط (المشتريات/مرتجعها والفئات مستثناة)
export const RESTAURANT_BLOCKED_PREFIXES = ["/products","/units","/inventory","/serials","/warranty-claims","/technicians","/maintenance-contracts","/follow-ups","/vehicles","/settings/price-lists","/admin/products-bulk","/printing/barcode","/printing/barcodes"];
export const RESTAURANT_BLOCKED_EXACT = ["/invoices/sales","/invoices/sales/new","/invoices/quotations","/invoices/quotations/new","/invoices/export-sales","/invoices/export-sales/new","/invoices/sales-notes","/invoices/sales-notes/new"];
export function isRestaurantBlockedPath(pathname = "") {
  const p = "/" + String(pathname).replace(/^\/[a-z]{2}(?=\/|$)/, "").replace(/^\//, "");
  if (RESTAURANT_BLOCKED_EXACT.includes(p)) return true;
  // صفحات فواتير البيع بأنواعها (لكن المشتريات ومرتجعها مسموحة)
  if (/^\/invoices\/(sales|quotations|export-sales|sales-notes)(\/|$)/.test(p)) return true;
  return RESTAURANT_BLOCKED_PREFIXES.some((x) => p === x || p.startsWith(x + "/"));
}
// سعر الفرع: غياب السطر = السعر العام؛ sizeId=0 للصنف بلا حجم
export function resolveBranchPrice(branchPrices, productId, branchId, sizeId, fallback) {
  const row = (branchPrices || []).find((r) => Number(r.productId)===Number(productId) && Number(r.branchId)===Number(branchId) && Number(r.sizeId||0)===Number(sizeId||0));
  return row ? Number(row.price) : fallback;
}
export function isAvailableInBranch(availability, productId, branchId) {
  const row = (availability || []).find((r) => Number(r.productId)===Number(productId) && Number(r.branchId)===Number(branchId));
  return row ? row.isAvailable !== false : true;
}
// الرسوم من الإعدادات ما لم توجد صلاحية restaurant.fees
export function resolveRestaurantFees({ settings, orderType, serviceType, servicePercent, deliveryFee, canFees }) {
  const svcOn = Number(settings?.servicePercent || 0) > 0 && (!settings?.serviceDineInOnly || orderType === "dinein" || orderType === "local");
  const defService = svcOn ? Number(settings.servicePercent) : 0;
  const defServiceType = settings?.serviceType || "percent";
  const defDelivery = orderType === "delivery" ? Number(settings?.deliveryFee || 0) : 0;
  if (!canFees) return { serviceType: defServiceType, servicePercent: defService, deliveryFee: defDelivery };
  const clamp = (v, max) => Math.min(Math.max(Number(v)||0, 0), max);
  return {
    serviceType: serviceType === "amount" ? "amount" : "percent",
    servicePercent: clamp(servicePercent ?? defService, serviceType === "amount" ? 100000 : 100),
    deliveryFee: clamp(deliveryFee ?? defDelivery, 100000),
  };
}
export const RESTAURANT_REPORT_KEYS = ["daily","sales","items","purchases","vat","tobacco","invoiceProfit","profit","expenses","shifts"];
