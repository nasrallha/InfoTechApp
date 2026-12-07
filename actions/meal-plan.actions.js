"use server";

// الأكل الصحي والرجيم (وحدة mealPlans): الباقات والاشتراكات والملف الصحي والتقارير
import { z } from "zod";
import { runAction } from "@/lib/action";
import { AppError } from "@/lib/errors";
import { prisma } from "@/lib/prisma";
import { assertModule } from "@/lib/modules";
import { idField } from "@/validations/common.schema";
import { FREE_LINE_CODE } from "@/lib/free-line";
import { seedMealPlanDemo } from "@/services/meal-plan-demo.service";
import {
  deferredSchema,
  healthSchema,
  periodSchema,
  planCheckoutSchema,
  planSaveSchema,
  planSettingsSchema,
  statementSchema,
  subActionSchema,
  subListSchema,
  weightSchema,
} from "@/validations/meal-plan.schema";
import {
  deletePlan,
  listPlans,
  planPickData,
  plansForSale,
  savePlan,
  savePlanSettings,
} from "@/services/meal-plan.service";
import {
  cancelUsage,
  customerPlanSummary,
  customerProfile,
  listSubscriptions,
  planOnlyCheckout,
  subAction,
  usageForPrint,
} from "@/services/customer-plan.service";
import {
  addWeight,
  deleteWeight,
  saveHealth,
} from "@/services/customer-health.service";
import {
  deferredRevenue,
  packagesReport,
} from "@/services/meal-plan-report.service";

const view = { permission: "mealPlans.view" };
const manage = { permission: "mealPlans.manage" };
const subs = { permission: "mealPlans.subscriptions" };
const health = { permission: "mealPlans.health" };
const reports = { permission: "mealPlans.reports" };
// الكاشير أو شاشة الاشتراكات
const posOrView = { permission: ["sales.pos", "mealPlans.view"] };

// ---------- الباقات ----------
export const listPlansAction = async () =>
  runAction(null, null, () => listPlans(), view);

// الأقسام + أسماء أصناف البنود (نموذج الباقة والممنوعات في الملف الصحي)
export const planPickDataAction = async () =>
  runAction(null, null, () => planPickData(), {
    permission: ["mealPlans.view", "mealPlans.manage", "mealPlans.health"],
  });

export const savePlanAction = async (input) =>
  runAction(planSaveSchema, input, (d) => savePlan(d), manage);

export const deletePlanAction = async (id) =>
  runAction(idField, id, (d) => deletePlan(d), manage);

export const savePlanSettingsAction = async (input) =>
  runAction(planSettingsSchema, input, (d) => savePlanSettings(d), manage);

// بيانات تجريبية: أقسام وأصناف منيو بقيمها الغذائية + 3 باقات (الموجود مش بيتكرر)
export const seedMealPlanDemoAction = async () =>
  runAction(
    z.any(),
    null,
    (_d, user) => {
      // لمالك البرنامج بس
      if (!user.isOwner) throw new AppError("Forbidden");
      return seedMealPlanDemo(user);
    },
    manage,
  );

// بحث الأصناف (بنود الباقة والممنوعات): الاسم / الكود
const qSchema = z.string().trim().max(60);
export const searchPlanProductsAction = async (q) =>
  runAction(
    qSchema,
    q,
    async (text) => {
      await assertModule("mealPlans");
      if (!text) return [];
      return prisma.product.findMany({
        where: {
          isActive: true,
          mealPlan: null,
          // استبعاد الأصناف الداخلية (رسوم المطعم والبند الحر)
          NOT: [{ code: { startsWith: "FEE-" } }, { code: FREE_LINE_CODE }],
          OR: [
            { arName: { contains: text } },
            { enName: { contains: text } },
            { code: { startsWith: text } },
          ],
        },
        orderBy: { id: "asc" },
        take: 30,
        select: { id: true, code: true, arName: true, enName: true },
      });
    },
    { permission: ["mealPlans.manage", "mealPlans.health"] },
  );

// بحث العملاء (ملف العميل)
export const searchPlanCustomersAction = async (q) =>
  runAction(
    qSchema,
    q,
    async (text) => {
      await assertModule("mealPlans");
      if (!text) return [];
      return prisma.customer.findMany({
        where: {
          OR: [
            { arName: { contains: text } },
            { enName: { contains: text } },
            { phone: { contains: text } },
            ...(/^\d+$/.test(text) ? [{ code: Number(text) }] : []),
          ],
        },
        orderBy: { id: "asc" },
        take: 30,
        select: { id: true, code: true, arName: true, enName: true, phone: true },
      });
    },
    view,
  );

// ---------- الكاشير ----------
// الباقات المتاحة للبيع (نافذة «بيع باقة»)
export const plansForSaleAction = async () =>
  runAction(null, null, (_, user) => plansForSale(user), { permission: "sales.pos" });

// رصيد العميل والممنوعات
export const customerPlanSummaryAction = async (customerId) =>
  runAction(idField, customerId, (d) => customerPlanSummary(d), posOrView);

// كل السطور من الباقة: إيصال استهلاك من غير فاتورة
export const planCheckoutAction = async (input) =>
  runAction(planCheckoutSchema, input, (d, user) => planOnlyCheckout(d, user), {
    permission: "sales.pos",
  });

// إيصال الاستهلاك للطباعة
export const usagePrintAction = async (id) =>
  runAction(idField, id, (d) => usageForPrint(d), posOrView);

export const cancelUsageAction = async (id) =>
  runAction(idField, id, (d, user) => cancelUsage(d, user), subs);

// ---------- الاشتراكات ----------
export const listSubscriptionsAction = async (input) =>
  runAction(subListSchema, input, (d) => listSubscriptions(d), view);

export const subscriptionAction = async (input) =>
  runAction(subActionSchema, input, (d, user) => subAction(d, user), subs);

// ---------- ملف العميل والمتابعة ----------
export const customerProfileAction = async (input) =>
  runAction(statementSchema, input, (d) => customerProfile(d), view);

export const saveHealthAction = async (input) =>
  runAction(healthSchema, input, (d) => saveHealth(d), health);

export const addWeightAction = async (input) =>
  runAction(weightSchema, input, (d, user) => addWeight(d, user), health);

export const deleteWeightAction = async (id) =>
  runAction(idField, id, (d) => deleteWeight(d), health);

// ---------- التقارير ----------
export const packagesReportAction = async (input) =>
  runAction(periodSchema, input, (d) => packagesReport(d), reports);

export const deferredRevenueAction = async (input) =>
  runAction(deferredSchema, input, (d) => deferredRevenue(d), reports);
