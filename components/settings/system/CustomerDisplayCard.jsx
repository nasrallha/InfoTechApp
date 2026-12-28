"use client";

import { useEffect, useState } from "react";
import { Alert, Button, Card, Select, Space, Switch, Tooltip } from "antd";
import { QuestionCircleOutlined, SaveOutlined } from "@ant-design/icons";
import { useLocale, useTranslations } from "next-intl";
import { message } from "@/components/common/feedback";
import { showActionError } from "@/components/common/actionError";
import { saveCustomerDisplayAction } from "@/actions/pos-settings.actions";
import {
  CUSTOMER_DISPLAY_BAUDS,
  CUSTOMER_DISPLAY_PROTOCOLS,
  normalizeCustomerDisplay,
} from "@/lib/customer-display";
import {
  customerDisplayManager,
  readDeviceCustomerDisplay,
  saveDeviceCustomerDisplay,
  serialSupported,
} from "@/components/pos/useCustomerDisplay";

// شاشة العميل الخلفية الصغيرة: الإجمالي فقط
// LED8 أرقام أو VFD/LCD سطرين × 20 على منفذ Serial/USB-COM
// إعداد الشركة هنا هو الافتراضي، والاتصال/الاختبار بيحفظ اختيار الجهاز ده
export default function CustomerDisplayCard({ initial, title, canEdit }) {
  const t = useTranslations("SystemSettings");
  const tAlerts = useTranslations("Alerts");
  const tButtons = useTranslations("Buttons");
  const locale = useLocale();
  const [settings, setSettings] = useState(() =>
    normalizeCustomerDisplay(initial),
  );
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState("disconnected");
  const [error, setError] = useState("");
  const [supported, setSupported] = useState(true);

  useEffect(() => {
    setSupported(serialSupported());
    const device = readDeviceCustomerDisplay();
    if (device) setSettings(device);
    return customerDisplayManager.onStatus((s, e) => {
      setStatus(s);
      setError(e);
    });
  }, []);

  const patch = (p) =>
    setSettings((prev) => normalizeCustomerDisplay({ ...prev, ...p }));

  const save = async () => {
    setSaving(true);
    const res = await saveCustomerDisplayAction(settings);
    setSaving(false);
    if (!res.success) return showActionError(res, tAlerts, locale);
    setSettings(normalizeCustomerDisplay(res.data));
    saveDeviceCustomerDisplay(res.data);
    message.success(t("CustomerDisplaySaved"));
  };

  // الاتصال والاختبار بيستخدموا الاختيار الحالي في الشاشة على طول
  // (مش المحفوظ): تغيير البروتوكول بيطبق فورًا، وتغيير السرعة وانت
  // متصل بيعيد فتح نفس المنفذ بالسرعة الجديدة
  // زرار الاتصال بيفتح نافذة اختيار المنفذ في كل ضغطة (حتى لو متصل)
  // عشان تجربة منفذ تاني من COM1..COM6؛ الاختبار/التصفير بيستخدموا
  // المنفذ الحالي من غير نافذة
  const connect = async () => {
    saveDeviceCustomerDisplay({ ...settings, enabled: true });
    const ok = await customerDisplayManager.connect(settings.baud, {
      picker: true,
    });
    if (ok) await customerDisplayManager.send(settings, 0);
  };
  const test = async (amount) => {
    saveDeviceCustomerDisplay({ ...settings, enabled: true });
    if (await customerDisplayManager.connect(settings.baud, { request: true }))
      await customerDisplayManager.send(settings, amount);
  };

  const errorText = /no port selected/i.test(error)
    ? t("CustomerDisplayErrorNoPort")
    : /already open|in use|failed to open|access denied|busy/i.test(error)
      ? t("CustomerDisplayErrorBusy")
      : t("CustomerDisplayError");
  const statusText =
    status === "connected"
      ? t("CustomerDisplayConnected")
      : status === "unsupported"
        ? t("CustomerDisplayUnsupported")
        : status === "error"
          ? errorText
          : t("CustomerDisplayDisconnected");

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
      <div className="flex items-center justify-between gap-2 mb-3">
        <span>
          {t("CustomerDisplayEnabled")}{" "}
          <Tooltip title={t("CustomerDisplayHint")}>
            <QuestionCircleOutlined />
          </Tooltip>
        </span>
        <Switch
          checked={settings.enabled}
          disabled={!canEdit}
          onChange={(enabled) => patch({ enabled })}
        />
      </div>
      <Space wrap>
        <Select
          value={settings.type}
          disabled={!canEdit}
          style={{ width: 190 }}
          onChange={(type) =>
            patch({
              type,
              protocol: CUSTOMER_DISPLAY_PROTOCOLS[type][0],
              baud: type === "vfd" ? 9600 : 2400,
            })
          }
          options={[
            { value: "led8", label: t("CustomerDisplayLed8") },
            { value: "vfd", label: t("CustomerDisplayVfd") },
          ]}
        />
        <Select
          value={settings.protocol}
          disabled={!canEdit}
          style={{ width: 190 }}
          onChange={(protocol) => patch({ protocol })}
          options={CUSTOMER_DISPLAY_PROTOCOLS[settings.type].map((p) => ({
            value: p,
            label: t(`CustomerDisplayProtocol.${p}`),
          }))}
        />
        <Select
          value={settings.baud}
          disabled={!canEdit}
          style={{ width: 130 }}
          onChange={(baud) => patch({ baud })}
          options={CUSTOMER_DISPLAY_BAUDS.map((b) => ({
            value: b,
            label: `${b}`,
          }))}
        />
      </Space>
      <div className="mt-3">
        <Space wrap>
          <Button size="small" onClick={connect}>
            {t("CustomerDisplayConnect")}
          </Button>
          <Button size="small" onClick={() => test(123.45)}>
            {t("CustomerDisplayTest")}
          </Button>
          <Button size="small" onClick={() => test(0)}>
            {t("CustomerDisplayClear")}
          </Button>
          <Button
            size="small"
            onClick={() => customerDisplayManager.close()}
          >
            {t("CustomerDisplayDisconnect")}
          </Button>
        </Space>
      </div>
      <Alert
        className="mt-3"
        type={status === "connected" ? "success" : status === "error" ? "error" : "info"}
        showIcon
        title={supported ? statusText : t("CustomerDisplayUnsupported")}
      />
    </Card>
  );
}
