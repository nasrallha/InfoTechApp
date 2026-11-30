"use client";

import { Space } from "antd";
import { useTranslations } from "next-intl";
import { useSearchParams } from "next/navigation";
import { usePathname, useRouter } from "@/i18n/routing";
import DayPicker from "@/components/common/DayPicker";

// ============================================================
// من / إلى لقوايم المستندات (الافتراضي في الصفحة: النهارده)
// بيكتب ?from= ?to= في الرابط ويرجّع لأول صفحة، وباقي الفلاتر زي ما هي
// range: { from, to } من الصفحة (parseListRange)
// ============================================================
export default function ListRangePicker({ range }) {
  const t = useTranslations("Purchases");
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();

  const go = (from, to) => {
    const q = new URLSearchParams(params?.toString() ?? "");
    q.delete("page");
    if (from) q.set("from", from);
    else q.delete("from");
    if (to) q.set("to", to);
    else q.delete("to");
    const qs = q.toString();
    router.push(`${pathname}${qs ? `?${qs}` : ""}`);
  };

  return (
    <Space wrap size={8}>
      <DayPicker
        allowClear
        style={{ width: 160 }}
        placeholder={t("RangeFrom")}
        value={range?.from ?? undefined}
        max={range?.to ?? undefined}
        onChange={(v) => go(v ?? null, range?.to ?? null)}
      />
      <DayPicker
        allowClear
        style={{ width: 160 }}
        placeholder={t("RangeTo")}
        value={range?.to ?? undefined}
        min={range?.from ?? undefined}
        onChange={(v) => go(range?.from ?? null, v ?? null)}
      />
    </Space>
  );
}
