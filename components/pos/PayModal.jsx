"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Alert, Button, Flex, Input, InputNumber, Modal, Segmented, Select, Space } from "antd";
import {
  BankOutlined,
  CheckOutlined,
  ClockCircleOutlined,
  CreditCardOutlined,
  DeleteOutlined,
  DollarOutlined,
  GiftOutlined,
  MobileOutlined,
  PlusOutlined,
} from "@ant-design/icons";
import { useLocale, useTranslations } from "next-intl";
import { round } from "@/lib/invoice-calc";
import { message } from "@/components/common/feedback";
import { useCurrency } from "@/components/common/CurrencyProvider";
import { C } from "@/lib/theme";
import { showActionError } from "@/components/common/actionError";
import { giftCardLookupAction } from "@/actions/rewards.actions";
import useScanDetect from "@/components/common/useScanDetect";
import { cashierMethods, splitRows } from "@/lib/pos-payments";

const ICON = {
  cash: <DollarOutlined />,
  card: <CreditCardOutlined />,
  wallet: <MobileOutlined />,
  transfer: <BankOutlined />,
};
const COLOR = {
  cash: C.success,
  card: C.info,
  wallet: C.purple,
  transfer: C.accent,
};

let seq = 0;
const row = (methodId, amount) => ({
  key: ++seq,
  methodId,
  amount,
  reference: "",
});

// ============================================================
// الدفع في الكاشير
// - زر لكل طريقة دفع (نقدي، شبكة ...) ← الإجمالي كله بالطريقة دي
// - النقدي: "المستلم من العميل" بأزرار فئات سريعة ← الباقي للعميل
// - "تقسيم" ← أكثر من طريقة (نقدي + شبكة)
// - "آجل" (بصلاحية ومع عميل) ← المتبقي على حساب العميل
// - "كرت هدية" (وحدة giftCards): كود الكرت ← رصيده بيتخصم من الإجمالي، والباقي بالطرق العادية
// onPay({ payments, tendered, giftCards })
// ============================================================
export default function PayModal({
  open,
  total: grandTotal,
  giftOn = false,
  methods: allMethods,
  creditMethod,
  hasCustomer,
  loading,
  onCancel,
  onPay,
  // مقاس طباعة الفاتورة دي: الكاشير (thermal = 80mm / 58mm) أو A4
  paper,
  thermal,
  onPaperChange,
}) {
  const locale = useLocale();
  const t = useTranslations("Pos");
  const tRw = useTranslations("Rewards");
  const tAlerts = useTranslations("Alerts");
  const { amount: money, decimals, symbol } = useCurrency();
  const methods = cashierMethods(allMethods);
  const nameOf = (m) => (locale === "ar" ? m.arName : m.enName);
  const byId = useMemo(() => new Map(methods.map((m) => [m.id, m])), [methods]);
  const cash = methods.find((m) => m.type === "cash") ?? methods[0];

  const [rows, setRows] = useState([]);
  const [tendered, setTendered] = useState(null);
  // كروت الهدايا: [{ code, amount, remaining }] - الباقي بعدها بالطرق العادية
  const [gifts, setGifts] = useState([]);
  const [giftCode, setGiftCode] = useState("");
  const [giftBusy, setGiftBusy] = useState(false);
  // خانة كود الكرت: زرار "كرت هدية" بيحط المؤشر فيها (للماسح)
  const giftRef = useRef(null);
  const giftSum = round(gifts.reduce((s, g) => s + g.amount, 0), decimals);
  const total = round(Math.max(0, grandTotal - giftSum), decimals);

  // كل فتح: دفعة واحدة نقدي بالإجمالي
  useEffect(() => {
    if (!open) return;
    setRows(cash ? [row(cash.id, grandTotal)] : []);
    setTendered(null);
    setGifts([]);
    setGiftCode("");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // كرت هدية: الرصيد بيغطي اللي فاضل (أو جزء منه) والباقي نقدي
  // codeArg: كود جاي من مكان تاني (اتمسح في خانة المستلم)
  const addGift = async (codeArg) => {
    const code = (codeArg ?? giftCode).trim();
    if (!code) return;
    if (gifts.some((g) => g.code === code)) return message.warning(tRw("GiftCardAdded"));
    if (!(total > 0)) return;
    setGiftBusy(true);
    const res = await giftCardLookupAction(code);
    setGiftBusy(false);
    if (!res.success) return showActionError(res, tAlerts, locale);
    const amount = round(Math.min(res.data.remaining, total), decimals);
    const next = [...gifts, { code: res.data.code, amount, remaining: res.data.remaining }];
    setGifts(next);
    setGiftCode("");
    const left = round(total - amount, decimals);
    setRows(left > 0 && cash ? [row(cash.id, left)] : []);
    setTendered(null);
    // كرت تاني لو الرصيد ماكفاش
    if (left > 0) setTimeout(() => giftRef.current?.focus(), 0);
  };
  // القارئ من غير Enter
  const giftScan = useScanDetect((c) => addGift(c));
  // Enter في "المستلم من العميل": لو اللي اتكتب كود كرت (12 رقم من الماسح) ← دفع بالكرت مش مبلغ
  const tenderedEnter = (e) => {
    const digits = String(e.target.value ?? "").split(".")[0].replace(/\D/g, "");
    if (giftOn && /^\d{12}$/.test(digits)) {
      e.preventDefault();
      setTendered(null);
      addGift(digits);
      return;
    }
    confirm();
  };
  const removeGift = (code) => {
    const g = gifts.find((x) => x.code === code);
    setGifts((prev) => prev.filter((x) => x.code !== code));
    const left = round(total + (g?.amount ?? 0), decimals);
    setRows(cash ? [row(cash.id, left)] : []);
    setTendered(null);
  };

  const paid = round(
    rows.reduce((s, r) => s + (Number(r.amount) || 0), 0),
    decimals,
  );
  const remaining = round(total - paid, decimals);
  const single = rows.length === 1 ? rows[0] : null;
  const singleCash = single && byId.get(single.methodId)?.type === "cash";
  const change =
    singleCash && tendered != null ? round(tendered - total, decimals) : 0;

  const choose = (m) => {
    setRows([row(m.id, total)]);
    setTendered(null);
  };
  const split = () => {
    const unused = methods.filter((m) => !rows.some((r) => r.methodId === m.id));
    const other =
      unused.find((m) => m.type === "card") ?? unused[0] ?? cash;
    setRows((prev) => [...prev, row(other.id, Math.max(0, remaining))]);
  };
  const credit = () => {
    setRows([]);
    setTendered(null);
  };
  const patch = (key, p) =>
    setRows((prev) => prev.map((r) => (r.key === key ? { ...r, ...p } : r)));
  // تقسيم على طريقتين: كتابة مبلغ في واحدة تملأ المتبقي في التانية (والعكس)
  const patchAmount = (key, amount) =>
    setRows((prev) => splitRows(total, prev, key, amount ?? 0, decimals));

  // فئات سريعة للمبلغ المستلم
  const bills = (() => {
    const list = [total];
    for (const step of [5, 10, 50, 100]) {
      const v = Math.ceil(total / step) * step;
      if (v > total && !list.includes(v)) list.push(v);
    }
    for (const v of [100, 200, 500])
      if (v > total && !list.includes(v)) list.push(v);
    return list.sort((a, b) => a - b).slice(0, 6);
  })();

  const confirm = () => {
    // سطر تقسيم بصفر (كتب الإجمالي كله في الطريقة التانية) بيتلغي مش بيوقف الدفع
    const activeRows = rows.filter((r) => Number(r.amount) > 0);
    if (rows.length && !activeRows.length)
      return message.warning(t("AmountRequired"));
    if (paid > total + 1e-9) return message.warning(t("PaidExceeds"));
    if (remaining > 0 && !creditMethod && !(gifts.length && total <= 0)) {
      return message.warning(
        hasCustomer ? t("CreditNotAllowed") : t("PayFullOrCustomer"),
      );
    }
    for (const r of activeRows) {
      if (byId.get(r.methodId)?.requiresReference && !r.reference?.trim()) {
        return message.warning(t("ReferenceRequired"));
      }
    }
    if (singleCash && tendered != null && tendered < total) {
      return message.warning(t("TenderedLess"));
    }
    onPay({
      payments: activeRows.map((r) => ({
        paymentMethodId: r.methodId,
        amount: Number(r.amount),
        reference: r.reference || undefined,
      })),
      tendered: singleCash && tendered ? Number(tendered) : undefined,
      giftCards: gifts.map((g) => ({ code: g.code, amount: g.amount })),
    });
  };

  return (
    <Modal
      open={open}
      onCancel={onCancel}
      width={640}
      centered
      destroyOnHidden
      title={t("Payment")}
      footer={
        <Flex justify="space-between" align="center" gap={8} wrap>
          {/* الفاتورة: كاشير أو A4 (للشركات) - بيرجع للافتراضي بعد كل فاتورة */}
          {onPaperChange ? (
            <Segmented
              size="large"
              value={paper}
              onChange={onPaperChange}
              options={[
                { value: thermal, label: t("PrintThermal", { size: thermal }) },
                { value: "A4", label: t("PrintA4") },
              ]}
            />
          ) : (
            <span />
          )}
          <Button
            type="primary"
            size="large"
            icon={<CheckOutlined />}
            loading={loading}
            onClick={confirm}
            style={{
              background: C.success,
              borderColor: C.success,
              minWidth: 200,
            }}
          >
            {t("ConfirmPay")}
          </Button>
        </Flex>
      }
    >
      <div className="pos-paid-total mb-3">
        {money(total)} <span style={{ fontSize: 20 }}>{symbol}</span>
      </div>

      {/* كروت الهدايا */}
      {giftOn && (
        <div className="mb-3">
          {gifts.map((g) => (
            <Flex key={g.code} justify="space-between" align="center" className="mb-1">
              <span>
                <GiftOutlined style={{ color: C.magenta }} /> {tRw("GiftCard")}{" "}
                <bdi>{g.code}</bdi>
                <span style={{ color: C.muted, fontSize: 12 }}>
                  {" "}
                  ({tRw("Balance")}: <bdi>{money(g.remaining)}</bdi>)
                </span>
              </span>
              <Space>
                <b>
                  <bdi>{money(g.amount)}</bdi>
                </b>
                <Button
                  danger
                  size="small"
                  icon={<DeleteOutlined />}
                  onClick={() => removeGift(g.code)}
                />
              </Space>
            </Flex>
          ))}
          {total > 0 && (
            <Space.Compact block>
              <Input
                ref={giftRef}
                autoComplete="off"
                prefix={<GiftOutlined />}
                placeholder={tRw("GiftCardCode")}
                value={giftCode}
                onChange={(e) => {
                  setGiftCode(e.target.value);
                  giftScan.track(e.target.value);
                }}
                onPressEnter={() => {
                  giftScan.cancel();
                  addGift();
                }}
              />
              <Button loading={giftBusy} onClick={() => addGift()}>
                {tRw("PayByGiftCard")}
              </Button>
            </Space.Compact>
          )}
        </div>
      )}

      {/* طرق الدفع */}
      <div className="pos-methods mb-3">
        {methods.map((m) => {
          const active = single?.methodId === m.id;
          return (
            <Button
              key={m.id}
              className="pos-method"
              icon={ICON[m.type]}
              type={active ? "primary" : "default"}
              style={
                active
                  ? { background: COLOR[m.type], borderColor: COLOR[m.type] }
                  : undefined
              }
              onClick={() => choose(m)}
            >
              {nameOf(m)}
            </Button>
          );
        })}
        {creditMethod && (
          <Button
            className="pos-method"
            icon={<ClockCircleOutlined />}
            type={rows.length === 0 ? "primary" : "default"}
            style={
              rows.length === 0
                ? { background: C.warning, borderColor: C.warning }
                : undefined
            }
            onClick={credit}
          >
            {nameOf(creditMethod)}
          </Button>
        )}
        {/* كرت هدية: المؤشر يروح لخانة الكود (امسح الكرت) */}
        {giftOn && total > 0 && (
          <Button
            className="pos-method"
            icon={<GiftOutlined />}
            style={{ color: C.magenta, borderColor: C.magenta }}
            onClick={() => giftRef.current?.focus()}
          >
            {tRw("GiftCard")}
          </Button>
        )}
      </div>

      {/* نقدي بدفعة واحدة: المستلم والباقي */}
      {singleCash && (
        <div className="mb-3">
          <div className="mb-1">{t("Tendered")}</div>
          <InputNumber
            autoFocus
            size="large"
            style={{ width: "100%" }}
            min={0}
            precision={decimals}
            suffix={symbol}
            value={tendered}
            placeholder={money(total)}
            onChange={setTendered}
            onPressEnter={tenderedEnter}
          />
          <div className="pos-bills mt-2">
            {bills.map((b) => (
              <Button key={b} onClick={() => setTendered(b)}>
                {money(b)}
              </Button>
            ))}
          </div>
          {tendered != null && (
            <div
              className="pos-change mt-3"
              style={{
                background: change >= 0 ? C.successSoft : C.dangerSoft,
                color: change >= 0 ? C.successText : C.dangerText,
              }}
            >
              {change >= 0 ? t("ChangeDue") : t("Missing")}:{" "}
              {money(Math.abs(change))} {symbol}
            </div>
          )}
        </div>
      )}

      {/* تقسيم على أكثر من طريقة / مبلغ جزئي */}
      {(!singleCash || rows.length > 1) && rows.length > 0 && (
        <div className="mb-2">
          {rows.map((r) => {
            const m = byId.get(r.methodId);
            return (
              <Space.Compact key={r.key} block className="mb-2">
                <Select
                  style={{ width: 170 }}
                  value={r.methodId}
                  onChange={(v) => patch(r.key, { methodId: v })}
                  options={methods.map((x) => ({
                    value: x.id,
                    label: nameOf(x),
                  }))}
                />
                <InputNumber
                  style={{ width: 160 }}
                  min={0}
                  precision={decimals}
                  value={r.amount}
                  onChange={(v) => patchAmount(r.key, v)}
                />
                {m?.requiresReference && (
                  <Input
                    style={{ width: 170 }}
                    placeholder={t("Reference")}
                    value={r.reference}
                    onChange={(e) =>
                      patch(r.key, { reference: e.target.value })
                    }
                  />
                )}
                {rows.length > 1 && (
                  <Button
                    danger
                    icon={<DeleteOutlined />}
                    onClick={() =>
                      setRows((prev) => prev.filter((x) => x.key !== r.key))
                    }
                  />
                )}
              </Space.Compact>
            );
          })}
        </div>
      )}

      <Space wrap>
        <Button
          icon={<PlusOutlined />}
          onClick={split}
          disabled={!methods.length}
        >
          {t("Split")}
        </Button>
      </Space>

      {remaining !== 0 && (
        <Alert
          className="mt-3"
          showIcon
          type={remaining > 0 ? (creditMethod ? "warning" : "error") : "error"}
          title={
            remaining > 0
              ? `${t("RemainingCredit")}: ${money(remaining)} ${symbol}`
              : t("PaidExceeds")
          }
        />
      )}
    </Modal>
  );
}
