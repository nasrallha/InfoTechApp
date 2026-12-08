"use client";

import { useRef, useState } from "react";
import { Select, Tabs } from "antd";
import { UserOutlined } from "@ant-design/icons";
import { useLocale, useTranslations } from "next-intl";
import PageHeader from "@/components/common/PageHeader";
import { searchRewardCustomersAction } from "@/actions/rewards.actions";
import CashbackTab from "./CashbackTab";
import CouponsTab from "./CouponsTab";
import GiftCardsTab from "./GiftCardsTab";
import RewardsReportTab from "./RewardsReportTab";
import "./rewards.css";

// ============================================================
// الولاء والقسائم: الكاش باك / الكوبونات / كروت الهدايا / التقرير
// tabs: { cashback, coupons, giftCards } المتاحة (الوحدة + الصلاحية)
// ============================================================
// reportSections: أقسام التقرير المتاحة، branches: فلتر الفرع (لو بيشوف كل الفروع)
export default function RewardsView({
  tabs,
  settings: initialSettings,
  methods,
  printSettings,
  reportSections = [],
  branches = null,
}) {
  const t = useTranslations("Rewards");
  const [settings, setSettings] = useState(initialSettings);
  const items = [
    tabs.cashback && {
      key: "cashback",
      label: t("Cashback"),
      children: <CashbackTab settings={settings.cashback} onSettings={setSettings} />,
    },
    tabs.coupons && { key: "coupons", label: t("Coupons"), children: <CouponsTab /> },
    tabs.giftCards && {
      key: "giftCards",
      label: t("GiftCards"),
      children: (
        <GiftCardsTab
          settings={settings.giftCards}
          onSettings={setSettings}
          methods={methods}
          printSettings={printSettings}
        />
      ),
    },
    reportSections.length > 0 && {
      key: "report",
      label: t("Report"),
      children: <RewardsReportTab sections={reportSections} branches={branches} />,
    },
  ].filter(Boolean);
  return (
    <>
      <PageHeader title={t("Title")} />
      <Tabs items={items} destroyOnHidden />
    </>
  );
}

// اختيار عميل بالبحث (الاسم / الجوال / الكود)
// initial: { value, label } للعميل المختار من قبل (التعديل) عشان اسمه يظهر
export function CustomerSearch({ value, onChange, style, placeholder, initial = null }) {
  const t = useTranslations("Rewards");
  const locale = useLocale();
  const [options, setOptions] = useState(() => (initial ? [initial] : []));
  const timer = useRef(null);
  const nm = (c) => (locale === "ar" ? c.arName : c.enName);
  const search = (q) => {
    clearTimeout(timer.current);
    timer.current = setTimeout(async () => {
      const res = await searchRewardCustomersAction(q);
      if (res.success)
        setOptions(
          res.data.map((c) => ({
            value: c.id,
            label: `${c.code} - ${nm(c)}${c.phone ? ` (${c.phone})` : ""}`,
          })),
        );
    }, 250);
  };
  return (
    <Select
      showSearch
      allowClear
      filterOption={false}
      onSearch={search}
      options={options}
      value={value ?? null}
      onChange={(v) => onChange(v ?? null)}
      suffixIcon={<UserOutlined />}
      placeholder={placeholder ?? t("SearchCustomer")}
      style={style ?? { width: "100%" }}
    />
  );
}
