"use client";

import { useCallback, useEffect, useState } from "react";
import { Button, Card, Col, Row, Segmented, Select, Space, Statistic, Table, Tag } from "antd";
import { ReloadOutlined } from "@ant-design/icons";
import { useLocale, useTranslations } from "next-intl";
import DayPicker from "@/components/common/DayPicker";
import { showActionError } from "@/components/common/actionError";
import { useCurrency } from "@/components/common/CurrencyProvider";
import { Link } from "@/i18n/routing";
import { formatDay, today } from "@/lib/dates";
import { saleDocNo } from "@/lib/doc-number";
import { C } from "@/lib/theme";
import {
  deferredRevenueAction,
  packagesReportAction,
} from "@/actions/meal-plan.actions";

// ============================================================
// تقارير الباقات (وحدة mealPlans)
// - تقرير الباقات: المباع وقيمته والمصروف منها في الفترة والمشتركين الشغالين
// - الإيراد المؤجل في يوم: المدفوع اللي لسه ماتصرفش (والمنتهي برصيده = إيراد محقق)
// ============================================================
export default function PlanReportsTab({ plans, onProfile }) {
  const t = useTranslations("MealPlans");
  return (
    <Row gutter={[16, 16]}>
      <Col xs={24}>
        <Card size="small" title={t("PackagesReport")}>
          <PackagesReport />
        </Card>
      </Col>
      <Col xs={24}>
        <Card size="small" title={t("DeferredRevenue")}>
          <DeferredReport plans={plans} onProfile={onProfile} />
        </Card>
      </Col>
    </Row>
  );
}

function PackagesReport() {
  const t = useTranslations("MealPlans");
  const tAlerts = useTranslations("Alerts");
  const locale = useLocale();
  const nm = (x) => (x ? (locale === "ar" ? x.arName : x.enName) : "");
  const { format } = useCurrency();
  const [from, setFrom] = useState(() => today());
  const [to, setTo] = useState(() => today());
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    const res = await packagesReportAction({ from, to });
    setLoading(false);
    if (!res.success) return showActionError(res, tAlerts, locale);
    setData(res.data);
  }, [from, to, tAlerts, locale]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
  }, [load]);

  const tot = data?.totals;
  return (
    <>
      <div className="cp-filters" style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: 12 }}>
        <Space.Compact>
          <Button disabled>{t("From")}</Button>
          <DayPicker value={from} onChange={(v) => v && setFrom(v)} style={{ width: 150 }} />
        </Space.Compact>
        <Space.Compact>
          <Button disabled>{t("To")}</Button>
          <DayPicker value={to} onChange={(v) => v && setTo(v)} min={from} style={{ width: 150 }} />
        </Space.Compact>
        <Button icon={<ReloadOutlined />} onClick={load} loading={loading} />
      </div>
      <Table
        rowKey="id"
        size="small"
        loading={loading}
        dataSource={data?.rows ?? []}
        scroll={{ x: 900 }}
        pagination={false}
        columns={[
          { title: t("Plan"), render: (_, r) => nm(r) },
          { title: t("SoldCount"), dataIndex: "soldCount", width: 110 },
          { title: t("SoldValue"), width: 140, render: (_, r) => <bdi>{format(r.soldValue)}</bdi> },
          { title: t("UsedQty"), dataIndex: "usedQty", width: 110 },
          { title: t("UsedValue"), width: 140, render: (_, r) => <bdi>{format(r.usedValue)}</bdi> },
          { title: t("LiveCount"), dataIndex: "liveCount", width: 120 },
          { title: t("LiveRemaining"), dataIndex: "liveRemaining", width: 130 },
        ]}
        summary={() =>
          tot ? (
            <Table.Summary.Row style={{ fontWeight: 700 }}>
              <Table.Summary.Cell index={0}>{t("Total")}</Table.Summary.Cell>
              <Table.Summary.Cell index={1}>{tot.soldCount}</Table.Summary.Cell>
              <Table.Summary.Cell index={2}>
                <bdi>{format(tot.soldValue)}</bdi>
              </Table.Summary.Cell>
              <Table.Summary.Cell index={3}>{tot.usedQty}</Table.Summary.Cell>
              <Table.Summary.Cell index={4}>
                <bdi>{format(tot.usedValue)}</bdi>
              </Table.Summary.Cell>
              <Table.Summary.Cell index={5}>{tot.liveCount}</Table.Summary.Cell>
              <Table.Summary.Cell index={6}>{tot.liveRemaining}</Table.Summary.Cell>
            </Table.Summary.Row>
          ) : null
        }
      />
      <div style={{ color: C.muted, fontSize: 12, marginTop: 6 }}>{t("PackagesReportHint")}</div>
    </>
  );
}

function DeferredReport({ plans, onProfile }) {
  const t = useTranslations("MealPlans");
  const tAlerts = useTranslations("Alerts");
  const locale = useLocale();
  const nm = (x) => (x ? (locale === "ar" ? x.arName : x.enName) : "");
  const { format } = useCurrency();
  const [mode, setMode] = useState("balance");
  const [day, setDay] = useState(() => today());
  const [from, setFrom] = useState(() => today());
  const [to, setTo] = useState(() => today());
  const [planId, setPlanId] = useState(null);
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    const res = await deferredRevenueAction(
      mode === "period"
        ? { mode, day: today(), from, to, planId, page }
        : { mode, day, planId, page },
    );
    setLoading(false);
    if (!res.success) return showActionError(res, tAlerts, locale);
    setData(res.data);
  }, [mode, day, from, to, planId, page, tAlerts, locale]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
  }, [load]);

  // أي فلتر يتغير ← نرجع لأول صفحة
  const filter = (fn) => (v) => {
    fn(v);
    setPage(1);
  };
  const rows = data?.rows ?? [];
  const tot = data?.totals;
  return (
    <>
      <div className="cp-filters" style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: 12 }}>
        <Segmented
          value={mode}
          onChange={filter(setMode)}
          options={[
            { value: "balance", label: t("DeferredModeBalance") },
            { value: "period", label: t("DeferredModePeriod") },
          ]}
        />
        {mode === "balance" ? (
          <Space.Compact>
            <Button disabled>{t("AsOf")}</Button>
            <DayPicker
              value={day}
              max={today()}
              onChange={(v) => v && filter(setDay)(v)}
              style={{ width: 150 }}
            />
          </Space.Compact>
        ) : (
          <>
            <Space.Compact>
              <Button disabled>{t("From")}</Button>
              <DayPicker
                value={from}
                max={today()}
                onChange={(v) => v && filter(setFrom)(v)}
                style={{ width: 150 }}
              />
            </Space.Compact>
            <Space.Compact>
              <Button disabled>{t("To")}</Button>
              <DayPicker
                value={to}
                min={from}
                max={today()}
                onChange={(v) => v && filter(setTo)(v)}
                style={{ width: 150 }}
              />
            </Space.Compact>
          </>
        )}
        <Select
          allowClear
          style={{ minWidth: 180 }}
          placeholder={t("AllPlans")}
          value={planId ?? undefined}
          onChange={(v) => filter(setPlanId)(v ?? null)}
          options={plans.map((p) => ({ value: p.id, label: nm(p) }))}
        />
        <Button icon={<ReloadOutlined />} onClick={load} loading={loading} />
      </div>
      {tot && (
        <Row gutter={[12, 12]} style={{ marginBottom: 12 }}>
          <Col xs={12} md={4}>
            <Statistic title={t("Subscriptions")} value={tot.count} />
          </Col>
          <Col xs={12} md={5}>
            <Statistic title={t("SoldNet")} value={format(tot.netValue)} />
          </Col>
          <Col xs={12} md={5}>
            <Statistic title={t("Consumed")} value={format(tot.consumed)} />
          </Col>
          <Col xs={12} md={5}>
            <Statistic title={t("ExpiredRealized")} value={format(tot.realized)} />
          </Col>
          <Col xs={24} md={5}>
            <Statistic
              title={t("DeferredBalance")}
              value={format(tot.deferred)}
              styles={{ content: { color: C.primary } }}
            />
          </Col>
        </Row>
      )}
      <Table
        rowKey="id"
        size="small"
        loading={loading}
        dataSource={rows}
        scroll={{ x: 1100 }}
        pagination={{
          current: page,
          pageSize: data?.pageSize ?? 50,
          total: tot?.count ?? 0,
          showSizeChanger: false,
          onChange: setPage,
        }}
        columns={[
          {
            title: t("Customer"),
            render: (_, r) => (
              <a onClick={() => onProfile(r.customer.id)}>
                <bdi>{r.customer.code}</bdi> - {nm(r.customer)}
              </a>
            ),
          },
          { title: t("Plan"), width: 150, render: (_, r) => nm(r.plan) },
          {
            title: t("Invoice"),
            width: 130,
            render: (_, r) => (
              <Link href={`/invoices/sales/${r.sale.id}`}>
                <bdi>{saleDocNo("sale", r.sale.number, r.sale.docCode)}</bdi>
              </Link>
            ),
          },
          {
            title: t("Period"),
            width: 180,
            render: (_, r) => (
              <>
                <bdi>{formatDay(r.startDate)}</bdi> ← <bdi>{formatDay(r.endDate)}</bdi>
                {r.expired && (
                  <Tag color="red" className="ms-1">
                    {t("State_expired")}
                  </Tag>
                )}
              </>
            ),
          },
          { title: t("SoldNet"), width: 120, render: (_, r) => <bdi>{format(r.netValue)}</bdi> },
          {
            title: t("Consumed"),
            width: 150,
            render: (_, r) => (
              <>
                <bdi>{format(r.consumed)}</bdi>
                <div style={{ color: C.muted, fontSize: 12 }}>
                  <bdi>
                    {r.usedQty} / {r.totalQty}
                  </bdi>
                </div>
              </>
            ),
          },
          { title: t("ExpiredRealized"), width: 130, render: (_, r) => <bdi>{format(r.realized)}</bdi> },
          {
            title: t("DeferredBalance"),
            width: 130,
            render: (_, r) => <b style={{ color: C.primary }}><bdi>{format(r.deferred)}</bdi></b>,
          },
        ]}
      />
      <div style={{ color: C.muted, fontSize: 12, marginTop: 6 }}>{t("DeferredHint")}</div>
    </>
  );
}
