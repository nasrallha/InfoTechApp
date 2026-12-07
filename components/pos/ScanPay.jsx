"use client";

import { useMemo, useRef, useState } from "react";
import { Button, Input, InputNumber, Modal } from "antd";
import {
  BankOutlined,
  CheckOutlined,
  CloseOutlined,
  CreditCardOutlined,
  DollarOutlined,
  MobileOutlined,
  SplitCellsOutlined,
} from "@ant-design/icons";
import { useLocale, useTranslations } from "next-intl";
import { round } from "@/lib/invoice-calc";
import { message } from "@/components/common/feedback";
import { useCurrency } from "@/components/common/CurrencyProvider";

const ICON = {
  cash: <DollarOutlined />,
  card: <CreditCardOutlined />,
  wallet: <MobileOutlined />,
  transfer: <BankOutlined />,
};

// ============================================================
// الدفع المباشر في وضع الباركود: زرار كبير لكل طريقة دفع
// - النقدي: «المستلم من العميل» + فئات سريعة + الباقي ← إتمام وطباعة (Enter)
// - باقي الطرق: ضغطة = الإجمالي كله بالطريقة دي ← إتمام وطباعة
// - «دفع متعدد»: نافذة الدفع (تقسيم / آجل)
// - تحت السلة (compact): النقدي بيفتح في نافذة صغيرة في نص الشاشة (من غير سكرول في السلة)
// ready(): نفس فحوصات «دفع» (الوردية والكميات والأرقام التسلسلية)
// onPay({ payments, tendered }) | onMulti()
// ============================================================
export default function ScanPay({
  // compact: تحت السلة (وضع عرض الأصناف) - 3 في الصف وأقصر
  compact = false,
  methods,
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
  const { amount: money, decimals, symbol } = useCurrency();
  const nameOf = (m) => (locale === "ar" ? m.arName : m.enName) || m.arName;
  const [cashFor, setCashFor] = useState(null);
  const [tendered, setTendered] = useState(null);
  const cashInput = useRef(null);
  // طريقة بتطلب رقم العملية (مدى، تحويل ...): نافذة صغيرة لرقم العملية
  const [refFor, setRefFor] = useState(null);
  const [reference, setReference] = useState("");
  const refInput = useRef(null);

  // فئات سريعة للمبلغ المستلم
  const bills = useMemo(() => {
    const list = [total];
    for (const step of [5, 10, 50, 100]) {
      const v = Math.ceil(total / step) * step;
      if (v > total && !list.includes(v)) list.push(v);
    }
    for (const v of [100, 200, 500])
      if (v > total && !list.includes(v)) list.push(v);
    return list.sort((a, b) => a - b).slice(0, 4);
  }, [total]);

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
    if (m.type === "cash") {
      setCashFor(m);
      setTendered(null);
      return;
    }
    payAll(m);
  };

  const confirmRef = () => {
    if (!reference.trim()) return message.warning(t("ReferenceRequired"));
    payAll(refFor, null, reference.trim());
    setRefFor(null);
  };

  const confirmCash = () => {
    if (tendered != null && tendered < total)
      return message.warning(t("TenderedLess"));
    payAll(cashFor, tendered ? Number(tendered) : null);
    setCashFor(null);
  };

  // النقدي: المستلم والباقي
  const change =
    cashFor && tendered != null ? round(tendered - total, decimals) : 0;
  const cashBody = (inModal) => (
    <div className={`scan-cash${inModal ? " scan-cash--modal" : ""}`}>
      {!inModal && (
        <div className="scan-cash__head">
          <span>
            {ICON.cash} {nameOf(cashFor)}
          </span>
          <Button
            type="text"
            icon={<CloseOutlined />}
            aria-label={t("Back")}
            onClick={() => setCashFor(null)}
          />
        </div>
      )}
      <div className="scan-cash__label">{t("Tendered")}</div>
      <InputNumber
        ref={cashInput}
        autoFocus
        size="large"
        min={0}
        precision={decimals}
        suffix={symbol}
        placeholder={money(total)}
        value={tendered}
        onChange={setTendered}
        onPressEnter={confirmCash}
        style={{ width: "100%" }}
      />
      <div className="scan-cash__bills">
        {bills.map((b) => (
          <Button key={b} size="large" onClick={() => setTendered(b)}>
            {money(b)}
          </Button>
        ))}
      </div>
      {change > 0 && (
        <div className="scan-cash__change">
          <span>{t("Change")}</span>
          <b>
            {money(change)} {symbol}
          </b>
        </div>
      )}
      <Button
        type="primary"
        block
        className="scan-pay__done"
        icon={<CheckOutlined />}
        loading={loading}
        onClick={confirmCash}
      >
        {printLabel} (Enter)
      </Button>
    </div>
  );

  // العمود الجانبي (وضع الباركود): النقدي مكان الأزرار
  if (cashFor && !compact) return cashBody(false);

  return (
    <div className={`scan-pay${compact ? " scan-pay--compact" : ""}`}>
      {methods.map((m) => (
        <Button
          key={m.id}
          className={`scan-pay__btn scan-pay__btn--${m.type ?? "other"}`}
          icon={ICON[m.type] ?? <DollarOutlined />}
          disabled={disabled}
          loading={loading && m.type !== "cash"}
          onClick={() => choose(m)}
        >
          {nameOf(m)}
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
      {compact && (
        <Modal
          open={Boolean(cashFor)}
          centered
          width={420}
          footer={null}
          destroyOnHidden
          title={
            cashFor && (
              <span>
                {ICON.cash} {nameOf(cashFor)} — {money(total)} {symbol}
              </span>
            )
          }
          onCancel={() => setCashFor(null)}
          afterOpenChange={(o) => o && cashInput.current?.focus()}
        >
          {cashFor && cashBody(true)}
        </Modal>
      )}
    </div>
  );
}
