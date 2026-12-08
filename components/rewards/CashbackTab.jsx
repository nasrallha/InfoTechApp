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
import {
  EditOutlined,
  MinusOutlined,
  PlusOutlined,
  SaveOutlined,
  SearchOutlined,
} from "@ant-design/icons";
import { useLocale, useTranslations } from "next-intl";
import { message } from "@/components/common/feedback";
import { showActionError } from "@/components/common/actionError";
import { useCurrency } from "@/components/common/CurrencyProvider";
import { useCan } from "@/components/auth/AuthProvider";
import { Link } from "@/i18n/routing";
import { formatDateTime, formatDay, today } from "@/lib/dates";
import DayPicker from "@/components/common/DayPicker";
import { C } from "@/lib/theme";
import {
  addManualCreditAction,
  cancelManualCreditAction,
  cashbackCustomersAction,
  customerCashbackAction,
  deductCashbackAction,
  saveCashbackSettingsAction,
  updateManualCreditAction,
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
  // نافذة الرصيد اليدوي: { mode: "add" | "deduct" }
  const [manual, setManual] = useState(null);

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
              <Space wrap>
                <Button icon={<MinusOutlined />} onClick={() => setManual({ mode: "deduct" })}>
                  {t("DeductCashback")}
                </Button>
                <Button
                  type="primary"
                  icon={<PlusOutlined />}
                  onClick={() => setManual({ mode: "add" })}
                >
                  {t("AddManualCredit")}
                </Button>
              </Space>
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
      {manual && (
        <ManualCreditModal
          mode={manual.mode}
          onClose={() => setManual(null)}
          onSaved={(customerId) => {
            setManual(null);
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
      from: v.from ?? null,
      to: v.to ?? null,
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
  // حالة فترة الاكتساب (من الإعدادات المحفوظة)
  const day = today();
  const period =
    !(settings.percent > 0)
      ? null
      : settings.to && day > settings.to
        ? { color: "red", text: t("CashbackPeriodEnded", { day: formatDay(settings.to) }) }
        : settings.from && day < settings.from
          ? { color: "gold", text: t("CashbackPeriodStarts", { day: formatDay(settings.from) }) }
          : { color: "green", text: t("CashbackPeriodRunning") };
  return (
    <Card
      size="small"
      title={
        <Space wrap>
          {t("CashbackSettings")}
          {period && <Tag color={period.color}>{period.text}</Tag>}
        </Space>
      }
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
          {/* فترة الاكتساب: فاضية = شغال على طول */}
          <Col xs={24} sm={12} md={8} lg={4}>
            <Form.Item name="from" label={t("CashbackFrom")} tooltip={t("CashbackPeriodHint")}>
              <DayPicker allowClear disabled={!canManage} placeholder={t("OpenPeriod")} />
            </Form.Item>
          </Col>
          <Col xs={24} sm={12} md={8} lg={4}>
            <Form.Item name="to" label={t("CashbackTo")} tooltip={t("CashbackPeriodHint")}>
              <DayPicker allowClear disabled={!canManage} placeholder={t("OpenPeriod")} />
            </Form.Item>
          </Col>
        </Row>
      </Form>
    </Card>
  );
}

// رصيد يدوي: إضافة، أو خصم (تصحيح بسبب)، أو تعديل رصيد يدوي ما اتصرفش منه (credit)
// customer: { id, label } لو العميل محدد من الكشف
function ManualCreditModal({ mode, customer = null, credit = null, onClose, onSaved }) {
  const t = useTranslations("Rewards");
  const tAlerts = useTranslations("Alerts");
  const locale = useLocale();
  const [form] = Form.useForm();
  const [busy, setBusy] = useState(false);
  const deduct = mode === "deduct";
  const req = [{ required: true, message: tAlerts("RequiredField") }];
  const title = t(deduct ? "DeductCashback" : credit ? "EditManualCredit" : "AddManualCredit");
  const save = async () => {
    const v = await form.validateFields();
    const customerId = customer?.id ?? v.customerId;
    const notes = v.notes?.trim() || null;
    setBusy(true);
    const res = credit
      ? await updateManualCreditAction({ id: credit.id, amount: v.amount, notes })
      : deduct
        ? await deductCashbackAction({ customerId, amount: v.amount, notes })
        : await addManualCreditAction({ customerId, amount: v.amount, notes });
    setBusy(false);
    if (!res.success) return showActionError(res, tAlerts, locale);
    message.success(t(deduct ? "CashbackDeducted" : credit ? "SettingsSaved" : "CreditAdded"));
    onSaved(customerId, res.data);
  };
  return (
    <Modal
      open
      onCancel={onClose}
      onOk={save}
      confirmLoading={busy}
      okText={t("Save")}
      okButtonProps={deduct ? { danger: true } : undefined}
      title={customer ? `${title}: ${customer.label}` : title}
      centered
      destroyOnHidden
    >
      <Form
        form={form}
        layout="vertical"
        autoComplete="off"
        initialValues={credit ? { amount: credit.amount, notes: credit.notes ?? "" } : undefined}
      >
        {!customer && !credit && (
          <Form.Item name="customerId" label={t("Customer")} rules={req}>
            <CustomerSearch />
          </Form.Item>
        )}
        <Row gutter={12}>
          <Col xs={24} sm={10}>
            <Form.Item name="amount" label={t("Amount")} rules={req}>
              <InputNumber style={{ width: "100%" }} min={0.01} />
            </Form.Item>
          </Col>
          <Col xs={24} sm={14}>
            {/* الخصم لازم سببه (بيظهر في الحركات والتقرير) */}
            <Form.Item
              name="notes"
              label={t(deduct ? "DeductReason" : "Notes")}
              tooltip={t(deduct ? "DeductHint" : "ManualCreditHint")}
              rules={deduct ? [{ required: true, whitespace: true, message: tAlerts("RequiredField") }] : undefined}
            >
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
  // { mode: "deduct" } أو { mode: "add", credit } للتعديل
  const [manual, setManual] = useState(null);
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
  // بعد الخصم/التعديل: الكشف يتحدث
  const afterManual = async (_, fresh) => {
    setManual(null);
    onChanged();
    if (fresh?.credits) return setData(fresh);
    const res = await customerCashbackAction(customerId);
    if (res.success) setData(res.data);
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
          {canManage && (
            <div style={{ marginBottom: 12 }}>
              <Button
                icon={<MinusOutlined />}
                disabled={!(data.balance.available > 0)}
                onClick={() => setManual({ mode: "deduct" })}
              >
                {t("DeductCashback")}
              </Button>
            </div>
          )}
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
                      <span>{t(`UseKind_${u.useKind}`)}</span>
                      <SaleLink sale={u.sale} />
                      {u.notes && <span style={{ color: C.muted }}>{u.notes}</span>}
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
                      width: 130,
                      render: (_, r) =>
                        r.creditKind === "manual" &&
                        ["active", "pending"].includes(r.state) && (
                          <Space size={4}>
                            {/* التعديل للي ما اتصرفش منه بس */}
                            {r.remaining === r.amount && (
                              <Button
                                size="small"
                                icon={<EditOutlined />}
                                title={t("EditManualCredit")}
                                onClick={() => setManual({ mode: "add", credit: r })}
                              />
                            )}
                            <Popconfirm title={t("CancelCreditConfirm")} onConfirm={() => cancel(r.id)}>
                              <Button size="small" danger>
                                {t("Cancel")}
                              </Button>
                            </Popconfirm>
                          </Space>
                        ),
                    },
                  ]
                : []),
            ]}
          />
        </>
      )}
      {manual && data && (
        <ManualCreditModal
          mode={manual.mode}
          credit={manual.credit}
          customer={{ id: customerId, label: nm(data.customer) }}
          onClose={() => setManual(null)}
          onSaved={afterManual}
        />
      )}
    </Modal>
  );
}
