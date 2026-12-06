// Server Component: صفحة الإعدادات العامة
import { Suspense } from "react";
import { connection } from "next/server";
import { can } from "@/lib/permissions";
import { getPageAccess } from "@/lib/auth";
import { getSystemSettings } from "@/services/system-settings.service";
import { getShiftSettings } from "@/services/shift.service";
import { getPosSettingsForm } from "@/services/pos-settings.service";
import { hasModule } from "@/lib/modules";
import SystemSettingsForm from "@/components/settings/system/SystemSettingsForm";
import NoAccess from "@/components/common/NoAccess";
import TableSkeleton from "@/components/common/TableSkeleton";

async function SystemSettingsContent() {
  const { user, allowed } = await getPageAccess("systemSettings.view");
  if (!allowed) return <NoAccess />;

  await connection();
  // شاشة الكاشير بالأصناف: مش للأنشطة اللي من غير كاشير أو اللي كاشيرها بشاشتها (المطعم / المغسلة)
  const noPosCatalog = (
    await Promise.all(
      ["realEstate", "tailoring", "contracting", "carRental", "restaurant", "laundry"].map(hasModule),
    )
  ).some(Boolean);
  const [settings, shiftSettings, posSettings] = await Promise.all([
    getSystemSettings(),
    getShiftSettings(),
    noPosCatalog ? null : getPosSettingsForm(),
  ]);
  // لينك الحجز للعملاء: بكود الشركة (وضع الشركات)
  const { multiTenant, currentCompanyCode } = await import("@/lib/tenant");
  const bookingCode = multiTenant() ? await currentCompanyCode() : "main";
  // وضع القاعدة الواحدة (من غير لوحة التحكم): مدير النظام / المالك بيفعّل الوحدات من هنا
  const { savedModules } = await import("@/lib/modules");
  const modules =
    !multiTenant() && (user.isSuper || user.isOwner)
      ? {
          enabled: await savedModules(),
          fromEnv: (process.env.ERP_MODULES ?? "")
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean),
        }
      : null;

  return (
    <SystemSettingsForm
      settings={settings}
      shiftSettings={can(user, "systemSettings.shifts") ? shiftSettings : null}
      posSettings={posSettings}
      bookingCode={bookingCode}
      modules={modules}
      canEdit={can(user, "systemSettings.update")}
    />
  );
}

export default function SystemSettingsPage() {
  return (
    <Suspense fallback={<TableSkeleton />}>
      <SystemSettingsContent />
    </Suspense>
  );
}
