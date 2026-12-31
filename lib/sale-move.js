import { can } from "./permissions.js";

// نقل فاتورة بيع لفرع آخر: قواعد نقية (تتختبر من غير قاعدة بيانات)
// الصلاحية: تعديل المبيعات + عرض كل الفروع (المدير والمالك عندهم الاتنين)
export const canMoveSaleBranch = (user) =>
  can(user, "sales.update") && can(user, "allBranches.view");

// سبب منع النقل قبل قيود التعديل العامة (زكاة/مرتجعات/سندات/وردية مقفولة)
// sale: { branchId, quotation, warrantyClaim, restaurantOrder, tailorOrder,
//         rentInstallment, constructionAdvance, constructionCertificate,
//         _count: { laundryOrders, customerPlans, planUsages, carRentals, bookings } }
export function saleMoveBlockReason(sale, targetBranchId) {
  if (sale.branchId === targetBranchId) return "SaleMoveSameBranch";
  const c = sale._count ?? {};
  const linked =
    sale.quotation ||
    sale.warrantyClaim ||
    sale.restaurantOrder ||
    sale.tailorOrder ||
    sale.rentInstallment ||
    sale.constructionAdvance ||
    sale.constructionCertificate ||
    (c.laundryOrders ?? 0) > 0 ||
    (c.customerPlans ?? 0) > 0 ||
    (c.planUsages ?? 0) > 0 ||
    (c.carRentals ?? 0) > 0 ||
    (c.bookings ?? 0) > 0;
  return linked ? "SaleMoveLinked" : null;
}

// وردية الفرع المستهدف اللي تتعلق بيها الفاتورة: وردية الناقل المفتوحة،
// وإلا الوردية المفتوحة الوحيدة في الفرع، وإلا مفيش (null)
export function pickTargetShift(openShifts, userId) {
  return (
    openShifts.find((s) => s.userId === userId)?.id ??
    (openShifts.length === 1 ? openShifts[0].id : null)
  );
}
