"use client";

import { useState } from "react";
import { Button, Card, Switch, Tooltip } from "antd";
import { QuestionCircleOutlined, SaveOutlined } from "@ant-design/icons";
import { useLocale, useTranslations } from "next-intl";
import { message } from "@/components/common/feedback";
import { showActionError } from "@/components/common/actionError";
import { savePosSettingsAction } from "@/actions/pos-settings.actions";

// ============================================================
// إعدادات شاشة الكاشير - بتتحفظ لوحدها (مش جوه فورم الإعدادات)
// - عرض الأصناف بالأقسام والصور / وضع الباركود (السلة بالعرض كله)
// (الأصناف السريعة بتتعدّل من الكاشير نفسه بس)
// ============================================================
export default function PosSettingsCard({ initial, title, canEdit }) {
  const t = useTranslations("SystemSettings");
  const tAlerts = useTranslations("Alerts");
  const tButtons = useTranslations("Buttons");
  const locale = useLocale();
  const [showCatalog, setShowCatalog] = useState(initial.showCatalog);
  const [saving, setSaving] = useState(false);

  const save = async () => {
    setSaving(true);
    const res = await savePosSettingsAction({ showCatalog });
    setSaving(false);
    if (!res.success) return showActionError(res, tAlerts, locale);
    setShowCatalog(res.data.showCatalog);
    message.success(t("PosSettingsSaved"));
  };

  return (
    <Card
      size="small"
      title={title}
      className="mb-4"
      extra={
        canEdit && (
          <Button
            type="primary"
            size="small"
            icon={<SaveOutlined />}
            loading={saving}
            onClick={save}
          >
            {tButtons("Save")}
          </Button>
        )
      }
    >
      <div className="flex items-center justify-between gap-2">
        <span>
          {t("PosShowCatalog")}{" "}
          <Tooltip title={t("PosShowCatalogHint")}>
            <QuestionCircleOutlined />
          </Tooltip>
        </span>
        <Switch
          checked={showCatalog}
          disabled={!canEdit}
          onChange={setShowCatalog}
        />
      </div>
    </Card>
  );
}
