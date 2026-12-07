"use client";

import { useState } from "react";
import { Button, Card, Col, InputNumber, Popconfirm, Radio, Row, Space } from "antd";
import { ExperimentOutlined, SaveOutlined } from "@ant-design/icons";
import { useLocale, useTranslations } from "next-intl";
import { message } from "@/components/common/feedback";
import { showActionError } from "@/components/common/actionError";
import { useCan, useCurrentUser } from "@/components/auth/AuthProvider";
import { C } from "@/lib/theme";
import { EXPIRY_MODES } from "@/lib/meal-plans";
import { savePlanSettingsAction, seedMealPlanDemoAction } from "@/actions/meal-plan.actions";

// ============================================================
// إعدادات الباقات (وحدة mealPlans): انتهاء الباقة اللي لسه فيها رصيد
// end: تنتهي في تاريخها | grace: تكمل أيام سماح بعده | balance: لحد ما الرصيد يخلص
// ============================================================
export default function PlanSettingsTab({ settings, onSaved, onDemoAdded }) {
  const t = useTranslations("MealPlans");
  const tAlerts = useTranslations("Alerts");
  const locale = useLocale();
  const can = useCan();
  // البيانات التجريبية: لمالك البرنامج بس
  const isOwner = Boolean(useCurrentUser()?.isOwner);
  const [expiry, setExpiry] = useState(settings.expiry);
  const [graceDays, setGraceDays] = useState(settings.graceDays || 7);
  const [busy, setBusy] = useState(false);
  const [seeding, setSeeding] = useState(false);

  // بيانات تجريبية (أقسام + أصناف منيو + باقات)
  const seed = async () => {
    setSeeding(true);
    const res = await seedMealPlanDemoAction();
    setSeeding(false);
    if (!res.success) return showActionError(res, tAlerts, locale);
    message.success(t("DemoAdded", res.data));
    onDemoAdded?.();
  };

  const save = async () => {
    setBusy(true);
    const res = await savePlanSettingsAction({ expiry, graceDays: graceDays || 0 });
    setBusy(false);
    if (!res.success) return showActionError(res, tAlerts, locale);
    message.success(t("SettingsSaved"));
    onSaved(res.data);
  };

  return (
    <Row gutter={[16, 16]}>
      <Col xs={24} lg={14}>
        <Card size="small" title={t("ExpiryPolicy")}>
          <div style={{ color: C.muted, marginBottom: 12 }}>{t("ExpiryPolicyHint")}</div>
          <Radio.Group
            value={expiry}
            onChange={(e) => setExpiry(e.target.value)}
            disabled={!can("mealPlans.manage")}
          >
            <Space orientation="vertical">
              {EXPIRY_MODES.map((m) => (
                <Radio key={m} value={m}>
                  <b>{t(`Expiry_${m}`)}</b>
                  <div style={{ color: C.muted, fontSize: 12 }}>{t(`Expiry_${m}_hint`)}</div>
                </Radio>
              ))}
            </Space>
          </Radio.Group>
          {expiry === "grace" && (
            <div style={{ marginTop: 12 }}>
              <Space.Compact>
                <Button disabled>{t("GraceDays")}</Button>
                <InputNumber min={1} max={365} precision={0} value={graceDays} onChange={(v) => setGraceDays(v || 1)} />
              </Space.Compact>
            </div>
          )}
          {can("mealPlans.manage") && (
            <div style={{ marginTop: 16 }}>
              <Button type="primary" icon={<SaveOutlined />} loading={busy} onClick={save}>
                {t("Save")}
              </Button>
            </div>
          )}
        </Card>
      </Col>
      <Col xs={24} lg={10}>
        <Card size="small" title={t("HowItWorks")}>
          <ul style={{ paddingInlineStart: 18, margin: 0, color: C.text2 }}>
            <li>{t("How1")}</li>
            <li>{t("How2")}</li>
            <li>{t("How3")}</li>
            <li>{t("How4")}</li>
            <li>{t("How5")}</li>
          </ul>
        </Card>
        {isOwner && (
          <Card size="small" title={t("DemoData")} style={{ marginTop: 16 }}>
            <div style={{ color: C.muted, marginBottom: 12 }}>{t("DemoDataHint")}</div>
            <Popconfirm title={t("DemoConfirm")} onConfirm={seed}>
              <Button icon={<ExperimentOutlined />} loading={seeding}>
                {t("AddDemoData")}
              </Button>
            </Popconfirm>
          </Card>
        )}
      </Col>
    </Row>
  );
}
