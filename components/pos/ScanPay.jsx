"use client";

import { useRef, useState } from "react";
import { Button, Input, Modal } from "antd";
import {
  BankOutlined,
  CheckOutlined,
  CreditCardOutlined,
  DollarOutlined,
  MobileOutlined,
  SplitCellsOutlined,
} from "@ant-design/icons";
import { useLocale, useTranslations } from "next-intl";
import { message } from "@/components/common/feedback";
import { useCurrency } from "@/components/common/CurrencyProvider";
import { cashierMethods } from "@/lib/pos-payments";

const ICON = {
  cash: <DollarOutlined />,
  card: <CreditCardOutlined />,
  wallet: <MobileOutlined />,
  transfer: <BankOutlined />,
};

// ============================================================
// الدفع المباشر في وضع الباركود: زرار كبير لكل طريقة دفع
// - النقدي (أو F8): ضغطة = إتمام وطباعة على طول (المستلم والباقي من «دفع متعدد»)
// - باقي الطرق: ضغطة = الإجمالي كله بالطريقة دي ← إتمام وطباعة
// - «دفع متعدد»: نافذة الدفع (تقسيم / آجل)
// ready(): نفس فحوصات «دفع» (الوردية والكميات والأرقام التسلسلية)
// onPay({ payments, tendered }) | onMulti()
// ============================================================
export default function ScanPay({
  // compact: تحت السلة (وضع عرض الأصناف) - 3 في الصف وأقصر
  compact = false,
  methods: allMethods,
  total,
  disabled,
  loading,
  printLabel,
  ready,
  onPay,
  onMulti,
}) {
  const locale = useLocale();
  const t = useTranslations("Pos");
  const { amount: money, symbol } = useCurrency();
  const methods = cashierMethods(allMethods);
  const nameOf = (m) => (locale === "ar" ? m.arName : m.enName) || m.arName;
  const cashHotkeyId = methods.find((m) => m.type === "cash" && !m.requiresReference)?.id;
  // طريقة بتطلب رقم العملية (مدى، تحويل ...): نافذة صغيرة لرقم العملية
  const [refFor, setRefFor] = useState(null);
  const [reference, setReference] = useState("");
  const refInput = useRef(null);

  const payAll = (m, cash, ref) =>
    onPay({
      payments: [
        { paymentMethodId: m.id, amount: total, reference: ref || undefined },
      ],
      tendered: cash ?? undefined,
    });

  const choose = (m) => {
    if (!ready()) return;
    if (m.requiresReference) {
      setRefFor(m);
      setReference("");
      return;
    }
    // النقدي: إتمام وطباعة على طول (المستلم والباقي من نافذة الدفع المتعدد F9)
    payAll(m);
  };

  const confirmRef = () => {
    if (!reference.trim()) return message.warning(t("ReferenceRequired"));
    payAll(refFor, null, reference.trim());
    setRefFor(null);
  };

  return (
    <div className={`scan-pay${compact ? " scan-pay--compact" : ""}`}>
      {methods.map((m) => (
        <Button
          key={m.id}
          className={`scan-pay__btn scan-pay__btn--${m.type ?? "other"}`}
          icon={ICON[m.type] ?? <DollarOutlined />}
          disabled={disabled}
          loading={loading}
          onClick={() => choose(m)}
        >
          {nameOf(m)}
          {/* F8: نقدي وإتمام وطباعة على طول (أول طريقة نقدي) */}
          {m.id === cashHotkeyId && " (F8)"}
        </Button>
      ))}
      <Button
        className="scan-pay__btn scan-pay__btn--multi"
        icon={<SplitCellsOutlined />}
        disabled={disabled}
        onClick={onMulti}
      >
        {t("MultiPay")} (F9)
      </Button>
      {/* رقم العملية للطرق اللي بتطلبه */}
      <Modal
        open={Boolean(refFor)}
        centered
        width={400}
        footer={null}
        destroyOnHidden
        title={
          refFor && (
            <span>
              {ICON[refFor.type] ?? <DollarOutlined />} {nameOf(refFor)} — {money(total)}{" "}
              {symbol}
            </span>
          )
        }
        onCancel={() => setRefFor(null)}
        afterOpenChange={(o) => o && refInput.current?.focus()}
      >
        <div className="scan-cash scan-cash--modal">
          <div className="scan-cash__label">{t("Reference")}</div>
          <Input
            ref={refInput}
            size="large"
            dir="ltr"
            autoComplete="off"
            maxLength={100}
            value={reference}
            onChange={(e) => setReference(e.target.value)}
            onPressEnter={confirmRef}
          />
          <Button
            type="primary"
            block
            className="scan-pay__done"
            icon={<CheckOutlined />}
            loading={loading}
            onClick={confirmRef}
          >
            {printLabel} (Enter)
          </Button>
        </div>
      </Modal>
    </div>
  );
}
