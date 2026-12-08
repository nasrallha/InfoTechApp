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
  Segmented,
  Space,
  Switch,
  Table,
  Tag,
} from "antd";
import { DeleteOutlined, EditOutlined, PlusOutlined, UnorderedListOutlined } from "@ant-design/icons";
import { useLocale, useTranslations } from "next-intl";
import { message } from "@/components/common/feedback";
import { showActionError } from "@/components/common/actionError";
import { applyFieldErrors } from "@/lib/form-errors";
import { useCurrency } from "@/components/common/CurrencyProvider";
import { useCan } from "@/components/auth/AuthProvider";
import DayPicker from "@/components/common/DayPicker";
import { formatDateTime, formatDay, today } from "@/lib/dates";
import { C } from "@/lib/theme";
import {
  couponSalesAction,
  deleteCouponAction,
  listCouponsAction,
  saveCouponAction,
  toggleCouponAction,
} from "@/actions/rewards.actions";
import { SaleLink } from "./CashbackTab";

// ============================================================
// كوبونات الخصم: كود بخصم على الفاتورة (نسبة بحد أقصى أو مبلغ)
// بشروط: فترة، أقل فاتورة، عدد استخدام إجمالي ولكل عميل
// ============================================================
export default function CouponsTab() {
  const t = useTranslations("Rewards");
  const tAlerts = useTranslations("Alerts");
  const locale = useLocale();
  const can = useCan();
  const { amount: money } = useCurrency();
  const nm = (c) => (locale === "ar" ? c.arName : c.enName);
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(false);
  const [editing, setEditing] = useState(null);
  const [salesOf, setSalesOf] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    const res = await listCouponsAction();
    setLoading(false);
    if (!res.success) return showActionError(res, tAlerts, locale);
    setRows(res.data);
  }, [tAlerts, locale]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
  }, [load]);

  const toggle = async (r, isActive) => {
    const res = await toggleCouponAction({ id: r.id, isActive });
    if (!res.success) return showActionError(res, tAlerts, locale);
    setRows((prev) => prev.map((x) => (x.id === r.id ? { ...x, isActive } : x)));
  };
  const remove = async (r) => {
    const res = await deleteCouponAction(r.id);
    if (!res.success) return showActionError(res, tAlerts, locale);
    message.success(t("Deleted"));
    load();
  };

  const day = today();
  const stateOf = (r) =>
    !r.isActive
      ? "stopped"
      : day < r.startDate
        ? "upcoming"
        : day > r.endDate
          ? "expired"
          : r.maxUses != null && r.usedCount >= r.maxUses
            ? "usedUp"
            : "running";
  const STATE_COLOR = { running: "green", upcoming: "gold", expired: "red", usedUp: "red", stopped: "default" };

  return (
    <Card
      size="small"
      title={t("Coupons")}
      extra={
        can("coupons.create") && (
          <Button type="primary" icon={<PlusOutlined />} onClick={() => setEditing({})}>
            {t("AddCoupon")}
          </Button>
        )
      }
    >
      <div style={{ color: C.muted, marginBottom: 12 }}>{t("CouponsHint")}</div>
      <Table
        rowKey="id"
        size="small"
        loading={loading}
        dataSource={rows}
        scroll={{ x: 1150 }}
        pagination={{ pageSize: 30, showSizeChanger: false }}
        columns={[
          {
            title: t("CouponCode"),
            width: 130,
            render: (_, r) => (
              <b>
                <bdi>{r.code}</bdi>
              </b>
            ),
          },
          { title: t("Name"), className: "cell-start", render: (_, r) => nm(r) },
          {
            title: t("Discount"),
            width: 150,
            render: (_, r) =>
              r.discountType === "percent" ? (
                <>
                  {r.value}%
                  {r.maxDiscount > 0 && (
                    <div style={{ color: C.muted, fontSize: 12 }}>
                      {t("UpTo", { amount: money(r.maxDiscount) })}
                    </div>
                  )}
                </>
              ) : (
                <bdi>{money(r.value)}</bdi>
              ),
          },
          {
            title: t("MinInvoice"),
            width: 110,
            render: (_, r) => (r.minInvoice ? <bdi>{money(r.minInvoice)}</bdi> : "-"),
          },
          {
            title: t("Period"),
            width: 190,
            render: (_, r) => (
              <>
                <bdi>{formatDay(r.startDate)}</bdi> ← <bdi>{formatDay(r.endDate)}</bdi>
              </>
            ),
          },
          {
            title: t("Uses"),
            width: 120,
            render: (_, r) => (
              <>
                <bdi>
                  {r.usedCount}
                  {r.maxUses != null ? ` / ${r.maxUses}` : ""}
                </bdi>
                {r.perCustomer != null && (
                  <div style={{ color: C.muted, fontSize: 12 }}>
                    {t("PerCustomerN", { n: r.perCustomer })}
                  </div>
                )}
              </>
            ),
          },
          {
            title: t("TotalDiscount"),
            width: 120,
            render: (_, r) => <bdi>{money(r.totalDiscount)}</bdi>,
          },
          {
            title: t("State"),
            width: 110,
            render: (_, r) => (
              <Tag color={STATE_COLOR[stateOf(r)]}>{t(`CouponState_${stateOf(r)}`)}</Tag>
            ),
          },
          {
            title: t("Active"),
            width: 80,
            render: (_, r) => (
              <Switch
                size="small"
                checked={r.isActive}
                disabled={!can("coupons.update")}
                onChange={(v) => toggle(r, v)}
              />
            ),
          },
          {
            title: "",
            width: 130,
            render: (_, r) => (
              <Space size={4}>
                <Button
                  size="small"
                  icon={<UnorderedListOutlined />}
                  title={t("CouponSales")}
                  onClick={() => setSalesOf(r)}
                />
                {can("coupons.update") && (
                  <Button size="small" icon={<EditOutlined />} onClick={() => setEditing(r)} />
                )}
                {can("coupons.delete") && r.usedCount === 0 && (
                  <Popconfirm title={t("DeleteConfirm")} onConfirm={() => remove(r)}>
                    <Button size="small" danger icon={<DeleteOutlined />} />
                  </Popconfirm>
                )}
              </Space>
            ),
          },
        ]}
      />
      {editing && (
        <CouponModal
          coupon={editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            load();
          }}
        />
      )}
      {salesOf && <CouponSalesModal coupon={salesOf} onClose={() => setSalesOf(null)} />}
    </Card>
  );
}

function CouponModal({ coupon, onClose, onSaved }) {
  const t = useTranslations("Rewards");
  const tAlerts = useTranslations("Alerts");
  const locale = useLocale();
  const [form] = Form.useForm();
  const [busy, setBusy] = useState(false);
  const type = Form.useWatch("discountType", form) ?? coupon.discountType ?? "percent";
  const req = [{ required: true, message: tAlerts("RequiredField") }];

  const save = async () => {
    const v = await form.validateFields();
    setBusy(true);
    const res = await saveCouponAction({
      id: coupon.id ?? null,
      code: (v.code ?? "").trim().toUpperCase(),
      arName: v.arName,
      enName: v.enName || v.arName,
      discountType: v.discountType,
      value: v.value,
      maxDiscount: v.discountType === "percent" ? (v.maxDiscount ?? null) : null,
      minInvoice: v.minInvoice ?? null,
      startDate: v.startDate,
      endDate: v.endDate,
      maxUses: v.maxUses ?? null,
      perCustomer: v.perCustomer ?? null,
      isActive: v.isActive ?? true,
      notes: v.notes || null,
    });
    setBusy(false);
    if (!res.success) {
      applyFieldErrors(form, res.fieldErrors, tAlerts);
      return showActionError(res, tAlerts, locale);
    }
    message.success(t("Saved"));
    onSaved(res.data);
  };

  return (
    <Modal
      open
      onCancel={onClose}
      onOk={save}
      confirmLoading={busy}
      okText={t("Save")}
      title={coupon.id ? t("EditCoupon") : t("AddCoupon")}
      width={760}
      centered
      destroyOnHidden
    >
      <Form
        form={form}
        layout="vertical"
        autoComplete="off"
        initialValues={{
          discountType: "percent",
          startDate: today(),
          endDate: today(),
          isActive: true,
          ...coupon,
        }}
      >
        <Row gutter={12}>
          <Col xs={24} sm={8}>
            <Form.Item name="code" label={t("CouponCode")} rules={req} tooltip={t("CouponCodeHint")}>
              <Input maxLength={30} autoComplete="off" style={{ textTransform: "uppercase" }} />
            </Form.Item>
          </Col>
          <Col xs={24} sm={8}>
            <Form.Item name="arName" label={t("ArName")} rules={req}>
              <Input maxLength={150} autoComplete="off" />
            </Form.Item>
          </Col>
          <Col xs={24} sm={8}>
            <Form.Item name="enName" label={t("EnName")}>
              <Input maxLength={150} autoComplete="off" />
            </Form.Item>
          </Col>
          <Col xs={24} sm={8}>
            <Form.Item name="discountType" label={t("DiscountType")}>
              <Segmented
                block
                options={[
                  { value: "percent", label: t("Percent") },
                  { value: "amount", label: t("FixedAmount") },
                ]}
              />
            </Form.Item>
          </Col>
          <Col xs={12} sm={8}>
            <Form.Item name="value" label={t("Value")} rules={req}>
              <InputNumber
                style={{ width: "100%" }}
                min={0.01}
                max={type === "percent" ? 100 : undefined}
                suffix={type === "percent" ? "%" : undefined}
              />
            </Form.Item>
          </Col>
          {type === "percent" && (
            <Col xs={12} sm={8}>
              <Form.Item name="maxDiscount" label={t("MaxDiscount")} tooltip={t("MaxDiscountHint")}>
                <InputNumber style={{ width: "100%" }} min={0} />
              </Form.Item>
            </Col>
          )}
          <Col xs={12} sm={8}>
            <Form.Item name="minInvoice" label={t("MinInvoice")} tooltip={t("CouponMinHint")}>
              <InputNumber style={{ width: "100%" }} min={0} />
            </Form.Item>
          </Col>
          <Col xs={12} sm={8}>
            <Form.Item name="startDate" label={t("StartDate")} rules={req}>
              <DayPicker style={{ width: "100%" }} />
            </Form.Item>
          </Col>
          <Col xs={12} sm={8}>
            <Form.Item name="endDate" label={t("EndDate")} rules={req}>
              <DayPicker style={{ width: "100%" }} />
            </Form.Item>
          </Col>
          <Col xs={12} sm={8}>
            <Form.Item name="maxUses" label={t("MaxUses")} tooltip={t("MaxUsesHint")}>
              <InputNumber style={{ width: "100%" }} min={1} precision={0} />
            </Form.Item>
          </Col>
          <Col xs={12} sm={8}>
            <Form.Item name="perCustomer" label={t("PerCustomer")} tooltip={t("PerCustomerHint")}>
              <InputNumber style={{ width: "100%" }} min={1} precision={0} />
            </Form.Item>
          </Col>
          <Col xs={12} sm={8}>
            <Form.Item name="isActive" label={t("Active")} valuePropName="checked">
              <Switch />
            </Form.Item>
          </Col>
          <Col xs={24}>
            <Form.Item name="notes" label={t("Notes")}>
              <Input maxLength={500} autoComplete="off" />
            </Form.Item>
          </Col>
        </Row>
      </Form>
    </Modal>
  );
}

function CouponSalesModal({ coupon, onClose }) {
  const t = useTranslations("Rewards");
  const tAlerts = useTranslations("Alerts");
  const locale = useLocale();
  const { amount: money } = useCurrency();
  const [rows, setRows] = useState(null);
  useEffect(() => {
    let alive = true;
    couponSalesAction(coupon.id).then((res) => {
      if (!alive) return;
      if (!res.success) return showActionError(res, tAlerts, locale);
      setRows(res.data);
    });
    return () => {
      alive = false;
    };
  }, [coupon.id, tAlerts, locale]);
  return (
    <Modal
      open
      onCancel={onClose}
      footer={null}
      width={760}
      centered
      destroyOnHidden
      title={
        <span>
          {t("CouponSales")}: <bdi>{coupon.code}</bdi>
        </span>
      }
    >
      <Table
        rowKey="id"
        size="small"
        loading={!rows}
        dataSource={rows ?? []}
        scroll={{ x: 640 }}
        pagination={{ pageSize: 20, showSizeChanger: false }}
        columns={[
          { title: t("Invoice"), width: 130, render: (_, r) => <SaleLink sale={r} /> },
          { title: t("Date"), width: 150, render: (_, r) => formatDateTime(r.date) },
          {
            title: t("Customer"),
            className: "cell-start",
            render: (_, r) => (locale === "ar" ? r.customerArName : r.customerEnName) ?? "-",
          },
          { title: t("Discount"), width: 110, render: (_, r) => <bdi>{money(r.discount)}</bdi> },
          { title: t("InvoiceTotal"), width: 120, render: (_, r) => <bdi>{money(r.total)}</bdi> },
        ]}
      />
    </Modal>
  );
}
