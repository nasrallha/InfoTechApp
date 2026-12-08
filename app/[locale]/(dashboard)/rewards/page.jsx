// الولاء والقسائم (وحدات cashback / coupons / giftCards): الكاش باك والكوبونات وكروت الهدايا والتقرير
import { Suspense } from "react";
import { connection } from "next/server";
import { getPageAccess } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { enabledModules } from "@/lib/modules";
import { getRewardSettings } from "@/services/rewards.service";
import { getActivePaymentMethods } from "@/services/payment-method.service";
import { getInvoicePrintSettings } from "@/services/invoice-print.service";
import NoAccess from "@/components/common/NoAccess";
import TableSkeleton from "@/components/common/TableSkeleton";
import RewardsView from "@/components/rewards/RewardsView";

async function Content() {
  const { user } = await getPageAccess("cashback.view");
  const modules = await enabledModules();
  // التبويبات المتاحة: الوحدة مفعّلة + الصلاحية
  const tabs = {
    cashback: modules.includes("cashback") && can(user, "cashback.view"),
    coupons: modules.includes("coupons") && can(user, "coupons.view"),
    giftCards:
      modules.includes("giftCards") &&
      (can(user, "giftCards.view") || can(user, "giftCards.sell")),
  };
  if (!tabs.cashback && !tabs.coupons && !tabs.giftCards) return <NoAccess />;
  await connection();
  const [settings, methods, printSettings] = await Promise.all([
    getRewardSettings(),
    tabs.giftCards ? getActivePaymentMethods() : [],
    tabs.giftCards ? getInvoicePrintSettings() : null,
  ]);
  return (
    <RewardsView
      tabs={tabs}
      settings={settings}
      methods={JSON.parse(JSON.stringify(methods.filter((m) => m.type !== "credit")))}
      // كرت الهدية: مقاس ورق الكاشير ولغة الطباعة (إعدادات الجهاز)
      printSettings={
        printSettings
          ? {
              paperSize: printSettings.paperSize === "58mm" ? "58mm" : "80mm",
              language: printSettings.language,
            }
          : null
      }
    />
  );
}

export default function Page() {
  return (
    <Suspense fallback={<TableSkeleton />}>
      <Content />
    </Suspense>
  );
}
