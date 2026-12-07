// الأكل الصحي والرجيم (وحدة mealPlans): المشتركين والباقات والتقارير والإعدادات + ملف العميل
// ?customer=<id>: يفتح ملف العميل على طول
import { Suspense } from "react";
import { connection } from "next/server";
import { getPageAccess } from "@/lib/auth";
import { hasModule } from "@/lib/modules";
import { getPlanSettings, listPlans } from "@/services/meal-plan.service";
import NoAccess from "@/components/common/NoAccess";
import TableSkeleton from "@/components/common/TableSkeleton";
import MealPlansView from "@/components/meal-plans/MealPlansView";

async function Content({ searchParams }) {
  const { allowed } = await getPageAccess("mealPlans.view");
  if (!allowed || !(await hasModule("mealPlans"))) return <NoAccess />;
  await connection();
  const sp = await searchParams;
  const [plans, settings] = await Promise.all([listPlans(), getPlanSettings()]);
  const customerId = Number(sp?.customer) || null;
  return (
    <MealPlansView
      initialPlans={JSON.parse(JSON.stringify(plans))}
      settings={settings}
      customerId={customerId}
    />
  );
}

export default function Page({ searchParams }) {
  return (
    <Suspense fallback={<TableSkeleton />}>
      <Content searchParams={searchParams} />
    </Suspense>
  );
}
