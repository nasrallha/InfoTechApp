"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Button,
  Card,
  Col,
  Form,
  Input,
  InputNumber,
  Modal,
  Popconfirm,
  Row,
  Space,
  Statistic,
  Table,
  Tag,
  Tooltip,
} from "antd";
import { PlusOutlined, SaveOutlined, SearchOutlined } from "@ant-design/icons";
import { useLocale, useTranslations } from "next-intl";
import { message } from "@/components/common/feedback";
import { showActionError } from "@/components/common/actionError";
import { useCurrency } from "@/components/common/CurrencyProvider";
import { useCan } from "@/components/auth/AuthProvider";
import { Link } from "@/i18n/routing";
import { formatDateTime, formatDay } from "@/lib/dates";
import { C } from "@/lib/theme";
import {
  addManualCreditAction,
  cancelManualCreditAction,
  cashbackCustomersAction,
  customerCashbackAction,
  saveCashbackSettingsAction,
} from "@/actions/rewards.actions";
import { CustomerSearch } from "./RewardsView";

const STATE_COLOR = {
  active: "green",
  pending: "gold",
  used: "default",
  expired: "red",
  cancelled: "default",
};

// رابط المستند (فاتورة / مرتجع)
export function SaleLink({ sale }) {
  if (!sale) return null;
  const href =
    sale.type === "return" ? `/invoices/sales-returns/${sale.id}` : `/invoices/sales/${sale.id}`;
  return (
    <Link href={href}>
      <bdi>{sale.docNo}</bdi>
    </Link>
  );
}

// ============================================================
// الكاش باك: الإعدادات + أرصدة العملاء + كشف العميل + رصيد يدوي
// ============================================================
export default function CashbackTab({ settings, onSettings }) {
  const t = useTranslations("Rewards");
  const tAlerts = useTranslations("Alerts");
  const locale = useLocale();
  const can = useCan();
  const { amount: money } = useCurrency();
  const canManage = can("cashback.manage");
  const nm = (c) => (c ? (locale === "ar" ? c.arName : c.enName) : "");

  const [q, setQ] = useState("");
  const [query, setQuery] = useState({ q: "", page: 1 });
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [ledgerId, setLedgerId] = useState(null);
  const [manualOpen, setManualOpen] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    const res = await cashbackCustomersAction(query);
    setLoading(false);
    if (!res.success) return showActionError(res, tAlerts, locale);
    setData(res.data);
  }, [query, tAlerts, locale]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
  }, [load]);

  return (
    <Row gutter={[16, 16]}>
      <Col xs={24}>
        <CashbackSettingsCard settings={settings} onSaved={onSettings} canManage={canManage} />
      </Col>
      <Col xs={24}>
        <Card
          size="small"
          title={t("CustomerBalances")}
          extra={
            canManage && (
              <Button type="primary" icon={<PlusOutlined />} onClick={() => setManualOpen(true)}>
                {t("AddManualCredit")}
              </Button>
            )
          }
        >
          <Row gutter={[12, 12]} className="mb-3">
            <Col xs={12} md={6}>
              <Statistic title={t("Customers")} value={data?.total ?? 0} />
            </Col>
            <Col xs={12} md={6}>
              <Statistic
                title={t("Available")}
                value={money(data?.sums.available ?? 0)}
                styles={{ content: { color: C.primary } }}
              />
            </Col>
            <Col xs={12} md={6}>
              <Statistic title={t("Pending")} value={money(data?.sums.pending ?? 0)} />
            </Col>
          </Row>
          <div className="cp-filters" style={{ display: "flex", gap: 8, marginBottom: 12 }}>
            <Input
              allowClear
              autoComplete="off"
              style={{ maxWidth: 320 }}
              placeholder={t("SearchCustomer")}
              value={q}
              onChange={(e) => setQ(e.target.value)}
              onPressEnter={() => setQuery({ q: q.trim(), page: 1 })}
            />
            <Button
              icon={<SearchOutlined />}
              onClick={() => setQuery({ q: q.trim(), page: 1 })}
            >
              {t("Search")}
            </Button>
          </div>
          <Table
            rowKey="customerId"
            size="small"
            loading={loading}
            dataSource={data?.rows ?? []}
            scroll={{ x: 700 }}
            pagination={{
              current: query.page,
              pageSize: data?.pageSize ?? 50,
              total: data?.total ?? 0,
              showSizeChanger: false,
              onChange: (page) => setQuery((p) => ({ ...p, page })),
            }}
            onRow={(r) => ({ onClick: () => setLedgerId(r.customerId), style: { cursor: "pointer" } })}
            columns={[
              {
                title: t("Customer"),
                className: "cell-start",
                render: (_, r) =>
                  r.customer ? (
                    <a>
                      <bdi>{r.customer.code}</bdi> - {nm(r.customer)}
                      {r.customer.phone && (
                        <span style={{ color: C.muted }}>
                          {" "}
                          (<bdi>{r.customer.phone}</bdi>)
                        </span>
                      )}
                    </a>
                  ) : (
                    "-"
                  ),
              },
              {
                title: t("Available"),
                width: 140,
                render: (_, r) => (
                  <b style={{ color: C.primary }}>
                    <bdi>{money(r.available)}</bdi>
                  </b>
                ),
              },
              { title: t("Pending"), width: 140, render: (_, r) => <bdi>{money(r.pending)}</bdi> },
            ]}
          />
        </Card>
      </Col>
      {ledgerId && (
        <CustomerLedgerModal
          customerId={ledgerId}
          canManage={canManage}
          onClose={() => setLedgerId(null)}
          onChanged={load}
        />
      )}
      {manualOpen && (
        <ManualCreditModal
          onClose={() => setManualOpen(false)}
          onSaved={(customerId) => {
            setManualOpen(false);
            load();
            setLedgerId(customerId);
          }}
        />
      )}
    </Row>
  );
}

// إعدادات الكاش باك
function CashbackSettingsCard({ settings, onSaved, canManage }) {
  const t = useTranslations("Rewards");
  const tAlerts = useTranslations("Alerts");
  const locale = useLocale();
  const [form] = Form.useForm();
  const [busy, setBusy] = useState(false);
  const save = async () => {
    const v = await form.validateFields();
    setBusy(true);
    const res = await saveCashbackSettingsAction({
      percent: v.percent ?? 0,
      minInvoice: v.minInvoice ?? 0,
      activationDays: v.activationDays ?? 0,
      expiryDays: v.expiryDays ?? 0,
      maxUsePercent: v.maxUsePercent ?? 100,
    });
    setBusy(false);
    if (!res.success) return showActionError(res, tAlerts, locale);
    message.success(t("SettingsSaved"));
    onSaved(res.data);
  };
  const num = (name, label, hint, props = {}) => (
    <Col xs={24} sm={12} md={8} lg={4}>
      <Form.Item name={name} label={label} tooltip={hint}>
        <InputNumber style={{ width: "100%" }} min={0} disabled={!canManage} {...props} />
      </Form.Item>
    </Col>
  );
  return (
    <Card
      size="small"
      title={t("CashbackSettings")}
      extra={
        canManage && (
          <Button type="primary" icon={<SaveOutlined />} loading={busy} onClick={save}>
            {t("Save")}
          </Button>
        )
      }
    >
      <div style={{ color: C.muted, marginBottom: 12 }}>{t("CashbackHint")}</div>
      <Form form={form} layout="vertical" autoComplete="off" initialValues={settings}>
        <Row gutter={12}>
          {num("percent", t("EarnPercent"), t("EarnPercentHint"), { max: 100, suffix: "%" })}
          {num("minInvoice", t("MinInvoice"), t("MinInvoiceHint"))}
          {num("activationDays", t("ActivationDays"), t("ActivationDaysHint"), { max: 3650 })}
          {num("expiryDays", t("ExpiryDays"), t("ExpiryDaysHint"), { max: 3650 })}
          {num("maxUsePercent", t("MaxUsePercent"), t("MaxUsePercentHint"), {
            max: 100,
            suffix: "%",
          })}
        </Row>
      </Form>
    </Card>
  );
}

// إضافة رصيد يدوي
function ManualCreditModal({ onClose, onSaved }) {
  const t = useTranslations("Rewards");
  const tAlerts = useTranslations("Alerts");
  const locale = useLocale();
  const [form] = Form.useForm();
  const [busy, setBusy] = useState(false);
  const save = async () => {
    const v = await form.validateFields();
    setBusy(true);
    const res = await addManualCreditAction({
      customerId: v.customerId,
      amount: v.amount,
      notes: v.notes || null,
    });
    setBusy(false);
    if (!res.success) return showActionError(res, tAlerts, locale);
    message.success(t("CreditAdded"));
    onSaved(v.customerId);
  };
  return (
    <Modal
      open
      onCancel={onClose}
      onOk={save}
      confirmLoading={busy}
      okText={t("Save")}
      title={t("AddManualCredit")}
      centered
      destroyOnHidden
    >
      <Form form={form} layout="vertical" autoComplete="off">
        <Form.Item
          name="customerId"
          label={t("Customer")}
          rules={[{ required: true, message: tAlerts("RequiredField") }]}
        >
          <CustomerSearch />
        </Form.Item>
        <Row gutter={12}>
          <Col xs={24} sm={10}>
            <Form.Item
              name="amount"
              label={t("Amount")}
              rules={[{ required: true, message: tAlerts("RequiredField") }]}
            >
              <InputNumber style={{ width: "100%" }} min={0.01} />
            </Form.Item>
          </Col>
          <Col xs={24} sm={14}>
            <Form.Item name="notes" label={t("Notes")} tooltip={t("ManualCreditHint")}>
              <Input maxLength={255} autoComplete="off" />
            </Form.Item>
          </Col>
        </Row>
      </Form>
    </Modal>
  );
}

// كشف كاش باك العميل
function CustomerLedgerModal({ customerId, canManage, onClose, onChanged }) {
  const t = useTranslations("Rewards");
  const tAlerts = useTranslations("Alerts");
  const locale = useLocale();
  const { amount: money } = useCurrency();
  const [data, setData] = useState(null);
  const nm = (c) => (c ? (locale === "ar" ? c.arName : c.enName) : "");

  useEffect(() => {
    let alive = true;
    customerCashbackAction(customerId).then((res) => {
      if (!alive) return;
      if (!res.success) return showActionError(res, tAlerts, locale);
      setData(res.data);
    });
    return () => {
      alive = false;
    };
  }, [customerId, tAlerts, locale]);

  const cancel = async (id) => {
    const res = await cancelManualCreditAction(id);
    if (!res.success) return showActionError(res, tAlerts, locale);
    setData(res.data);
    onChanged();
  };

  return (
    <Modal
      open
      onCancel={onClose}
      footer={null}
      width={960}
      centered
      destroyOnHidden
      title={
        data ? (
          <span>
            {t("CustomerLedger")}: <bdi>{data.customer.code}</bdi> - {nm(data.customer)}
          </span>
        ) : (
          t("CustomerLedger")
        )
      }
    >
      {data && (
        <>
          <Row gutter={[12, 12]} className="mb-3">
            <Col xs={12} md={6}>
              <Statistic
                title={t("Available")}
                value={money(data.balance.available)}
                styles={{ content: { color: C.primary } }}
              />
            </Col>
            <Col xs={12} md={6}>
              <Statistic title={t("Pending")} value={money(data.balance.pending)} />
            </Col>
            {data.balance.nextExpiry && (
              <Col xs={24} md={12}>
                <Statistic
                  title={t("NextExpiryTitle")}
                  value={`${money(data.balance.nextExpiry.amount)} — ${formatDay(data.balance.nextExpiry.day)}`}
                />
              </Col>
            )}
          </Row>
          <Table
            rowKey="id"
            size="small"
            dataSource={data.credits}
            scroll={{ x: 860 }}
            pagination={{ pageSize: 20, showSizeChanger: false }}
            expandable={{
              rowExpandable: (r) => r.uses.length > 0,
              expandedRowRender: (r) => (
                <div>
                  {r.uses.map((u) => (
                    <div key={u.id} style={{ display: "flex", gap: 12, padding: "2px 0" }}>
                      <span>
                        {u.useKind === "reversal" ? t("UseKind_reversal") : t("UseKind_use")}
                      </span>
                      <SaleLink sale={u.sale} />
                      <bdi style={{ color: C.dangerText }}>-{money(u.amount)}</bdi>
                      <span style={{ color: C.muted }}>{formatDateTime(u.createdAt)}</span>
                    </div>
                  ))}
                </div>
              ),
            }}
            columns={[
              {
                title: t("Date"),
                width: 150,
                render: (_, r) => formatDateTime(r.createdAt),
              },
              {
                title: t("Source"),
                width: 170,
                render: (_, r) => (
                  <Space size={4} wrap>
                    <span>{t(`Kind_${r.creditKind}`)}</span>
                    <SaleLink sale={r.sale} />
                    {r.notes && (
                      <Tooltip title={r.notes}>
                        <span style={{ color: C.muted }}>ⓘ</span>
                      </Tooltip>
                    )}
                  </Space>
                ),
              },
              { title: t("Amount"), width: 110, render: (_, r) => <bdi>{money(r.amount)}</bdi> },
              {
                title: t("Remaining"),
                width: 110,
                render: (_, r) => (
                  <b>
                    <bdi>{money(r.remaining)}</bdi>
                  </b>
                ),
              },
              {
                title: t("AvailableFrom"),
                width: 110,
                render: (_, r) => formatDay(r.availableAt),
              },
              {
                title: t("ExpiresAt"),
                width: 110,
                render: (_, r) => (r.expiresAt ? formatDay(r.expiresAt) : t("NoExpiry")),
              },
              {
                title: t("State"),
                width: 100,
                render: (_, r) => <Tag color={STATE_COLOR[r.state]}>{t(`State_${r.state}`)}</Tag>,
              },
              ...(canManage
                ? [
                    {
                      title: "",
                      width: 80,
                      render: (_, r) =>
                        r.creditKind === "manual" &&
                        ["active", "pending"].includes(r.state) && (
                          <Popconfirm title={t("CancelCreditConfirm")} onConfirm={() => cancel(r.id)}>
                            <Button size="small" danger>
                              {t("Cancel")}
                            </Button>
                          </Popconfirm>
                        ),
                    },
                  ]
                : []),
            ]}
          />
        </>
      )}
    </Modal>
  );
}
