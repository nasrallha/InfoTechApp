"use client";

import { useRef, useState } from "react";
import { Select, Tabs } from "antd";
import { UserOutlined } from "@ant-design/icons";
import { useLocale, useTranslations } from "next-intl";
import PageHeader from "@/components/common/PageHeader";
import { useCan } from "@/components/auth/AuthProvider";
import { listPlansAction, searchPlanCustomersAction } from "@/actions/meal-plan.actions";
import SubscriptionsTab from "./SubscriptionsTab";
import PlansTab from "./PlansTab";
import PlanReportsTab from "./PlanReportsTab";
import PlanSettingsTab from "./PlanSettingsTab";
import CustomerProfileDrawer from "./CustomerProfileDrawer";
import "./meal-plans.css";

// ============================================================
// الأكل الصحي والرجيم (وحدة mealPlans)
// المشتركين | الباقات | التقارير | الإعدادات + ملف العميل (الصحي والمتابعة والكشف)
// ============================================================
export default function MealPlansView({ initialPlans, settings: initialSettings, customerId = null }) {
  const t = useTranslations("MealPlans");
  const locale = useLocale();
  const can = useCan();
  const nm = (x) => (x ? (locale === "ar" ? x.arName : x.enName) : "");
  const [plans, setPlans] = useState(initialPlans);
  const [settings, setSettings] = useState(initialSettings);
  const [profileId, setProfileId] = useState(customerId);
  const [options, setOptions] = useState([]);
  const timer = useRef(null);

  const reloadPlans = async () => {
    const res = await listPlansAction();
    if (res.success) setPlans(res.data);
  };
  const searchCustomers = (q) => {
    clearTimeout(timer.current);
    timer.current = setTimeout(async () => {
      const res = await searchPlanCustomersAction(q);
      if (res.success)
        setOptions(
          res.data.map((c) => ({
            value: c.id,
            label: `${c.code} - ${nm(c)}${c.phone ? ` (${c.phone})` : ""}`,
          })),
        );
    }, 250);
  };

  const tabs = [
    {
      key: "subs",
      label: t("Subscribers"),
      children: <SubscriptionsTab plans={plans} onProfile={setProfileId} />,
    },
    {
      key: "plans",
      label: t("Plans"),
      children: <PlansTab plans={plans} onChanged={reloadPlans} />,
    },
    ...(can("mealPlans.reports")
      ? [
          {
            key: "reports",
            label: t("Reports"),
            children: <PlanReportsTab plans={plans} onProfile={setProfileId} />,
          },
        ]
      : []),
    {
      key: "settings",
      label: t("Settings"),
      children: (
        <PlanSettingsTab settings={settings} onSaved={setSettings} onDemoAdded={reloadPlans} />
      ),
    },
  ];

  return (
    <>
      <PageHeader
        title={t("Title")}
        extra={
          <Select
            showSearch
            filterOption={false}
            onSearch={searchCustomers}
            options={options}
            value={null}
            suffixIcon={<UserOutlined />}
            placeholder={t("OpenCustomerProfile")}
            style={{ width: 280, maxWidth: "100%" }}
            onChange={(v) => v && setProfileId(v)}
          />
        }
      />
      <Tabs items={tabs} />
      {profileId && (
        <CustomerProfileDrawer customerId={profileId} onClose={() => setProfileId(null)} />
      )}
    </>
  );
}
