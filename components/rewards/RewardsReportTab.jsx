"use client";

import { useCallback, useEffect, useState } from "react";
import { Button, Card, Col, Row, Space, Statistic, Table } from "antd";
import { ReloadOutlined } from "@ant-design/icons";
import { useLocale, useTranslations } from "next-intl";
import DayPicker from "@/components/common/DayPicker";
import { showActionError } from "@/components/common/actionError";
import { useCurrency } from "@/components/common/CurrencyProvider";
import { today } from "@/lib/dates";
import { C } from "@/lib/theme";
import { rewardsReportAction } from "@/actions/rewards.actions";

// ============================================================
// تقرير الولاء في فترة (افتراضياً النهارده)
// - الكاش باك: المكتسب والمصروف واللي اتشال بالمرتجع والراجع والمنتهي + الالتزام القائم
// - الكوبونات: عدد الفواتير وإجمالي الخصم لكل كوبون
// - كروت الهدايا: المباع والمصروف والرصيد القائم والمنتهي من غير صرف
// ============================================================
export default function RewardsReportTab() {
  const t = useTranslations("Rewards");
  const tAlerts = useTranslations("Alerts");
  const locale = useLocale();
  const { amount: money } = useCurrency();
  const [from, setFrom] = useState(() => today());
  const [to, setTo] = useState(() => today());
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const nm = (c) => (c ? (locale === "ar" ? c.arName : c.enName) : "-");

  const load = useCallback(async () => {
    setLoading(true);
    const res = await rewardsReportAction({ from, to });
    setLoading(false);
    if (!res.success) return showActionError(res, tAlerts, locale);
    setData(res.data);
  }, [from, to, tAlerts, locale]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
  }, [load]);

  const stat = (title, value, color) => (
    <Col xs={12} md={8} lg={6}>
      <Statistic
        title={title}
        value={value}
        styles={color ? { content: { color } } : undefined}
      />
    </Col>
  );

  return (
    <>
      <div className="cp-filters" style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: 12 }}>
        <Space.Compact>
          <Button disabled>{t("From")}</Button>
          <DayPicker value={from} max={today()} onChange={(v) => v && setFrom(v)} style={{ width: 150 }} />
        </Space.Compact>
        <Space.Compact>
          <Button disabled>{t("To")}</Button>
          <DayPicker value={to} min={from} max={today()} onChange={(v) => v && setTo(v)} style={{ width: 150 }} />
        </Space.Compact>
        <Button icon={<ReloadOutlined />} onClick={load} loading={loading} />
      </div>
      <Row gutter={[16, 16]}>
        {data?.cashback && (
          <Col xs={24}>
            <Card size="small" title={t("Cashback")}>
              <Row gutter={[12, 12]}>
                {stat(t("RepEarned", { n: data.cashback.earnedCount }), money(data.cashback.earned))}
                {stat(t("RepManual"), money(data.cashback.manual))}
                {stat(t("RepUsed"), money(data.cashback.used), C.dangerText)}
                {stat(t("RepReversed"), money(data.cashback.reversed))}
                {stat(t("RepRefunded"), money(data.cashback.refunded))}
                {stat(t("RepExpired"), money(data.cashback.expired))}
                {stat(
                  t("RepOutstanding", { n: data.cashback.customers }),
                  money(data.cashback.outstanding),
                  C.primary,
                )}
              </Row>
              <div style={{ color: C.muted, fontSize: 12, marginTop: 8 }}>{t("RepCashbackHint")}</div>
            </Card>
          </Col>
        )}
        {data?.giftCards && (
          <Col xs={24}>
            <Card size="small" title={t("GiftCards")}>
              <Row gutter={[12, 12]}>
                {stat(t("RepSold", { n: data.giftCards.soldCount }), money(data.giftCards.sold))}
                {stat(t("RepRedeemed"), money(data.giftCards.redeemed), C.dangerText)}
                {stat(
                  t("RepGiftOutstanding", { n: data.giftCards.outstandingCount }),
                  money(data.giftCards.outstanding),
                  C.primary,
                )}
                {stat(t("RepGiftExpired"), money(data.giftCards.expired))}
              </Row>
              <div style={{ color: C.muted, fontSize: 12, marginTop: 8 }}>{t("RepGiftHint")}</div>
            </Card>
          </Col>
        )}
        {data?.coupons && (
          <Col xs={24}>
            <Card size="small" title={t("Coupons")}>
              <Table
                rowKey={(r) => r.coupon?.id ?? "x"}
                size="small"
                dataSource={data.coupons}
                pagination={false}
                scroll={{ x: 560 }}
                locale={{ emptyText: t("NoCouponUses") }}
                columns={[
                  {
                    title: t("CouponCode"),
                    width: 140,
                    render: (_, r) => <bdi>{r.coupon?.code ?? "-"}</bdi>,
                  },
                  { title: t("Name"), className: "cell-start", render: (_, r) => nm(r.coupon) },
                  { title: t("InvoicesCount"), width: 120, dataIndex: "count" },
                  {
                    title: t("TotalDiscount"),
                    width: 140,
                    render: (_, r) => <bdi>{money(r.discount)}</bdi>,
                  },
                ]}
              />
            </Card>
          </Col>
        )}
      </Row>
    </>
  );
}
