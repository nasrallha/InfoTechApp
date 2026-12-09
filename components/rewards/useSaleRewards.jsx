"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Alert, Button, Divider, Input, InputNumber, Modal, Space, Tag } from "antd";
import { CloseOutlined, GiftOutlined, TagsOutlined, WalletOutlined } from "@ant-design/icons";
import { useLocale, useTranslations } from "next-intl";
import { useModule, useModuleSettings } from "@/components/auth/AuthProvider";
import { useCurrency } from "@/components/common/CurrencyProvider";
import { showActionError } from "@/components/common/actionError";
import { cashbackBalanceAction, checkCouponAction } from "@/actions/rewards.actions";
import { formatDay } from "@/lib/dates";
import { round } from "@/lib/invoice-calc";
import { C } from "@/lib/theme";
import "./rewards.css";
import useScanDetect from "@/components/common/useScanDetect";

// ============================================================
// الكوبون والكاش باك في الكاشير / الفاتورة (وحدات coupons / cashback)
// - الكوبون بيتفحص من السيرفر ويتحفظ هنا (نفس حساب السيرفر في lib/invoice-calc)
// - الكاش باك: رصيد العميل بيتجاب لما العميل يتغير، والمصروف بحد أقصى (cashbackMax)
// - الحساب: calcArgs(base) ← { coupon, cashback, cashbackMaxPercent }
//   (الكوبون اللي الفاتورة أقل من حده الأدنى مابيتحسبش، والشاشة بتنبّه)
// ============================================================
// initial (تعديل فاتورة): { customerId, coupon, cashbackUse } - المصروف فيها بيرجع للرصيد المتاح
export function useSaleRewards(customerId, initial = null) {
  const couponsOn = useModule("coupons");
  const cashbackOn = useModule("cashback");
  const giftOn = useModule("giftCards");
  const settings = useModuleSettings();
  const maxPercent = settings.cashback?.maxUsePercent ?? 100;
  const [coupon, setCoupon] = useState(initial?.coupon ?? null);
  const [cashbackUse, setCashbackUse] = useState(initial?.cashbackUse ?? 0);
  const [balance, setBalance] = useState(null);
  const [open, setOpen] = useState(false);
  const lastCustomer = useRef(customerId);

  // رصيد العميل (والمصروف بيتصفّر لما العميل يتغير)
  useEffect(() => {
    let alive = true;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setBalance(null);
    if (lastCustomer.current !== customerId) {
      lastCustomer.current = customerId;
      setCashbackUse(0);
    }
    if (!cashbackOn || !customerId) return;
    cashbackBalanceAction(customerId).then((res) => {
      if (alive && res.success) setBalance(res.data);
    });
    return () => {
      alive = false;
    };
  }, [customerId, cashbackOn]);

  // base = الفاتورة قبل خصمها (الإجمالي - خصم الأصناف) لفحص أقل فاتورة للكوبون
  const couponApplies = useCallback(
    (base) =>
      Boolean(coupon) && !(coupon.minInvoice > 0 && base + 1e-9 < coupon.minInvoice),
    [coupon],
  );

  const calcArgs = useCallback(
    (base, cashback = cashbackUse) => ({
      coupon: couponApplies(base) ? coupon : null,
      cashback,
      cashbackMaxPercent: maxPercent,
      // أصناف الباقات: مالهاش نصيب في الكاش باك
      noCashbackIds: balance?.noCashbackIds ?? [],
    }),
    [coupon, cashbackUse, maxPercent, couponApplies, balance],
  );

  // اللي بيتبعت للسيرفر (المصروف الفعلي من الحساب: totals.cashbackDiscount)
  const payload = useCallback(
    (totals, base) => ({
      couponCode: couponApplies(base) ? coupon.code : null,
      cashbackUse: totals.cashbackDiscount ?? 0,
    }),
    [coupon, couponApplies],
  );

  const reset = () => {
    setCoupon(null);
    setCashbackUse(0);
  };

  return {
    on: couponsOn || cashbackOn,
    couponsOn,
    cashbackOn,
    giftOn,
    coupon,
    setCoupon,
    cashbackUse,
    setCashbackUse,
    balance,
    // الرصيد المتاح للصرف (التعديل: المصروف في الفاتورة دي بيرجع له)
    available: round(
      (balance?.available ?? 0) +
        (initial && customerId === initial.customerId ? initial.cashbackUse ?? 0 : 0),
      2,
    ),
    couponApplies,
    calcArgs,
    payload,
    reset,
    open,
    setOpen,
    active: Boolean(coupon) || cashbackUse > 0,
  };
}

// سطور الملخص: الكوبون والكاش باك (جزء من الخصم)
export function RewardsSummary({ rewards, totals, base }) {
  const t = useTranslations("Rewards");
  const { amount: money } = useCurrency();
  if (!rewards.coupon && !(totals.cashbackDiscount > 0)) return null;
  return (
    <>
      {rewards.coupon && (
        <div style={{ color: C.magenta }}>
          <span>
            <TagsOutlined /> {t("Coupon")} <bdi>{rewards.coupon.code}</bdi>
            {!rewards.couponApplies(base) && (
              <span style={{ color: C.dangerText, fontSize: 12 }}>
                {" "}
                ({t("CouponBelowMin", { min: money(rewards.coupon.minInvoice) })})
              </span>
            )}
          </span>
          <bdi>-{money(totals.couponDiscount ?? 0)}</bdi>
        </div>
      )}
      {totals.cashbackDiscount > 0 && (
        <div style={{ color: C.magenta }}>
          <span>
            <WalletOutlined /> {t("CashbackUsed")}
          </span>
          <bdi>-{money(totals.cashbackDiscount)}</bdi>
        </div>
      )}
    </>
  );
}

// زرار «كوبون / كاش باك»
export function RewardsButton({ rewards, disabled }) {
  const t = useTranslations("Rewards");
  if (!rewards.on) return null;
  return (
    <Button
      icon={<GiftOutlined />}
      disabled={disabled}
      type={rewards.active ? "primary" : "default"}
      ghost={rewards.active}
      onClick={() => rewards.setOpen(true)}
    >
      {rewards.couponsOn && rewards.cashbackOn
        ? t("CouponCashback")
        : rewards.couponsOn
          ? t("Coupon")
          : t("Cashback")}
    </Button>
  );
}

// نافذة الكوبون والكاش باك
// cashbackMax: أقصى مبلغ ينفع يتصرف في الفاتورة دي (حد الرصيد والنسبة)
export function RewardsModal({ rewards, customerId, cashbackMax }) {
  const t = useTranslations("Rewards");
  const tAlerts = useTranslations("Alerts");
  const locale = useLocale();
  const { amount: money, decimals, symbol } = useCurrency();
  const [code, setCode] = useState("");
  // القارئ من غير Enter
  const scan = useScanDetect(() => apply());
  const [checking, setChecking] = useState(false);
  const nm = (x) => (locale === "ar" ? x.arName : x.enName);

  const apply = async () => {
    const value = code.trim().toUpperCase();
    if (!value) return;
    setChecking(true);
    const res = await checkCouponAction({ code: value, customerId: customerId ?? null });
    setChecking(false);
    if (!res.success) return showActionError(res, tAlerts, locale);
    rewards.setCoupon(res.data);
    setCode("");
  };

  const b = rewards.balance;
  return (
    <Modal
      open={rewards.open}
      onCancel={() => rewards.setOpen(false)}
      onOk={() => rewards.setOpen(false)}
      okText={t("Done")}
      cancelButtonProps={{ style: { display: "none" } }}
      title={
        <span>
          <GiftOutlined style={{ marginInlineEnd: 8 }} />
          {t("CouponCashback")}
        </span>
      }
      centered
      destroyOnHidden
      width={480}
    >
      {rewards.couponsOn && (
        <>
          <div className="mb-1" style={{ fontWeight: 600 }}>
            <TagsOutlined /> {t("Coupon")}
          </div>
          {rewards.coupon ? (
            <Space wrap>
              <Tag color="magenta" style={{ fontSize: 14, padding: "4px 10px" }}>
                <bdi>{rewards.coupon.code}</bdi> — {nm(rewards.coupon)} (
                {rewards.coupon.discountType === "percent"
                  ? `${rewards.coupon.value}%`
                  : money(rewards.coupon.value)}
                )
              </Tag>
              <Button
                danger
                size="small"
                icon={<CloseOutlined />}
                onClick={() => rewards.setCoupon(null)}
              >
                {t("Remove")}
              </Button>
            </Space>
          ) : (
            <Space.Compact block>
              <Input
                autoFocus
                autoComplete="off"
                placeholder={t("CouponCode")}
                value={code}
                onChange={(e) => {
                  setCode(e.target.value);
                  scan.track(e.target.value);
                }}
                onPressEnter={() => {
                  scan.cancel();
                  apply();
                }}
                style={{ textTransform: "uppercase" }}
              />
              <Button type="primary" loading={checking} onClick={apply}>
                {t("Apply")}
              </Button>
            </Space.Compact>
          )}
        </>
      )}
      {rewards.couponsOn && rewards.cashbackOn && <Divider style={{ margin: "14px 0" }} />}
      {rewards.cashbackOn && (
        <>
          <div className="mb-1" style={{ fontWeight: 600 }}>
            <WalletOutlined /> {t("Cashback")}
          </div>
          {!customerId ? (
            <Alert type="info" showIcon title={t("PickCustomerForCashback")} />
          ) : !b ? null : (
            <>
              <div className="mb-2" style={{ color: C.muted }}>
                {t("Available")}: <b style={{ color: C.primary }}>{money(b.available)}</b>
                {b.pending > 0 && (
                  <>
                    {" · "}
                    {t("Pending")}: <bdi>{money(b.pending)}</bdi>
                  </>
                )}
                {b.nextExpiry && (
                  <div style={{ fontSize: 12 }}>
                    {t("NextExpiry", {
                      amount: money(b.nextExpiry.amount),
                      day: formatDay(b.nextExpiry.day),
                    })}
                  </div>
                )}
              </div>
              {b.available > 0 && (
                <Space.Compact block>
                  <InputNumber
                    style={{ width: "100%" }}
                    min={0}
                    max={cashbackMax}
                    precision={decimals}
                    suffix={symbol}
                    value={rewards.cashbackUse || null}
                    placeholder="0"
                    onChange={(v) => rewards.setCashbackUse(Math.min(Number(v) || 0, cashbackMax))}
                  />
                  <Button onClick={() => rewards.setCashbackUse(cashbackMax)}>
                    {t("UseMax", { amount: money(cashbackMax) })}
                  </Button>
                </Space.Compact>
              )}
            </>
          )}
        </>
      )}
    </Modal>
  );
}
