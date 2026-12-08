"use server";

// الولاء والقسائم (وحدات cashback / coupons / giftCards): الكاش باك وكوبونات الخصم وكروت الهدايا
import { z } from "zod";
import { runAction } from "@/lib/action";
import { prisma } from "@/lib/prisma";
import { AppError } from "@/lib/errors";
import { enabledModules } from "@/lib/modules";
import { can } from "@/lib/permissions";
import { idField } from "@/validations/common.schema";
import {
  cashbackDeductSchema,
  cashbackListSchema,
  cashbackSettingsSchema,
  couponCheckSchema,
  couponSchema,
  couponToggleSchema,
  giftCardListSchema,
  giftCardSettingsSchema,
  giftCardUpdateSchema,
  giftCodeSchema,
  manualCreditSchema,
  manualCreditUpdateSchema,
  rewardsReportSchema,
  sellGiftCardSchema,
} from "@/validations/rewards.schema";
import {
  cashbackBalance,
  getRewardSettings,
  noCashbackProductIds,
  saveCashbackSettings,
  saveGiftCardSettings,
} from "@/services/rewards.service";
import {
  addManualCredit,
  cancelManualCredit,
  deductCashback,
  deleteGiftCard,
  stopGiftCard,
  updateGiftCard,
  updateManualCredit,
  cashbackCustomers,
  checkCoupon,
  couponSales,
  customerCashback,
  deleteCoupon,
  giftCardDetail,
  giftCardLookup,
  listCoupons,
  listGiftCards,
  saveCoupon,
  sellGiftCard,
  toggleCoupon,
} from "@/services/rewards-admin.service";
import { assertModule } from "@/lib/modules";
import { cashbackLedger, couponReport, giftCardReport } from "@/services/rewards-report.service";

// الكاشير والفاتورة: أي حد بيبيع
const seller = { permission: ["sales.pos", "sales.create", "sales.update"] };

// ---------- الإعدادات ----------
export const rewardSettingsAction = async () =>
  runAction(null, null, () => getRewardSettings(), {
    permission: ["cashback.view", "giftCards.view", "coupons.view"],
  });

export const saveCashbackSettingsAction = async (input) =>
  runAction(cashbackSettingsSchema, input, (d) => saveCashbackSettings(d), {
    permission: "cashback.manage",
  });

export const saveGiftCardSettingsAction = async (input) =>
  runAction(giftCardSettingsSchema, input, (d) => saveGiftCardSettings(d), {
    permission: "giftCards.manage",
  });

// ---------- الكاشير / الفاتورة ----------
// رصيد كاش باك العميل
export const cashbackBalanceAction = async (customerId) =>
  runAction(
    idField,
    customerId,
    async (id) => {
      await assertModule("cashback");
      // أصناف الباقات: الشاشة بتستثنيها من الكاش باك (زي السيرفر)
      const [balance, noCashbackIds] = await Promise.all([
        cashbackBalance(id),
        noCashbackProductIds(await enabledModules()),
      ]);
      return { ...balance, noCashbackIds };
    },
    seller,
  );

export const checkCouponAction = async (input) =>
  runAction(couponCheckSchema, input, (d) => checkCoupon(d), seller);

export const giftCardLookupAction = async (code) =>
  runAction(giftCodeSchema, code, (d) => giftCardLookup(d), seller);

// ---------- الكاش باك ----------
export const cashbackCustomersAction = async (input) =>
  runAction(cashbackListSchema, input, (d) => cashbackCustomers(d), {
    permission: "cashback.view",
  });

export const customerCashbackAction = async (customerId) =>
  runAction(idField, customerId, (d) => customerCashback(d), {
    permission: "cashback.view",
  });

export const addManualCreditAction = async (input) =>
  runAction(manualCreditSchema, input, (d, user) => addManualCredit(d, user), {
    permission: "cashback.manage",
  });

// تعديل رصيد يدوي ما اتصرفش منه
export const updateManualCreditAction = async (input) =>
  runAction(
    manualCreditUpdateSchema,
    input,
    async (d) => {
      const { customerId } = await updateManualCredit(d);
      return customerCashback(customerId);
    },
    { permission: "cashback.manage" },
  );

// خصم يدوي من رصيد العميل
export const deductCashbackAction = async (input) =>
  runAction(cashbackDeductSchema, input, (d, user) => deductCashback(d, user), {
    permission: "cashback.manage",
  });

export const cancelManualCreditAction = async (id) =>
  runAction(
    idField,
    id,
    async (d) => {
      const { customerId } = await cancelManualCredit(d);
      return customerCashback(customerId);
    },
    { permission: "cashback.manage" },
  );

// ---------- الكوبونات ----------
export const listCouponsAction = async () =>
  runAction(null, null, () => listCoupons(), { permission: "coupons.view" });

export const saveCouponAction = async (input) =>
  runAction(
    couponSchema,
    input,
    (d, user) => {
      if (!can(user, d.id ? "coupons.update" : "coupons.create"))
        throw new AppError("Forbidden");
      return saveCoupon(d, user);
    },
    { permission: ["coupons.create", "coupons.update"] },
  );

export const toggleCouponAction = async (input) =>
  runAction(couponToggleSchema, input, (d) => toggleCoupon(d), {
    permission: "coupons.update",
  });

export const deleteCouponAction = async (id) =>
  runAction(idField, id, (d) => deleteCoupon(d), { permission: "coupons.delete" });

export const couponSalesAction = async (id) =>
  runAction(idField, id, (d) => couponSales(d), { permission: "coupons.view" });

// ---------- كروت الهدايا ----------
export const listGiftCardsAction = async (input) =>
  runAction(giftCardListSchema, input, (d) => listGiftCards(d), {
    permission: "giftCards.view",
  });

export const giftCardDetailAction = async (id) =>
  runAction(idField, id, (d) => giftCardDetail(d), {
    permission: ["giftCards.view", "giftCards.sell"],
  });

export const sellGiftCardAction = async (input) =>
  runAction(sellGiftCardSchema, input, (d, user) => sellGiftCard(d, user), {
    permission: "giftCards.sell",
  });

// حذف كرت ما اتصرفش منه (ومعاه سند القبض)
export const deleteGiftCardAction = async (id) =>
  runAction(idField, id, (d, user) => deleteGiftCard(d, user), {
    permission: "giftCards.cancel",
  });

// إيقاف كرت اتصرف منه (الباقي يتقفل)
export const stopGiftCardAction = async (id) =>
  runAction(idField, id, (d) => stopGiftCard(d), {
    permission: "giftCards.cancel",
  });

// تعديل تاريخ الانتهاء والعميل
export const updateGiftCardAction = async (input) =>
  runAction(giftCardUpdateSchema, input, (d) => updateGiftCard(d), {
    permission: "giftCards.manage",
  });

// ---------- التقرير: قسم واحد (الوحدة مفعّلة + صلاحية عرضها) ----------
const SECTION_PERM = {
  cashback: "cashback.view",
  coupons: "coupons.view",
  giftCards: "giftCards.view",
};
export const rewardsReportAction = async (input) =>
  runAction(
    rewardsReportSchema,
    input,
    async (d, user) => {
      await assertModule(d.section);
      if (!can(user, SECTION_PERM[d.section])) throw new AppError("Forbidden");
      // من غير «كل الفروع»: فرعه بس
      const branchId = can(user, "allBranches.view") ? (d.branchId ?? null) : user.branch.id;
      const args = { ...d, branchId };
      if (d.section === "cashback") return cashbackLedger(args);
      if (d.section === "coupons") return couponReport(args);
      return giftCardReport(args);
    },
    { permission: Object.values(SECTION_PERM) },
  );

// بحث العملاء (إضافة رصيد يدوي / مشتري الكرت)
export const searchRewardCustomersAction = async (q) =>
  runAction(
    z.string().trim().max(100),
    q,
    async (text) => {
      if (!text) return [];
      return prisma.customer.findMany({
        where: {
          isActive: true,
          OR: [
            { arName: { contains: text } },
            { enName: { contains: text } },
            { phone: { contains: text } },
            ...(/^\d+$/.test(text) ? [{ code: Number(text) }] : []),
          ],
        },
        orderBy: { id: "desc" },
        take: 20,
        select: { id: true, code: true, arName: true, enName: true, phone: true },
      });
    },
    { permission: ["cashback.view", "cashback.manage", "giftCards.sell"] },
  );
