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
// لوحات ألوان المطعم: الافتراضية زيتوني/ذهبي دافئة مميزة عن كحلي البرنامج
export const RESTAURANT_PALETTES = {
  olive: { primary:"#5b6b2f", primaryHover:"#4c5a27", primaryActive:"#3e4a20", primarySoft:"#f2f4e6", primaryBorder:"#cfd8ae", accent:"#c98a2d", ink:"#333d1d", inkDeep:"#293216", header:"#46531f", tableHead:"#eef1dc", tableHeadText:"#333d1d", tableHeadBorder:"#d9dfc0", text:"#23281a", text2:"#4c523e", muted:"#6f7560", border:"#e3e6d4", borderStrong:"#ccd2b2", bg:"#f6f5ec", bgSubtle:"#fbfaf3" },
  ember: { primary:"#a63d22", primaryHover:"#8f331c", primaryActive:"#772a17", primarySoft:"#fbf0ea", primaryBorder:"#eec6b6", accent:"#d99a2b", ink:"#4a2115", inkDeep:"#3a190f", header:"#7c2d18", tableHead:"#f7e6dc", tableHeadText:"#5c2717", tableHeadBorder:"#eccdbd", text:"#2b1c16", text2:"#5c463c", muted:"#82685c", border:"#efe0d6", borderStrong:"#e0c6b4", bg:"#faf4ee", bgSubtle:"#fdf9f4" },
  charcoal: { primary:"#b85c1e", primaryHover:"#9e4d17", primaryActive:"#843f12", primarySoft:"#fbf1e7", primaryBorder:"#efcfb2", accent:"#e0a32e", ink:"#26221f", inkDeep:"#1c1917", header:"#3a332d", tableHead:"#f3e9dc", tableHeadText:"#3a2c1e", tableHeadBorder:"#e6d5bf", text:"#24201c", text2:"#51463c", muted:"#7a6d60", border:"#eae0d2", borderStrong:"#d8c6ae", bg:"#f7f2ea", bgSubtle:"#fcf8f1" },
  teal: { primary:"#0f766e", primaryHover:"#0c635d", primaryActive:"#0a514c", primarySoft:"#e8f5f2", primaryBorder:"#b7ddd6", accent:"#d99a2b", ink:"#123c38", inkDeep:"#0d2e2b", header:"#155e57", tableHead:"#def0ec", tableHeadText:"#123c38", tableHeadBorder:"#c2e2da", text:"#18302d", text2:"#3d5a56", muted:"#63807b", border:"#dbe9e5", borderStrong:"#bcd6cf", bg:"#f0f6f3", bgSubtle:"#f7fbf9" },
  navy: null, // ألوان البرنامج الأصلية
};
export function restaurantPalette(theme) {
  const key = theme?.palette || "olive";
  return key in RESTAURANT_PALETTES ? RESTAURANT_PALETTES[key] : RESTAURANT_PALETTES.olive;
}
export function restaurantThemeCssVars(theme) {
  const pal = restaurantPalette(theme);
  if (!pal) return "";
  const kebab = (k) => k.replace(/[A-Z]/g, (m) => "-" + m.toLowerCase());
  return `:root{${Object.entries(pal).map(([k,v])=>`--c-${kebab(k)}:${v};`).join("")}}`;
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
export const RESTAURANT_REPORT_KEYS = ["daily","sales","vat","tobacco","invoiceProfit","profit","expenses","shifts"];
