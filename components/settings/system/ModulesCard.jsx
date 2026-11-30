"use client";

import { useState } from "react";
import { Alert, Button, Card, Switch } from "antd";
import { AppstoreAddOutlined, SaveOutlined } from "@ant-design/icons";
import { useLocale, useTranslations } from "next-intl";
import { message } from "@/components/common/feedback";
import { showActionError } from "@/components/common/actionError";
import { saveEnabledModulesAction } from "@/actions/system-settings.actions";
import { MODULE_CATALOG } from "@/lib/module-catalog";

// ============================================================
// وحدات النشاط (وضع القاعدة الواحدة بس - من غير لوحة التحكم)
// فواتير التصدير، المطعم، المغسلة ... مفتاح لكل وحدة ← حفظ ← الصفحة بتتحدث
// fromEnv: الوحدات المتفعّلة من ERP_MODULES (مقفولة هنا، بتتشال من الملف بس)
// ============================================================
export default function ModulesCard({ enabled = [], fromEnv = [] }) {
  const t = useTranslations("SystemSettings");
  const tAlerts = useTranslations("Alerts");
  const locale = useLocale();
  const [on, setOn] = useState(() => new Set(enabled));
  const [saving, setSaving] = useState(false);
  const envSet = new Set(fromEnv);

  const toggle = (key, v) =>
    setOn((prev) => {
      const next = new Set(prev);
      if (v) next.add(key);
      else next.delete(key);
      return next;
    });

  const save = async () => {
    setSaving(true);
    const res = await saveEnabledModulesAction([...on]);
    setSaving(false);
    if (!res.success) return showActionError(res, tAlerts, locale);
    message.success(t("ModulesSaved"));
    // صلاحيات الوحدات بتتحسب مع كل طلب ← تحديث كامل عشان القوايم تظهر / تختفي
    window.location.reload();
  };

  return (
    <Card
      size="small"
      className="mb-4"
      title={
        <span>
          <AppstoreAddOutlined /> {t("Modules")}
        </span>
      }
      extra={
        <Button size="small" type="primary" icon={<SaveOutlined />} loading={saving} onClick={save}>
          {t("SaveModules")}
        </Button>
      }
    >
      <Alert type="info" showIcon className="mb-3" title={t("ModulesHint")} />
      <div className="settings-modules">
        {MODULE_CATALOG.map((m) => (
          <label key={m.key} className="flex items-center gap-2 mb-2">
            <Switch
              size="small"
              disabled={envSet.has(m.key)}
              checked={envSet.has(m.key) || on.has(m.key)}
              onChange={(v) => toggle(m.key, v)}
            />
            <span>{locale === "ar" ? m.ar : m.en}</span>
          </label>
        ))}
      </div>
    </Card>
  );
}
