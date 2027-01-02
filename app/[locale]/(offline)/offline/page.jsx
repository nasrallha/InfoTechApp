import { Suspense } from "react";
import { connection } from "next/server";
import { getPageAccess } from "@/lib/auth";
import { getOpenShift } from "@/services/shift.service";
import NoAccess from "@/components/common/NoAccess";
import FullPageLoader from "@/components/common/FullPageLoader";
import OfflineHome from "@/components/offline/OfflineHome";

// البرنامج أوفلاين: رئيسية بقائمة الشاشات يختار منها المستخدم
// (مش كاشير إجباري، ومن غير اختيار وردية للدخول أو القوائم)
async function Content() {
  const { user, allowed } = await getPageAccess("sales.create");
  const pos = allowed ? { allowed: true } : await getPageAccess("sales.pos");
  if (!allowed && !pos.allowed) return <NoAccess />;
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
