"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Button,
  Col,
  Form,
  Input,
  InputNumber,
  Modal,
  Popconfirm,
  Row,
  Select,
  Space,
  Table,
  Tag,
  Tooltip,
} from "antd";
import {
  CalendarOutlined,
  PauseCircleOutlined,
  PlayCircleOutlined,
  UserOutlined,
} from "@ant-design/icons";
import { useLocale, useTranslations } from "next-intl";
import SearchBox from "@/components/common/SearchBox";
import StatusFilters from "@/components/common/StatusFilters";
import { message } from "@/components/common/feedback";
import { showActionError } from "@/components/common/actionError";
import { useCan } from "@/components/auth/AuthProvider";
import { Link } from "@/i18n/routing";
import { formatDay } from "@/lib/dates";
import { saleDocNo } from "@/lib/doc-number";
import { C } from "@/lib/theme";
import {
  listSubscriptionsAction,
  subscriptionAction,
} from "@/actions/meal-plan.actions";

// لون كل حالة (فلتر الحالة + العلامة في الجدول)
export const STATE_COLORS = {
  all: C.info,
  active: C.success,
  expiring: C.warning,
  low: C.warning,
  frozen: C.info,
  expired: C.danger,
  finished: C.muted,
  upcoming: C.primary,
  cancelled: C.subtle,
};
export const STATE_TAGS = {
  active: "green",
  frozen: "blue",
  expired: "red",
  finished: "default",
  upcoming: "purple",
  cancelled: "default",
};
const FILTERS = ["active", "expiring", "low", "frozen", "expired", "finished", "upcoming", "cancelled", "all"];

// ============================================================
// المشتركين (وحدة mealPlans): الاشتراكات بحالتها ورصيدها
// - قرب الانتهاء (خلال كام يوم) / رصيد قليل / مجمّد / منتهي ...
// - تجميد (السفر) / فك التجميد (النهاية تتمد) / تمديد بأيام
// ============================================================
export default function SubscriptionsTab({ plans, onProfile }) {
  const t = useTranslations("MealPlans");
  const tAlerts = useTranslations("Alerts");
  const locale = useLocale();
  const can = useCan();
  const nm = (x) => (x ? (locale === "ar" ? x.arName : x.enName) : "");
  const canAct = can("mealPlans.subscriptions");
  const [filter, setFilter] = useState("active");
  const [text, setText] = useState("");
  const [q, setQ] = useState("");
  const [planId, setPlanId] = useState(null);
  const [days, setDays] = useState(7);
  const [low, setLow] = useState(3);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [extending, setExtending] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    const res = await listSubscriptionsAction({ q, status: filter, planId, days, low });
    setLoading(false);
    if (!res.success) return showActionError(res, tAlerts, locale);
    setData(res.data);
  }, [q, filter, planId, days, low, tAlerts, locale]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
  }, [load]);

  const act = async (payload) => {
    const res = await subscriptionAction(payload);
    if (!res.success) return showActionError(res, tAlerts, locale);
    message.success(t(`Done_${payload.action}`));
    setExtending(null);
    load();
  };

  const columns = [
    {
      title: t("Customer"),
      render: (_, r) => (
        <>
          <a onClick={() => onProfile(r.customer.id)}>
            <bdi>{r.customer.code}</bdi> - {nm(r.customer)}
          </a>
          {r.customer.phone && (
            <div style={{ color: C.muted, fontSize: 12 }}>
              <bdi>{r.customer.phone}</bdi>
            </div>
          )}
        </>
      ),
    },
    { title: t("Plan"), width: 160, render: (_, r) => nm(r.plan) },
    {
      title: t("Period"),
      width: 190,
      render: (_, r) => (
        <>
          <bdi>{formatDay(r.startDate)}</bdi> ← <bdi>{formatDay(r.endDate)}</bdi>
          {r.lastDay && r.lastDay !== r.endDate && (
            <div style={{ color: C.muted, fontSize: 12 }}>
              {t("GraceUntil", { day: formatDay(r.lastDay) })}
            </div>
          )}
          {r.state === "active" && r.daysLeft != null && (
            <div style={{ color: r.daysLeft <= days ? C.warning : C.muted, fontSize: 12 }}>
              {t("DaysLeftN", { n: r.daysLeft })}
            </div>
          )}
        </>
      ),
    },
    {
      title: t("Balance"),
      render: (_, r) => (
        <>
          <b>
            <bdi>
              {r.remaining} / {r.total}
            </bdi>
          </b>
          <div>
            {r.balances.map((b) => (
              <span key={b.id} className="cp-chip" style={{ marginInlineEnd: 4 }}>
                {nm(b)}: <bdi>{b.qty - b.used}</bdi>
              </span>
            ))}
          </div>
        </>
      ),
    },
    {
      title: t("Status"),
      width: 110,
      render: (_, r) => (
        <Tag color={STATE_TAGS[r.state]}>{t(`State_${r.state}`)}</Tag>
      ),
    },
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
      title: "",
      width: 220,
      render: (_, r) => (
        <Space wrap size={4}>
          <Tooltip title={t("Profile")}>
            <Button size="small" icon={<UserOutlined />} onClick={() => onProfile(r.customer.id)} />
          </Tooltip>
          {canAct && r.state === "active" && (
            <Popconfirm title={t("FreezeConfirm")} onConfirm={() => act({ id: r.id, action: "freeze" })}>
              <Button size="small" icon={<PauseCircleOutlined />}>
                {t("Freeze")}
              </Button>
            </Popconfirm>
          )}
          {canAct && r.state === "frozen" && (
            <Popconfirm title={t("UnfreezeConfirm")} onConfirm={() => act({ id: r.id, action: "unfreeze" })}>
              <Button size="small" icon={<PlayCircleOutlined />}>
                {t("Unfreeze")}
              </Button>
            </Popconfirm>
          )}
          {canAct && r.state !== "cancelled" && r.state !== "finished" && (
            <Button size="small" icon={<CalendarOutlined />} onClick={() => setExtending(r)}>
              {t("Extend")}
            </Button>
          )}
        </Space>
      ),
    },
  ];

  return (
    <>
      <StatusFilters
        className="mb-3"
        value={filter}
        onChange={setFilter}
        options={FILTERS.map((f) => ({
          value: f,
          label: t(`Filter_${f}`),
          color: STATE_COLORS[f],
          count: data?.counts?.[f],
        }))}
      />
      <div className="cp-filters" style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: 12 }}>
        <SearchBox
          width={300}
          value={text}
          onChange={setText}
          onSearch={(v) => setQ(v.trim())}
          placeholder={t("SearchCustomer")}
        />
        <Select
          allowClear
          style={{ minWidth: 180 }}
          placeholder={t("AllPlans")}
          value={planId ?? undefined}
          onChange={(v) => setPlanId(v ?? null)}
          options={plans.map((p) => ({ value: p.id, label: nm(p) }))}
        />
        {filter === "expiring" && (
          <Space.Compact>
            <InputNumber min={1} max={365} value={days} onChange={(v) => setDays(v || 7)} />
            <Button disabled>{t("Days")}</Button>
          </Space.Compact>
        )}
        {filter === "low" && (
          <Space.Compact>
            <Button disabled>{t("RemainingAtMost")}</Button>
            <InputNumber min={0} max={1000} value={low} onChange={(v) => setLow(v ?? 3)} />
          </Space.Compact>
        )}
      </div>
      <Table
        rowKey="id"
        size="small"
        loading={loading}
        columns={columns}
        dataSource={data?.rows ?? []}
        scroll={{ x: 1100 }}
        pagination={{ pageSize: 50, showSizeChanger: false }}
      />
      {extending && (
        <ExtendModal
          sub={extending}
          onClose={() => setExtending(null)}
          onSave={(v) => act({ id: extending.id, action: "extend", ...v })}
        />
      )}
    </>
  );
}

// تمديد الاشتراك بأيام (+ ملاحظة)
function ExtendModal({ sub, onClose, onSave }) {
  const t = useTranslations("MealPlans");
  const locale = useLocale();
  const nm = (x) => (x ? (locale === "ar" ? x.arName : x.enName) : "");
  const [form] = Form.useForm();
  const [busy, setBusy] = useState(false);
  const run = async () => {
    const v = await form.validateFields();
    setBusy(true);
    await onSave({ days: v.days, note: v.note || null });
    setBusy(false);
  };
  return (
    <Modal
      open
      title={`${t("Extend")} — ${nm(sub.customer)}`}
      okText={t("Extend")}
      confirmLoading={busy}
      onCancel={onClose}
      onOk={run}
    >
      <p style={{ color: C.muted }}>
        {nm(sub.plan)} · {t("EndsOn", { day: formatDay(sub.endDate) })}
      </p>
      <Form form={form} layout="vertical" autoComplete="off">
        <Row gutter={12}>
          <Col xs={24} sm={8}>
            <Form.Item name="days" label={t("Days")} rules={[{ required: true, message: t("Required") }]}>
              <InputNumber min={1} max={365} precision={0} style={{ width: "100%" }} />
            </Form.Item>
          </Col>
          <Col xs={24} sm={16}>
            <Form.Item name="note" label={t("Note")}>
              <Input maxLength={500} autoComplete="off" />
            </Form.Item>
          </Col>
        </Row>
      </Form>
    </Modal>
  );
}
