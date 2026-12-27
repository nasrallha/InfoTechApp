"use server";

// كاشير المطعم: الحساب (فاتورة + رقم الطلب) والطاولات المفتوحة
import { runAction } from "@/lib/action";
import { AppError } from "@/lib/errors";
import { can } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { idField } from "@/validations/common.schema";
import { createSaleSchema } from "@/validations/sale.schema";
import {
  cancelRestaurantOrderSchema,
  restaurantCheckoutSchema,
  restaurantOrdersQuerySchema,
  saveOpenOrderSchema,
} from "@/validations/restaurant.schema";
import {
  buildRestaurantSale,
  cancelOpenOrder,
  listTodayOrders,
  saveOpenOrder,
} from "@/services/restaurant-pos.service";
import { orderFields } from "@/services/restaurant-link.service";
import { createSale, deleteSale, updateSale } from "@/services/sale.service";
import { logAudit } from "@/lib/audit";
import { getRestaurantSaleForEdit } from "@/services/restaurant-pos.service";
import { restaurantPlanCheckout } from "@/services/customer-plan.service";
import { afterSaleSaved } from "@/services/zatca-invoice.service";

const pos = { permission: "sales.pos" };

// الحساب: السيرفر بيبني سطور الفاتورة وأسعارها والرسوم، والطلب بيتسجل مع الفاتورة
export const restaurantCheckoutAction = async (input) =>
  runAction(restaurantCheckoutSchema, input, async (d, user) => {
    const built = await buildRestaurantSale(d, user);
    // الأكل الصحي: السطور المصروفة من الباقة (لازم عميل)
    const planLines = built.planLines;
    if (planLines.length && !d.customerId)
      throw new AppError("MealPlanCustomerRequired");
    // الطلب كله من الباقة (ومفيش رسوم): طلب للمطبخ والتوصيل + إيصال استهلاك من غير فاتورة
    if (!built.items.length) {
      if (!planLines.length) throw new AppError("NoItems");
      const usage = await restaurantPlanCheckout(d, planLines, user);
      const order = await prisma.restaurantOrder.findUnique({
        where: { id: usage.restaurantOrderId },
        select: { id: true, dailyNo: true },
      });
      return { id: null, planOnly: true, planUsageId: usage.id, order };
    }
    if (d.editingSaleId) {
      if (!can(user, "sales.update")) throw new AppError("Forbidden");
      await updateSale({ id: d.editingSaleId, source: "pos", customerId: d.customerId ?? null, discountType: d.discountType, discountValue: d.discountValue, couponCode: d.couponCode, cashbackUse: d.cashbackUse, giftCards: d.giftCards, notes: null, items: built.items, payments: d.payments, tenderedAmount: d.tenderedAmount, restaurantPrices: built.restaurantPrices, noDiscountProductIds: built.feeProductIds }, user);
      const ord = await prisma.restaurantOrder.findUnique({ where: { saleId: d.editingSaleId }, select: { id: true, dailyNo: true } });
      if (ord) await prisma.restaurantOrder.update({ where: { id: ord.id }, data: { ...orderFields({ ...d, ...built.resolvedFees }), orderLines: d.lines, status: "paid" } });
      await logAudit(user, "restaurant.editInvoice", "sale", d.editingSaleId, { orderId: ord?.id ?? null });
      const zatca = await afterSaleSaved(d.editingSaleId, { background: true });
      const full = await prisma.sale.findUnique({ where: { id: d.editingSaleId }, select: { id: true, number: true, docCode: true, totalAmount: true } });
      return { ...full, totalAmount: Number(full.totalAmount), zatca, order: ord };
    }
    const parsed = createSaleSchema.safeParse({
      source: "pos",
      customerId: d.customerId ?? null,
      discountType: d.discountType,
      discountValue: d.discountValue,
      // الكوبون والكاش باك وكروت الهدايا
      couponCode: d.couponCode,
      cashbackUse: d.cashbackUse,
      giftCards: d.giftCards,
      notes: null,
      items: built.items,
      payments: d.payments,
      tenderedAmount: d.tenderedAmount,
      requestId: d.requestId ?? null,
    });
    if (!parsed.success)
      throw new AppError(parsed.error.issues[0]?.message ?? "ValidationError");
    const saved = await createSale(
      {
        ...parsed.data,
        restaurantPrices: built.restaurantPrices,
        // الرسوم (الخدمة / التوصيل / التبغ) بقيمتها الكاملة: مالهاش نصيب في خصم الفاتورة
        noDiscountProductIds: built.feeProductIds,
        restaurantOrder: {
          ...orderFields({ ...d, ...built.resolvedFees }),
          orderId: d.orderId ?? null,
          lines: d.lines,
          total: 0,
        },
        planUse: planLines.length ? { lines: planLines } : undefined,
      },
      user,
    );
    // إجمالي الطلب = إجمالي الفاتورة
    const order = await prisma.restaurantOrder.findUnique({
      where: { saleId: saved.id },
      select: { id: true, dailyNo: true },
    });
    if (order)
      await prisma.restaurantOrder.update({
        where: { id: order.id },
        data: {
          total: Number(saved.totalAmount ?? 0),
          // فيه سطور من الباقة: السطور كلها تفضل مع الطلب (المطبخ وإعادة الطباعة)
          ...(planLines.length ? { orderLines: d.lines } : {}),
        },
      });
    const zatca = await afterSaleSaved(saved.id, { background: true });
    return { ...saved, zatca, order };
  }, pos);

// الطاولة: حفظ / إضافة أصناف (من غير فاتورة)
export const saveOpenOrderAction = async (input) =>
  runAction(saveOpenOrderSchema, input, (d, user) => saveOpenOrder(d, user), pos);

// طلبات اليوم (المفتوحة الأول) + البحث برقم الطلب أو الطاولة
export const restaurantOrdersAction = async (input) =>
  runAction(
    restaurantOrdersQuerySchema,
    input,
    (d, user) => listTodayOrders(d, user),
    pos,
  );

// إلغاء طاولة مفتوحة (من غير فاتورة)
export const cancelOpenOrderAction = async (input) =>
  runAction(
    cancelRestaurantOrderSchema,
    input,
    (d, user) => {
      if (!can(user, "sales.pos")) throw new AppError("Forbidden");
      return cancelOpenOrder(d.id, d.reason, user);
    },
    pos,
  );

export const restaurantSaleForEditAction = async (id) =>
  runAction(idField, id, (d, user) => {
    if (!can(user, "sales.update")) throw new AppError("Forbidden");
    return getRestaurantSaleForEdit(d, user);
  }, pos);
export const deleteRestaurantSaleAction = async (input) =>
  runAction(cancelRestaurantOrderSchema, input, async (d, user) => {
    if (!can(user, "sales.delete")) throw new AppError("Forbidden");
    const res = await deleteSale(d.id, user);
    await logAudit(user, "restaurant.deleteInvoice", "sale", d.id, { reason: d.reason });
    return res;
  }, pos);
