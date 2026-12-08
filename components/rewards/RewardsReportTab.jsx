"use client";

import { useCallback, useEffect, useState } from "react";
import { Button, Card, Col, Input, Row, Segmented, Select, Space, Statistic, Table, Tag } from "antd";
import { ReloadOutlined, SearchOutlined } from "@ant-design/icons";
import { useLocale, useTranslations } from "next-intl";
import DayPicker from "@/components/common/DayPicker";
import { showActionError } from "@/components/common/actionError";
import { useCurrency } from "@/components/common/CurrencyProvider";
import { presets } from "@/components/reports/ReportFilters";
import { formatDateTime, formatDay, today } from "@/lib/dates";
import { C } from "@/lib/theme";
import { rewardsReportAction } from "@/actions/rewards.actions";
import { CustomerSearch } from "./RewardsView";
import { SaleLink } from "./CashbackTab";

// حركات الكاش باك: الداخل للعميل (أخضر) والخارج منه (أحمر)
const KIND_COLOR = {
  earned: "green",
  manual: "green",
  refund: "green",
  used: "red",
  reversed: "orange",
  expired: "default",
};
const CARD_COLOR = { active: "green", used: "default", expired: "red", cancelled: "default" };

// ============================================================
// تقرير الولاء: قسم (الكاش باك / الكوبونات / كروت الهدايا) بفلاتره وجداوله
// - الفترة (فترات سريعة أو من / إلى) + الفرع (لو بيشوف كل الفروع) + العميل
// - الكاش باك: كل الحركات بنوعها، وملخص بكل نوع + الرصيد القائم
// - الكوبونات: ملخص لكل كوبون + فواتير الكوبونات
// - كروت الهدايا: المباعة في الفترة (بالحالة والكود) أو حركة الصرف منها
// الصفحات من السيرفر (50 سطر)
// ============================================================
export default function RewardsReportTab({ sections, branches }) {
  const t = useTranslations("Rewards");
  const tR = useTranslations("Reports");
  const tAlerts = useTranslations("Alerts");
  const locale = useLocale();
  const { amount: money } = useCurrency();
  const now = today();
  const P = presets(now);
  const nm = (x) => (x ? (locale === "ar" ? x.arName : x.enName) || x.arName : "-");

  const [f, setF] = useState({
    section: sections[0],
    from: now,
    to: now,
    branchId: null,
    customerId: null,
    kind: null,
    couponId: null,
    view: "sold",
    status: "all",
    q: "",
    page: 1,
  });
  const [q, setQ] = useState("");
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  // أي فلتر يتغير ← أول صفحة
  const set = (patch) => setF((p) => ({ ...p, page: 1, ...patch }));

  const load = useCallback(async () => {
    setLoading(true);
    const res = await rewardsReportAction({ ...f, q: f.q || undefined });
    setLoading(false);
    if (!res.success) return showActionError(res, tAlerts, locale);
    setData({ section: f.section, view: f.view, ...res.data });
  }, [f, tAlerts, locale]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
  }, [load]);

  // البيانات المعروضة تخص القسم الحالي بس (لحد ما الجديد يوصل)
  const shown = data && data.section === f.section && data.view === f.view ? data : null;
  const activePreset = Object.keys(P).find((k) => f.from === P[k].from && f.to === P[k].to);

  const tile = (key, title, value, color, md = 6) => (
    <Col key={key} xs={12} md={md === 6 ? 6 : 8} lg={md}>
      <Card size="small" styles={{ body: { padding: "8px 12px" } }}>
        <Statistic
          title={title}
          value={value}
          styles={{ content: { fontSize: 18, ...(color ? { color } : {}) } }}
        />
      </Card>
    </Col>
  );
  const pagination = shown
    ? {
        current: f.page,
        pageSize: shown.pageSize,
        total: shown.total,
        showSizeChanger: false,
        hideOnSinglePage: true,
        showTotal: (n) => t("RowsN", { n }),
        onChange: (page) => setF((p) => ({ ...p, page })),
      }
    : false;
  const customerCell = (c) =>
    c ? (
      <span>
        {c.code != null && <bdi style={{ color: C.muted }}>{c.code} - </bdi>}
        {nm(c)}
      </span>
    ) : (
      "-"
    );
  const branchCol = branches?.length > 1 && {
    title: t("Branch"),
    width: 130,
    className: "cell-start",
    render: (_, r) => nm(r.branch),
  };
  const amountCell = (v) => (
    <b style={{ color: v < 0 ? C.dangerText : C.successText }}>
      <bdi>{v < 0 ? `-${money(-v)}` : `+${money(v)}`}</bdi>
    </b>
  );
  const s = shown?.summary;

  return (
    <Card size="small">
      {/* القسم */}
      {sections.length > 1 && (
        <Segmented
          className="mb-3"
          value={f.section}
          onChange={(section) => {
            set({ section, kind: null, couponId: null, view: "sold", status: "all", q: "" });
            setQ("");
          }}
          options={sections.map((x) => ({
            value: x,
            label: t(x === "cashback" ? "Cashback" : x === "coupons" ? "Coupons" : "GiftCards"),
          }))}
        />
      )}

      {/* الفترة */}
      <Space wrap size={[6, 6]} className="mb-2" style={{ display: "flex" }}>
        {Object.keys(P).map((k) => (
          <Button
            key={k}
            size="small"
            type={k === activePreset ? "primary" : "default"}
            onClick={() => set(P[k])}
          >
            {tR(`presets.${k}`)}
          </Button>
        ))}
      </Space>
      <div className="cp-filters" style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: 12 }}>
        <Space.Compact>
          <Button disabled>{t("From")}</Button>
          <DayPicker
            value={f.from}
            max={f.to}
            onChange={(v) => v && set({ from: v })}
            style={{ width: 140 }}
          />
        </Space.Compact>
        <Space.Compact>
          <Button disabled>{t("To")}</Button>
          <DayPicker
            value={f.to}
            min={f.from}
            max={now}
            onChange={(v) => v && set({ to: v })}
            style={{ width: 140 }}
          />
        </Space.Compact>
        {branches?.length > 1 && (
          <Select
            allowClear
            style={{ width: 170 }}
            placeholder={t("AllBranches")}
            value={f.branchId ?? undefined}
            onChange={(v) => set({ branchId: v ?? null })}
            options={branches.map((b) => ({ value: b.id, label: nm(b) }))}
          />
        )}
        {!(f.section === "giftCards" && f.view === "sold") && (
          <CustomerSearch
            value={f.customerId}
            onChange={(v) => set({ customerId: v })}
            style={{ width: 240 }}
          />
        )}
        {f.section === "cashback" && (
          <Select
            allowClear
            style={{ width: 170 }}
            placeholder={t("AllMovements")}
            value={f.kind ?? undefined}
            onChange={(v) => set({ kind: v ?? null })}
            options={["earned", "manual", "refund", "used", "reversed", "expired"].map((k) => ({
              value: k,
              label: t(`Move_${k}`),
            }))}
          />
        )}
        {f.section === "coupons" && (
          <Select
            allowClear
            showSearch
            optionFilterProp="label"
            style={{ width: 200 }}
            placeholder={t("AllCoupons")}
            value={f.couponId ?? undefined}
            onChange={(v) => set({ couponId: v ?? null })}
            options={(shown?.perCoupon ?? []).map((c) => ({
              value: c.id,
              label: `${c.code} - ${nm(c)}`,
            }))}
          />
        )}
        {f.section === "giftCards" && (
          <>
            <Segmented
              value={f.view}
              onChange={(view) => set({ view })}
              options={[
                { value: "sold", label: t("CardsSold") },
                { value: "uses", label: t("CardsRedeemed") },
              ]}
            />
            {f.view === "sold" && (
              <Select
                style={{ width: 140 }}
                value={f.status}
                onChange={(status) => set({ status })}
                options={["all", "active", "used", "expired", "cancelled"].map((x) => ({
                  value: x,
                  label: t(`CardFilter_${x}`),
                }))}
              />
            )}
            <Input
              allowClear
              autoComplete="off"
              style={{ width: 200 }}
              placeholder={t(f.view === "sold" ? "SearchGiftCard" : "CardCode")}
              value={q}
              onChange={(e) => setQ(e.target.value)}
              onPressEnter={() => set({ q: q.trim() })}
            />
            <Button icon={<SearchOutlined />} onClick={() => set({ q: q.trim() })}>
              {t("Search")}
            </Button>
          </>
        )}
        <Button icon={<ReloadOutlined />} onClick={load} loading={loading} />
      </div>

      {/* ---------- الكاش باك ---------- */}
      {f.section === "cashback" && (
        <>
          <Row gutter={[8, 8]} className="mb-3">
            {tile("e", t("RepEarned", { n: s?.earned.count ?? 0 }), money(s?.earned.amount ?? 0), C.successText, 3)}
            {tile("m", t("Move_manual"), money(s?.manual.amount ?? 0), null, 3)}
            {tile("r", t("Move_refund"), money(s?.refund.amount ?? 0), null, 3)}
            {tile("u", t("RepUsed"), money(s?.used.amount ?? 0), C.dangerText, 3)}
            {tile("v", t("Move_reversed"), money(s?.reversed.amount ?? 0), null, 3)}
            {tile("x", t("RepExpired"), money(s?.expired.amount ?? 0), null, 3)}
            {tile("o", t("OutstandingNow"), money(s?.outstanding ?? 0), C.primary, 6)}
          </Row>
          <Table
            rowKey="key"
            size="small"
            loading={loading}
            dataSource={shown?.rows ?? []}
            pagination={pagination}
            scroll={{ x: 900 }}
            columns={[
              {
                title: t("Date"),
                width: 150,
                render: (_, r) => (r.dateOnly ? formatDay(r.at) : formatDateTime(r.at)),
              },
              {
                title: t("Movement"),
                width: 130,
                render: (_, r) => <Tag color={KIND_COLOR[r.kind]}>{t(`Move_${r.kind}`)}</Tag>,
              },
              { title: t("Customer"), className: "cell-start", render: (_, r) => customerCell(r.customer) },
              { title: t("Invoice"), width: 140, render: (_, r) => <SaleLink sale={r.sale} /> },
              branchCol,
              { title: t("Amount"), width: 120, render: (_, r) => amountCell(r.amount) },
              { title: t("Notes"), className: "cell-start", render: (_, r) => r.notes ?? "" },
            ].filter(Boolean)}
          />
        </>
      )}

      {/* ---------- الكوبونات ---------- */}
      {f.section === "coupons" && (
        <>
          <Row gutter={[8, 8]} className="mb-3">
            {tile("c", t("InvoicesCount"), s?.count ?? 0, null, 8)}
            {tile("d", t("TotalDiscount"), money(s?.discount ?? 0), C.dangerText, 8)}
            {tile("s", t("CouponSalesTotal"), money(s?.sales ?? 0), C.primary, 8)}
          </Row>
          <Row gutter={[12, 12]}>
            <Col xs={24} xl={9}>
              <Card size="small" title={t("PerCoupon")}>
                <Table
                  rowKey="id"
                  size="small"
                  loading={loading}
                  dataSource={shown?.perCoupon ?? []}
                  pagination={false}
                  scroll={{ x: 420 }}
                  locale={{ emptyText: t("NoCouponUses") }}
                  rowClassName={(r) => (r.id === f.couponId ? "ant-table-row-selected" : "")}
                  onRow={(r) => ({
                    onClick: () => set({ couponId: f.couponId === r.id ? null : r.id }),
                    style: { cursor: "pointer" },
                  })}
                  columns={[
                    {
                      title: t("CouponCode"),
                      className: "cell-start",
                      render: (_, r) => (
                        <span>
                          <b>
                            <bdi>{r.code}</bdi>
                          </b>
                          <div style={{ color: C.muted, fontSize: 12 }}>{nm(r)}</div>
                        </span>
                      ),
                    },
                    { title: t("InvoicesCount"), width: 90, dataIndex: "count" },
                    {
                      title: t("TotalDiscount"),
                      width: 120,
                      render: (_, r) => <bdi>{money(r.discount)}</bdi>,
                    },
                  ]}
                />
              </Card>
            </Col>
            <Col xs={24} xl={15}>
              <Card size="small" title={t("CouponInvoices")}>
                <Table
                  rowKey="id"
                  size="small"
                  loading={loading}
                  dataSource={shown?.rows ?? []}
                  pagination={pagination}
                  scroll={{ x: 760 }}
                  locale={{ emptyText: t("NoCouponUses") }}
                  columns={[
                    { title: t("Invoice"), width: 130, render: (_, r) => <SaleLink sale={r} /> },
                    { title: t("Date"), width: 140, render: (_, r) => formatDateTime(r.date) },
                    {
                      title: t("Customer"),
                      className: "cell-start",
                      render: (_, r) => customerCell(r.customer),
                    },
                    { title: t("CouponCode"), width: 110, render: (_, r) => <bdi>{r.couponCode}</bdi> },
                    branchCol,
                    {
                      title: t("InvoiceTotal"),
                      width: 110,
                      render: (_, r) => <bdi>{money(r.total)}</bdi>,
                    },
                    {
                      title: t("Discount"),
                      width: 100,
                      render: (_, r) => (
                        <b style={{ color: C.dangerText }}>
                          <bdi>{money(r.discount)}</bdi>
                        </b>
                      ),
                    },
                  ].filter(Boolean)}
                />
              </Card>
            </Col>
          </Row>
        </>
      )}

      {/* ---------- كروت الهدايا ---------- */}
      {f.section === "giftCards" && (
        <>
          <Row gutter={[8, 8]} className="mb-3">
            {tile("s", t("RepSold", { n: s?.soldCount ?? 0 }), money(s?.sold ?? 0), C.successText)}
            {tile("r", t("RepRedeemed"), money(s?.redeemed ?? 0), C.dangerText)}
            {tile("b", t("RefundedToCards"), money(s?.refunded ?? 0))}
            {tile(
              "o",
              t("RepGiftOutstanding", { n: s?.outstandingCount ?? 0 }),
              money(s?.outstanding ?? 0),
              C.primary,
            )}
          </Row>
          {f.view === "sold" ? (
            <Table
              rowKey="key"
              size="small"
              loading={loading}
              dataSource={shown?.rows ?? []}
              pagination={pagination}
              scroll={{ x: 1000 }}
              columns={[
                { title: t("SoldAt"), width: 140, render: (_, r) => formatDateTime(r.at) },
                {
                  title: t("CardCode"),
                  width: 140,
                  render: (_, r) => (
                    <b>
                      <bdi>{r.code}</bdi>
                    </b>
                  ),
                },
                { title: t("Buyer"), className: "cell-start", render: (_, r) => r.buyerName ?? "-" },
                {
                  title: t("Recipient"),
                  className: "cell-start",
                  render: (_, r) => r.recipientName ?? "-",
                },
                branchCol,
                { title: t("CardValue"), width: 100, render: (_, r) => <bdi>{money(r.amount)}</bdi> },
                { title: t("UsedAmount"), width: 100, render: (_, r) => <bdi>{money(r.used)}</bdi> },
                {
                  title: t("Balance"),
                  width: 100,
                  render: (_, r) => (
                    <b style={{ color: C.primary }}>
                      <bdi>{money(r.remaining)}</bdi>
                    </b>
                  ),
                },
                {
                  title: t("ExpiresAt"),
                  width: 110,
                  render: (_, r) => (r.expiresAt ? formatDay(r.expiresAt) : t("NoExpiry")),
                },
                {
                  title: t("State"),
                  width: 90,
                  render: (_, r) => <Tag color={CARD_COLOR[r.state]}>{t(`CardState_${r.state}`)}</Tag>,
                },
              ].filter(Boolean)}
            />
          ) : (
            <Table
              rowKey="key"
              size="small"
              loading={loading}
              dataSource={shown?.rows ?? []}
              pagination={pagination}
              scroll={{ x: 820 }}
              columns={[
                { title: t("Date"), width: 150, render: (_, r) => formatDateTime(r.at) },
                {
                  title: t("CardCode"),
                  width: 140,
                  render: (_, r) => (
                    <b>
                      <bdi>{r.card.code}</bdi>
                    </b>
                  ),
                },
                { title: t("Invoice"), width: 140, render: (_, r) => <SaleLink sale={r.sale} /> },
                { title: t("Customer"), className: "cell-start", render: (_, r) => customerCell(r.customer) },
                branchCol,
                { title: t("Amount"), width: 120, render: (_, r) => amountCell(-r.amount) },
                {
                  title: t("CardBalanceNow"),
                  width: 120,
                  render: (_, r) => <bdi>{money(r.card.remaining)}</bdi>,
                },
              ].filter(Boolean)}
            />
          )}
        </>
      )}
    </Card>
  );
}
