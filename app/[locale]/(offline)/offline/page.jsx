import { Suspense } from "react";
import { connection } from "next/server";
import { getPageAccess } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { getOpenShift } from "@/services/shift.service";
import NoAccess from "@/components/common/NoAccess";
import FullPageLoader from "@/components/common/FullPageLoader";
import OfflineHome from "@/components/offline/OfflineHome";

// البرنامج أوفلاين: رئيسية بقائمة الشاشات يختار منها المستخدم
// (مش كاشير إجباري، ومن غير اختيار وردية للدخول أو القوائم)
async function Content() {
  // الدخول بأي صلاحية من شاشات الأوفلاين، والكروت جوه حسب صلاحياته
  const checks = [
    "sales.create", "sales.pos", "purchases.create",
    "salesReturns.create", "purchaseReturns.create",
    "products.view", "customers.view", "suppliers.view",
  ];
  const { user } = await getPageAccess(checks[0]);
  if (!checks.some((perm) => can(user, perm))) return <NoAccess />;
  await connection();
  const shift = await getOpenShift(user).catch(() => null);
  return (
    <OfflineHome
      user={{ id: user.id }}
      branch={user.branch}
      shift={shift ? { id: shift.id } : null}
    />
  );
}

export default function OfflinePage() {
  return (
    <Suspense fallback={<FullPageLoader />}>
      <Content />
    </Suspense>
  );
}
