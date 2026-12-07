"use client";

import { useEffect, useMemo, useState } from "react";
import { Button, Empty, Modal, Select, Space, Spin } from "antd";
import { GiftOutlined } from "@ant-design/icons";
import { useLocale, useTranslations } from "next-intl";
import { calcInvoice } from "@/lib/invoice-calc";
import { message } from "@/components/common/feedback";
import { showActionError } from "@/components/common/actionError";
import { useCurrency } from "@/components/common/CurrencyProvider";
import { useSaveKey } from "@/components/common/useSaveKey";
import { lineFromProduct } from "@/components/sales/SaleForm";
import QuickAddParty from "@/components/parties/QuickAddParty";
import { createSaleAction } from "@/actions/sale.actions";
import { plansForSaleAction } from "@/actions/meal-plan.actions";
import "./meal-plans.css";

// ============================================================
// بيع باقة من الكاشير (وحدة mealPlans): فاتورة بيع عادية بسطر الباقة
// - العميل إلزامي (الاشتراك باسمه) + الباقة + طريقة الدفع (الإجمالي كله)
// - الضريبة وقت البيع (من صنف الباقة)، والاشتراك بيبدأ من النهارده
// onSold(sale, customerId): الطباعة وتحديث رصيد العميل
// ============================================================
export default function SellPlanModal({ open, onClose, customers, customerId, methods, onCustomerCreated, onSold }) {
  const t = useTranslations("MealPlans");
  const tS = useTranslations("Sales");
  const tAlerts = useTranslations("Alerts");
  const locale = useLocale();
  const nm = (x) => (x ? (locale === "ar" ? x.arName : x.enName) : "");
  const { amount: money, decimals, symbol } = useCurrency();
  const saveKey = useSaveKey();
  const [plans, setPlans] = useState(null);
  const [planId, setPlanId] = useState(null);
  const [custId, setCustId] = useState(customerId ?? null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    plansForSaleAction().then((res) => {
      if (res.success) setPlans(res.data);
      else showActionError(res, tAlerts, locale);
    });
  }, [open, tAlerts, locale]);

  const plan = plans?.find((p) => p.id === planId) ?? null;
  // الإجمالي بالضريبة (نفس حساب الفاتورة)
  const totals = useMemo(() => {
    if (!plan) return null;
    const line = lineFromProduct(plan.product, plan.product.units[0].unit.id, 1);
    return calcInvoice({ items: [line], taxMode: "exclusive", decimals }).totals;
  }, [plan, decimals]);

  const sell = async (m) => {
    if (!custId) return message.warning(t("CustomerRequired"));
    if (!plan) return message.warning(t("ChoosePlan"));
    setSaving(true);
    const unit = plan.product.units[0];
    const res = await saveKey.send(createSaleAction, {
      source: "pos",
      customerId: custId,
      discountType: "amount",
      discountValue: 0,
      items: [
        {
          productId: plan.product.id,
          unitId: unit.unit.id,
          qty: 1,
          price: unit.price,
          discountType: "amount",
          discountValue: 0,
        },
      ],
      payments: totals.total > 0 ? [{ paymentMethodId: m.id, amount: totals.total }] : [],
    });
    setSaving(false);
    if (!res.success) return showActionError(res, tAlerts, locale);
    message.success(t("PlanSold"));
    setPlanId(null);
    onSold?.(res.data, custId);
  };

  return (
    <Modal
      open={open}
      onCancel={onClose}
      footer={null}
      width={720}
      title={
        <span>
          <GiftOutlined /> {t("SellPlan")}
        </span>
      }
      destroyOnHidden
    >
      <Space.Compact style={{ width: "100%", marginBottom: 12 }}>
        <Select
          showSearch
          allowClear
          optionFilterProp="label"
          placeholder={t("ChooseCustomer")}
          style={{ width: "100%" }}
          value={custId ?? undefined}
          onChange={(v) => setCustId(v ?? null)}
          options={customers.map((c) => ({
            value: c.id,
            label: `${c.code} - ${nm(c)}${c.phone ? ` (${c.phone})` : ""}`,
          }))}
        />
        <QuickAddParty
          kind="customers"
          onCreated={(c) => {
            onCustomerCreated?.(c);
            setCustId(c.id);
          }}
        />
      </Space.Compact>

      {!plans ? (
        <Spin />
      ) : !plans.length ? (
        <Empty description={t("NoPlans")} />
      ) : (
        <div className="mp-sell-plans">
          {plans.map((p) => (
            <button
              key={p.id}
              type="button"
              className={`mp-sell-plan${p.id === planId ? " is-on" : ""}`}
              onClick={() => setPlanId(p.id)}
            >
              <b>{nm(p)}</b>
              <span>
                <bdi>{money(p.product.units[0].price)}</bdi>{" "}
                {p.product.priceIncludesTax ? tS("InclTax") : ""}
              </span>
              <small>{t("ValidDaysN", { n: p.validDays })}</small>
              <small>{p.buckets.map((b) => `${nm(b)} ${b.qty}`).join(" · ")}</small>
            </button>
          ))}
        </div>
      )}

      {plan && totals && (
        <div style={{ marginTop: 16 }}>
          <div className="pos-sum__grand" style={{ display: "flex", justifyContent: "space-between", fontSize: 18 }}>
            <span>{tS("Total")}</span>
            <b>
              <bdi>
                {money(totals.total)} {symbol}
              </bdi>
            </b>
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 8 }}>
            {methods.map((m) => (
              <Button
                key={m.id}
                type="primary"
                size="large"
                loading={saving}
                onClick={() => sell(m)}
                style={{ flex: "1 1 160px", height: 52 }}
              >
                {nm(m)}
              </Button>
            ))}
          </div>
        </div>
      )}
    </Modal>
  );
}
