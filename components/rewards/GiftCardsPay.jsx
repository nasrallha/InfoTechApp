"use client";

import { useState } from "react";
import { Button, Flex, Input, Space } from "antd";
import { DeleteOutlined, GiftOutlined } from "@ant-design/icons";
import { useLocale, useTranslations } from "next-intl";
import { message } from "@/components/common/feedback";
import { showActionError } from "@/components/common/actionError";
import { useCurrency } from "@/components/common/CurrencyProvider";
import { giftCardLookupAction } from "@/actions/rewards.actions";
import { round } from "@/lib/invoice-calc";
import { C } from "@/lib/theme";
import useScanDetect from "@/components/common/useScanDetect";

// ============================================================
// الدفع بكروت الهدايا في الفاتورة (وحدة giftCards)
// value: [{ code, amount, remaining }] | due: المطلوب لسه (بعد الكروت)
// الكرت بيغطي اللي فاضل أو رصيده (الأقل)، والباقي بطرق الدفع العادية
// ============================================================
export default function GiftCardsPay({ value, onChange, due }) {
  const t = useTranslations("Rewards");
  const tAlerts = useTranslations("Alerts");
  const locale = useLocale();
  const { amount: money, decimals } = useCurrency();
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  // القارئ من غير Enter
  const scan = useScanDetect(() => add());

  const add = async () => {
    const c = code.trim();
    if (!c) return;
    if (value.some((g) => g.code === c)) return message.warning(t("GiftCardAdded"));
    if (!(due > 0)) return message.warning(t("NothingDue"));
    setBusy(true);
    const res = await giftCardLookupAction(c);
    setBusy(false);
    if (!res.success) return showActionError(res, tAlerts, locale);
    const amount = round(Math.min(res.data.remaining, due), decimals);
    onChange([...value, { code: res.data.code, amount, remaining: res.data.remaining }]);
    setCode("");
  };

  return (
    <div className="mt-2">
      {value.map((g) => (
        <Flex key={g.code} justify="space-between" align="center" className="mb-1">
          <span>
            <GiftOutlined style={{ color: C.magenta }} /> {t("GiftCard")} <bdi>{g.code}</bdi>
            {g.remaining != null && (
              <span style={{ color: C.muted, fontSize: 12 }}>
                {" "}
                ({t("Balance")}: <bdi>{money(g.remaining)}</bdi>)
              </span>
            )}
          </span>
          <Space>
            <b>
              <bdi>{money(g.amount)}</bdi>
            </b>
            <Button
              danger
              size="small"
              icon={<DeleteOutlined />}
              onClick={() => onChange(value.filter((x) => x.code !== g.code))}
            />
          </Space>
        </Flex>
      ))}
      <Space.Compact block>
        <Input
          autoComplete="off"
          prefix={<GiftOutlined />}
          placeholder={t("GiftCardCode")}
          value={code}
          onChange={(e) => {
            setCode(e.target.value);
            scan.track(e.target.value);
          }}
          onPressEnter={() => {
            scan.cancel();
            add();
          }}
        />
        <Button loading={busy} onClick={add}>
          {t("PayByGiftCard")}
        </Button>
      </Space.Compact>
    </div>
  );
}
