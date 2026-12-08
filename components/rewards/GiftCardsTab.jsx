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
  Segmented,
  Select,
  Space,
  Statistic,
  Table,
  Tag,
} from "antd";
import {
  GiftOutlined,
  PlusOutlined,
  PrinterOutlined,
  SaveOutlined,
  SearchOutlined,
  SettingOutlined,
} from "@ant-design/icons";
import { useLocale, useTranslations } from "next-intl";
import { message } from "@/components/common/feedback";
import { showActionError } from "@/components/common/actionError";
import { useCurrency } from "@/components/common/CurrencyProvider";
import { useCan } from "@/components/auth/AuthProvider";
import PrintDocument from "@/components/printing/PrintDocument";
import { formatDateTime, formatDay, today } from "@/lib/dates";
import { giftCardExpiry } from "@/lib/gift-cards";
import DayPicker from "@/components/common/DayPicker";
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
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [detailId, setDetailId] = useState(null);

  // قيمة (مش الدالة نفسها) في الـ dependencies عشان التحميل مايتكررش مع كل رسم
  const canView = can("giftCards.view");
  const load = useCallback(async () => {
    if (!canView) return;
    setLoading(true);
    const res = await listGiftCardsAction(query);
    setLoading(false);
    if (!res.success) return showActionError(res, tAlerts, locale);
    setData(res.data);
  }, [query, tAlerts, locale, canView]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
  }, [load]);

  const search = () => setQuery((p) => ({ ...p, q: q.trim(), page: 1 }));
  // الصلاحية الحالية (للعرض جنب زرار الإعدادات)
  const validityText =
    settings.validity > 0
      ? `${settings.validity} ${t(settings.unit === "day" ? "Days" : "Months")}`
      : t("NoExpiry");
  const tile = (title, value, color) => (
    <Col xs={12} md={6}>
      <Statistic title={title} value={value} styles={color ? { content: { color } } : undefined} />
    </Col>
  );

  return (
    <>
      <Card
        size="small"
        title={
          <span>
            <GiftOutlined style={{ marginInlineEnd: 8 }} />
            {t("GiftCards")}
          </span>
        }
        extra={
          <Space wrap>
            {can("giftCards.manage") && (
              <Button icon={<SettingOutlined />} onClick={() => setSettingsOpen(true)}>
                {t("ValidityPeriod")}: {validityText}
              </Button>
            )}
            {can("giftCards.sell") && (
              <Button type="primary" icon={<PlusOutlined />} onClick={() => setSellOpen(true)}>
                {t("SellGiftCard")}
              </Button>
            )}
          </Space>
        }
      >
        {canView ? (
          <>
            {/* أرقام القائمة الحالية (حسب البحث والحالة) */}
            <Row gutter={[12, 12]} className="mb-3">
              {tile(t("CardsCount"), data?.total ?? 0)}
              {tile(t("CardValue"), money(data?.sums.amount ?? 0))}
              {tile(t("UsedAmount"), money((data?.sums.amount ?? 0) - (data?.sums.remaining ?? 0)), C.dangerText)}
              {tile(t("OpenBalance"), money(data?.sums.remaining ?? 0), C.primary)}
            </Row>
            <div
              className="cp-filters"
              style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: 12 }}
            >
              <Input
                allowClear
                autoComplete="off"
                style={{ maxWidth: 300 }}
                prefix={<SearchOutlined />}
                placeholder={t("SearchGiftCard")}
                value={q}
                onChange={(e) => setQ(e.target.value)}
                onPressEnter={search}
              />
              <Button icon={<SearchOutlined />} onClick={search}>
                {t("Search")}
              </Button>
              <Segmented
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
              scroll={{ x: 1000 }}
              onRow={(r) => ({ onClick: () => setDetailId(r.id), style: { cursor: "pointer" } })}
              pagination={{
                current: query.page,
                pageSize: data?.pageSize ?? 50,
                total: data?.total ?? 0,
                showSizeChanger: false,
                hideOnSinglePage: true,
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
                  title: t("UsedAmount"),
                  width: 110,
                  render: (_, r) => <bdi>{money(r.amount - r.remaining)}</bdi>,
                },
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
                  render: (_, r) => (
                    <Tag color={STATE_COLOR[r.state]}>{t(`CardState_${r.state}`)}</Tag>
                  ),
                },
                { title: t("SoldAt"), width: 150, render: (_, r) => formatDateTime(r.createdAt) },
              ]}
            />
          </>
        ) : (
          <div style={{ color: C.muted }}>{t("SellGiftCardHint")}</div>
        )}
      </Card>
      {settingsOpen && (
        <GiftSettingsModal
          settings={settings}
          onClose={() => setSettingsOpen(false)}
          onSaved={(s) => {
            setSettingsOpen(false);
            onSettings(s);
          }}
        />
      )}
      {sellOpen && (
        <SellGiftCardModal
          methods={methods}
          settings={settings}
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
    </>
  );
}

// الإعدادات: مدة صلاحية الكرت (أيام أو شهور، 0 = مابينتهيش)
function GiftSettingsModal({ settings, onClose, onSaved }) {
  const t = useTranslations("Rewards");
  const tAlerts = useTranslations("Alerts");
  const locale = useLocale();
  const [validity, setValidity] = useState(settings.validity);
  const [unit, setUnit] = useState(settings.unit);
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    const res = await saveGiftCardSettingsAction({ validity: validity ?? 0, unit });
    setBusy(false);
    if (!res.success) return showActionError(res, tAlerts, locale);
    message.success(t("SettingsSaved"));
    onSaved(res.data);
  };
  return (
    <Modal
      open
      centered
      width={420}
      title={t("GiftCardSettings")}
      onCancel={onClose}
      onOk={save}
      okText={t("Save")}
      okButtonProps={{ icon: <SaveOutlined /> }}
      confirmLoading={busy}
      destroyOnHidden
    >
      <div className="mb-1">{t("ValidityPeriod")}</div>
      <Space.Compact block>
        <InputNumber
          style={{ width: "100%" }}
          min={0}
          max={unit === "day" ? 3650 : 120}
          precision={0}
          value={validity}
          onChange={setValidity}
        />
        <Select
          style={{ width: 120 }}
          value={unit}
          onChange={setUnit}
          options={[
            { value: "day", label: t("Days") },
            { value: "month", label: t("Months") },
          ]}
        />
      </Space.Compact>
      <div style={{ color: C.muted, fontSize: 12, marginTop: 6 }}>{t("ValidityHint")}</div>
    </Modal>
  );
}

function SellGiftCardModal({ methods, settings, onClose, onSold }) {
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
      // فاضي = مابينتهيش
      expiresAt: v.expiresAt ?? null,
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
        initialValues={{
          paymentMethodId: methods.find((m) => m.type === "cash")?.id,
          // الانتهاء الافتراضي من الإعدادات (ينفع يتغير للكرت ده)
          expiresAt: giftCardExpiry(settings),
        }}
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
          <Col xs={24} sm={12}>
            <Form.Item name="expiresAt" label={t("ExpiresAt")} tooltip={t("ExpiryEmptyHint")}>
              <DayPicker allowClear min={today()} placeholder={t("NoExpiry")} />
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
