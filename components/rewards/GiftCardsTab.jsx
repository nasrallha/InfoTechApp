"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Button,
  Card,
  Col,
  Descriptions,
  Form,
  Input,
  InputNumber,
  Modal,
  Popconfirm,
  Row,
  Select,
  Space,
  Statistic,
  Table,
  Tag,
} from "antd";
import {
  GiftOutlined,
  PrinterOutlined,
  SaveOutlined,
  SearchOutlined,
} from "@ant-design/icons";
import { useLocale, useTranslations } from "next-intl";
import { message } from "@/components/common/feedback";
import { showActionError } from "@/components/common/actionError";
import { useCurrency } from "@/components/common/CurrencyProvider";
import { useCan } from "@/components/auth/AuthProvider";
import PrintDocument from "@/components/printing/PrintDocument";
import { formatDateTime, formatDay } from "@/lib/dates";
import { formatDocNo } from "@/lib/doc-number";
import { C } from "@/lib/theme";
import {
  cancelGiftCardAction,
  giftCardDetailAction,
  listGiftCardsAction,
  saveGiftCardSettingsAction,
  sellGiftCardAction,
} from "@/actions/rewards.actions";
import { CustomerSearch } from "./RewardsView";
import { SaleLink } from "./CashbackTab";
import GiftCardReceipt from "./GiftCardReceipt";

const STATE_COLOR = { active: "green", used: "default", expired: "red", cancelled: "default" };
const QUICK = [50, 100, 200, 300, 500, 1000];

// ============================================================
// كروت الهدايا: البيع (سند قبض) والقائمة والتفاصيل والطباعة والإلغاء
// ============================================================
export default function GiftCardsTab({ settings, onSettings, methods, printSettings }) {
  const t = useTranslations("Rewards");
  const tAlerts = useTranslations("Alerts");
  const locale = useLocale();
  const can = useCan();
  const { amount: money } = useCurrency();
  const [q, setQ] = useState("");
  const [query, setQuery] = useState({ q: "", status: "active", page: 1 });
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [sellOpen, setSellOpen] = useState(false);
  const [detailId, setDetailId] = useState(null);

  const load = useCallback(async () => {
    if (!can("giftCards.view")) return;
    setLoading(true);
    const res = await listGiftCardsAction(query);
    setLoading(false);
    if (!res.success) return showActionError(res, tAlerts, locale);
    setData(res.data);
  }, [query, tAlerts, locale, can]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
  }, [load]);

  return (
    <Row gutter={[16, 16]}>
      {can("giftCards.manage") && (
        <Col xs={24} lg={8}>
          <GiftSettingsCard settings={settings} onSaved={onSettings} />
        </Col>
      )}
      <Col xs={24} lg={can("giftCards.manage") ? 16 : 24}>
        <Card size="small" title={t("GiftCardsSummary")}>
          <Row gutter={[12, 12]} align="middle">
            <Col xs={12} md={8}>
              <Statistic title={t("CardsCount")} value={data?.total ?? 0} />
            </Col>
            <Col xs={12} md={8}>
              <Statistic
                title={t("OpenBalance")}
                value={money(data?.sums.remaining ?? 0)}
                styles={{ content: { color: C.primary } }}
              />
            </Col>
            <Col xs={24} md={8}>
              {can("giftCards.sell") && (
                <Button
                  type="primary"
                  size="large"
                  block
                  icon={<GiftOutlined />}
                  onClick={() => setSellOpen(true)}
                >
                  {t("SellGiftCard")}
                </Button>
              )}
            </Col>
          </Row>
        </Card>
      </Col>
      {can("giftCards.view") && (
        <Col xs={24}>
          <Card size="small" title={t("GiftCards")}>
            <div
              className="cp-filters"
              style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: 12 }}
            >
              <Input
                allowClear
                autoComplete="off"
                style={{ maxWidth: 300 }}
                placeholder={t("SearchGiftCard")}
                value={q}
                onChange={(e) => setQ(e.target.value)}
                onPressEnter={() => setQuery((p) => ({ ...p, q: q.trim(), page: 1 }))}
              />
              <Button
                icon={<SearchOutlined />}
                onClick={() => setQuery((p) => ({ ...p, q: q.trim(), page: 1 }))}
              >
                {t("Search")}
              </Button>
              <Select
                style={{ minWidth: 160 }}
                value={query.status}
                onChange={(status) => setQuery((p) => ({ ...p, status, page: 1 }))}
                options={["active", "used", "expired", "cancelled", "all"].map((s) => ({
                  value: s,
                  label: t(`CardFilter_${s}`),
                }))}
              />
            </div>
            <Table
              rowKey="id"
              size="small"
              loading={loading}
              dataSource={data?.rows ?? []}
              scroll={{ x: 950 }}
              onRow={(r) => ({ onClick: () => setDetailId(r.id), style: { cursor: "pointer" } })}
              pagination={{
                current: query.page,
                pageSize: data?.pageSize ?? 50,
                total: data?.total ?? 0,
                showSizeChanger: false,
                onChange: (page) => setQuery((p) => ({ ...p, page })),
              }}
              columns={[
                {
                  title: t("CardCode"),
                  width: 150,
                  render: (_, r) => (
                    <a>
                      <bdi>{r.code}</bdi>
                    </a>
                  ),
                },
                { title: t("CardValue"), width: 110, render: (_, r) => <bdi>{money(r.amount)}</bdi> },
                {
                  title: t("Balance"),
                  width: 110,
                  render: (_, r) => (
                    <b>
                      <bdi>{money(r.remaining)}</bdi>
                    </b>
                  ),
                },
                { title: t("Buyer"), className: "cell-start", render: (_, r) => r.buyerName ?? "-" },
                {
                  title: t("Recipient"),
                  className: "cell-start",
                  render: (_, r) => r.recipientName ?? "-",
                },
                {
                  title: t("ExpiresAt"),
                  width: 110,
                  render: (_, r) => (r.expiresAt ? formatDay(r.expiresAt) : t("NoExpiry")),
                },
                {
                  title: t("State"),
                  width: 100,
                  render: (_, r) => <Tag color={STATE_COLOR[r.state]}>{t(`CardState_${r.state}`)}</Tag>,
                },
                { title: t("Date"), width: 150, render: (_, r) => formatDateTime(r.createdAt) },
              ]}
            />
          </Card>
        </Col>
      )}
      {sellOpen && (
        <SellGiftCardModal
          methods={methods}
          onClose={() => setSellOpen(false)}
          onSold={(card) => {
            setSellOpen(false);
            load();
            setDetailId(card.id);
          }}
        />
      )}
      {detailId && (
        <GiftCardDetailModal
          id={detailId}
          printSettings={printSettings}
          onClose={() => setDetailId(null)}
          onChanged={load}
        />
      )}
    </Row>
  );
}

function GiftSettingsCard({ settings, onSaved }) {
  const t = useTranslations("Rewards");
  const tAlerts = useTranslations("Alerts");
  const locale = useLocale();
  const [months, setMonths] = useState(settings.months);
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    const res = await saveGiftCardSettingsAction({ months: months ?? 0 });
    setBusy(false);
    if (!res.success) return showActionError(res, tAlerts, locale);
    message.success(t("SettingsSaved"));
    onSaved(res.data);
  };
  return (
    <Card size="small" title={t("GiftCardSettings")} className="h-full">
      <div className="mb-1">{t("ValidityMonths")}</div>
      <Space.Compact block>
        <InputNumber
          style={{ width: "100%" }}
          min={0}
          max={120}
          precision={0}
          value={months}
          onChange={setMonths}
          suffix={t("Months")}
        />
        <Button type="primary" icon={<SaveOutlined />} loading={busy} onClick={save}>
          {t("Save")}
        </Button>
      </Space.Compact>
      <div style={{ color: C.muted, fontSize: 12, marginTop: 6 }}>{t("ValidityMonthsHint")}</div>
    </Card>
  );
}

function SellGiftCardModal({ methods, onClose, onSold }) {
  const t = useTranslations("Rewards");
  const tAlerts = useTranslations("Alerts");
  const locale = useLocale();
  const { amount: money } = useCurrency();
  const [form] = Form.useForm();
  const [busy, setBusy] = useState(false);
  const [requestId] = useState(() => crypto.randomUUID());
  const methodId = Form.useWatch("paymentMethodId", form);
  const method = methods.find((m) => m.id === methodId);
  const nm = (m) => (locale === "ar" ? m.arName : m.enName);
  const req = [{ required: true, message: tAlerts("RequiredField") }];

  const save = async () => {
    const v = await form.validateFields();
    setBusy(true);
    const res = await sellGiftCardAction({
      amount: v.amount,
      paymentMethodId: v.paymentMethodId,
      reference: v.reference || null,
      customerId: v.customerId ?? null,
      buyerName: v.buyerName || null,
      recipientName: v.recipientName || null,
      notes: v.notes || null,
      requestId,
    });
    setBusy(false);
    if (!res.success) return showActionError(res, tAlerts, locale);
    message.success(t("GiftCardSold", { code: res.data.code }));
    onSold(res.data);
  };

  return (
    <Modal
      open
      onCancel={onClose}
      onOk={save}
      confirmLoading={busy}
      okText={t("SellGiftCard")}
      title={
        <span>
          <GiftOutlined style={{ marginInlineEnd: 8 }} />
          {t("SellGiftCard")}
        </span>
      }
      width={640}
      centered
      destroyOnHidden
    >
      <div style={{ color: C.muted, marginBottom: 12 }}>{t("SellGiftCardHint")}</div>
      <Form
        form={form}
        layout="vertical"
        autoComplete="off"
        initialValues={{ paymentMethodId: methods.find((m) => m.type === "cash")?.id }}
      >
        <Row gutter={12}>
          <Col xs={24} sm={12}>
            <Form.Item name="amount" label={t("CardValue")} rules={req}>
              <InputNumber style={{ width: "100%" }} min={1} size="large" />
            </Form.Item>
          </Col>
          <Col xs={24} sm={12}>
            <Form.Item name="paymentMethodId" label={t("PaymentMethod")} rules={req}>
              <Select
                size="large"
                options={methods.map((m) => ({ value: m.id, label: nm(m) }))}
              />
            </Form.Item>
          </Col>
          <Col xs={24}>
            <Space wrap className="mb-3">
              {QUICK.map((a) => (
                <Button key={a} onClick={() => form.setFieldValue("amount", a)}>
                  {money(a)}
                </Button>
              ))}
            </Space>
          </Col>
          {method?.requiresReference && (
            <Col xs={24} sm={12}>
              <Form.Item name="reference" label={t("Reference")} rules={req}>
                <Input maxLength={100} autoComplete="off" />
              </Form.Item>
            </Col>
          )}
          <Col xs={24} sm={12}>
            <Form.Item name="customerId" label={t("BuyerCustomer")} tooltip={t("BuyerCustomerHint")}>
              <CustomerSearch />
            </Form.Item>
          </Col>
          <Col xs={24} sm={12}>
            <Form.Item name="buyerName" label={t("Buyer")}>
              <Input maxLength={150} autoComplete="off" />
            </Form.Item>
          </Col>
          <Col xs={24} sm={12}>
            <Form.Item name="recipientName" label={t("Recipient")}>
              <Input maxLength={150} autoComplete="off" />
            </Form.Item>
          </Col>
          <Col xs={24}>
            <Form.Item name="notes" label={t("Notes")}>
              <Input maxLength={255} autoComplete="off" />
            </Form.Item>
          </Col>
        </Row>
      </Form>
    </Modal>
  );
}

function GiftCardDetailModal({ id, printSettings, onClose, onChanged }) {
  const t = useTranslations("Rewards");
  const tAlerts = useTranslations("Alerts");
  const locale = useLocale();
  const can = useCan();
  const { amount: money } = useCurrency();
  const [card, setCard] = useState(null);
  const [printing, setPrinting] = useState(false);
  const paper = printSettings?.paperSize === "58mm" ? "58mm" : "80mm";

  useEffect(() => {
    let alive = true;
    giftCardDetailAction(id).then((res) => {
      if (!alive) return;
      if (!res.success) return showActionError(res, tAlerts, locale);
      setCard(res.data);
    });
    return () => {
      alive = false;
    };
  }, [id, tAlerts, locale]);

  const cancel = async () => {
    const res = await cancelGiftCardAction(id);
    if (!res.success) return showActionError(res, tAlerts, locale);
    message.success(t("GiftCardCancelled"));
    onChanged();
    onClose();
  };

  return (
    <Modal
      open
      onCancel={onClose}
      width={720}
      centered
      destroyOnHidden
      title={
        card ? (
          <span>
            <GiftOutlined style={{ marginInlineEnd: 8 }} />
            {t("GiftCard")} <bdi>{card.code}</bdi>
          </span>
        ) : (
          t("GiftCard")
        )
      }
      footer={
        card && (
          <Space wrap>
            {can("giftCards.cancel") && card.state === "active" && !card.uses.length && (
              <Popconfirm title={t("CancelCardConfirm")} onConfirm={cancel}>
                <Button danger>{t("CancelCard")}</Button>
              </Popconfirm>
            )}
            {card.state === "active" && (
              <Button type="primary" icon={<PrinterOutlined />} onClick={() => setPrinting(true)}>
                {t("PrintCard")}
              </Button>
            )}
          </Space>
        )
      }
    >
      {card && (
        <>
          <Descriptions size="small" bordered column={{ xs: 1, sm: 2 }} className="mb-3">
            <Descriptions.Item label={t("CardCode")}>
              <b>
                <bdi>{card.code}</bdi>
              </b>
            </Descriptions.Item>
            <Descriptions.Item label={t("State")}>
              <Tag color={STATE_COLOR[card.state]}>{t(`CardState_${card.state}`)}</Tag>
            </Descriptions.Item>
            <Descriptions.Item label={t("CardValue")}>
              <bdi>{money(card.amount)}</bdi>
            </Descriptions.Item>
            <Descriptions.Item label={t("Balance")}>
              <b style={{ color: C.primary }}>
                <bdi>{money(card.remaining)}</bdi>
              </b>
            </Descriptions.Item>
            <Descriptions.Item label={t("Buyer")}>{card.buyerName ?? "-"}</Descriptions.Item>
            <Descriptions.Item label={t("Recipient")}>{card.recipientName ?? "-"}</Descriptions.Item>
            <Descriptions.Item label={t("ExpiresAt")}>
              {card.expiresAt ? formatDay(card.expiresAt) : t("NoExpiry")}
            </Descriptions.Item>
            <Descriptions.Item label={t("ReceiptVoucher")}>
              {card.voucher ? (
                <bdi>{formatDocNo("receipt", card.voucher.number, card.voucher.docCode)}</bdi>
              ) : (
                "-"
              )}
            </Descriptions.Item>
          </Descriptions>
          <Table
            rowKey="id"
            size="small"
            dataSource={card.uses}
            pagination={false}
            locale={{ emptyText: t("NoUsesYet") }}
            columns={[
              { title: t("Invoice"), render: (_, u) => <SaleLink sale={u.sale} /> },
              { title: t("Date"), render: (_, u) => formatDateTime(u.createdAt) },
              {
                title: t("Amount"),
                render: (_, u) => (
                  <bdi style={{ color: u.amount < 0 ? C.successText : C.dangerText }}>
                    {u.amount < 0 ? `+${money(-u.amount)}` : `-${money(u.amount)}`}
                  </bdi>
                ),
              },
            ]}
          />
        </>
      )}
      {printing && card && (
        <PrintDocument paperSize={paper} onDone={() => setPrinting(false)}>
          <GiftCardReceipt card={card} paperSize={paper} lang={printSettings?.language ?? "both"} />
        </PrintDocument>
      )}
    </Modal>
  );
}
