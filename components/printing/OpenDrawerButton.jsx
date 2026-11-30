"use client";

import { useState } from "react";
import { Button } from "antd";
import { InboxOutlined } from "@ant-design/icons";
import { useLocale, useTranslations } from "next-intl";
import { message } from "@/components/common/feedback";
import { showActionError } from "@/components/common/actionError";
import { useCan } from "@/components/auth/AuthProvider";
import { agentPrinter, useDevicePrint } from "./DevicePrintProvider";
import { androidPrintOn, openDrawerViaRawbt } from "@/lib/android-print";
import { openDrawerAction } from "@/actions/print-agent.actions";

// ============================================================
// «فتح الدرج» يدوي (من غير بيع) - شاشة البيع ومرتجع البيع (والكاشير ليه زراره)
// طابعة الإيصالات على الجهاز (الوسيط) أو أندرويد (RawBT)، وكل فتحة بتتسجل
// بصلاحية sales.openDrawer
// ============================================================
export default function OpenDrawerButton({ size = "large" }) {
  const t = useTranslations("Pos");
  const tAlerts = useTranslations("Alerts");
  const locale = useLocale();
  const can = useCan();
  const device = useDevicePrint();
  const [busy, setBusy] = useState(false);
  if (!can("sales.openDrawer")) return null;

  const open = async () => {
    const agent = agentPrinter(device);
    const android = !agent && androidPrintOn();
    if (!agent && !android) return message.warning(t("OpenDrawerNoPrinter"));
    setBusy(true);
    const res = await openDrawerAction({ printerId: agent?.id ?? null });
    setBusy(false);
    if (!res.success) return showActionError(res, tAlerts, locale);
    if (android) openDrawerViaRawbt();
  };

  return (
    <Button size={size} icon={<InboxOutlined />} loading={busy} onClick={open}>
      {t("OpenDrawer")}
    </Button>
  );
}
