"use client";

import { useState } from "react";
import {
  Button,
  Card,
  DatePicker,
  Form,
  Input,
  InputNumber,
  Modal,
  Popconfirm,
  Row,
  Col,
  Select,
  Space,
  Table,
  Tag,
} from "antd";
import { DeleteOutlined, EditOutlined, PlusOutlined } from "@ant-design/icons";
import dayjs from "dayjs";
import { useLocale, useTranslations } from "next-intl";
import { usePathname, useRouter } from "@/i18n/routing";
import {
  deleteMovementAction,
  saveMovementAction,
} from "@/actions/employee.actions";
import { message } from "@/components/common/feedback";
import ClientOnly from "@/components/common/ClientOnly";
import "@/components/common/FormModal.css";
import { showActionError } from "@/components/common/actionError";
import { useCan } from "@/components/auth/AuthProvider";
import DayPicker from "@/components/common/DayPicker";
import { formatDay, today } from "@/lib/dates";
import "@/components/reports/report.css";

const money = (v) =>
  Number(v || 0).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

const TYPE_COLORS = {
  advance: "orange",
  partial: "cyan",
  deduction: "red",
  overtime: "green",
  bonus: "blue",
  absence: "purple",
};

// حركات الموظفين الشهرية: سلف / خصومات / إضافي / مكافآت / غياب
export default function MovementsView({ movements, employees, options, filters }) {
  const [form] = Form.useForm();
  const [editing, setEditing] = useState(null);
  const [saving, setSaving] = useState(false);
  const [type, setType] = useState("advance");
  const locale = useLocale();
  const t = useTranslations("Employees");
  const tAlerts = useTranslations("Alerts");
  const can = useCan();
  const router = useRouter();
  const pathname = usePathname();
  const nm = (x) => (x ? (locale === "ar" ? x.arName : x.enName) : "-");
  const methodLabel = (m) =>
    `${nm(m)} (${m?.type === "cash" ? t("Cash") : m?.type === "transfer" ? t("Transfer") : t("Network")})`;

  const applyFilters = (patch) => {
    const next = { ...filters, ...patch };
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(next)) if (v) qs.set(k, v);
    router.push(qs.size ? `${pathname}?${qs}` : pathname);
  };

  const open = (row) => {
    setEditing(row ?? {});
    setType(row?.type ?? "advance");
    form.setFieldsValue(
      row
        ? {
            employeeId: row.employeeId,
            type: row.type,
            month: row.month,
            date: row.day,
            amount: row.amount,
            days: row.days ?? undefined,
            reason: row.reason ?? "",
            paymentMethodId: row.voucher?.paymentMethodId ?? options.methods[0]?.id,
          }
        : {
            employeeId: undefined,
            type: "advance",
            month: filters.month,
            date: today(),
            amount: undefined,
            days: undefined,
            reason: "",
            paymentMethodId: options.methods[0]?.id,
          },
    );
  };

  const save = async (values) => {
    setSaving(true);
    const res = await saveMovementAction({
      ...values,
      ...(editing?.id ? { id: editing.id } : { requestId: crypto.randomUUID() }),
    });
    setSaving(false);
    if (!res.success) {
      if (res.fieldErrors) {
        form.setFields(
          Object.entries(res.fieldErrors).map(([name, code]) => ({
            name,
            errors: [tAlerts(code)],
          })),
        );
      }
      return showActionError(res, tAlerts, locale);
    }
    message.success(t("Saved"));
    router.refresh();
    setEditing(null);
  };

  const remove = async (id) => {
    const res = await deleteMovementAction(id);
    if (!res.success) return showActionError(res, tAlerts, locale);
    message.success(t("Deleted"));
    router.refresh();
  };

  const columns = [
    { title: "#", key: "rowNo", width: 48, align: "center", render: (_, __, i) => i + 1 },
    { title: t("Name"), key: "emp", render: (_, r) => r.employee?.name },
    {
      title: t("MovementType"),
      key: "type",
      width: 130,
      render: (_, r) => <Tag color={TYPE_COLORS[r.type]}>{t(`types.${r.type}`)}</Tag>,
    },
    { title: t("Month"), dataIndex: "month", width: 100 },
    { title: t("Date"), key: "day", width: 110, render: (_, r) => formatDay(r.day) },
    {
      title: t("Amount"),
      key: "amount",
      width: 130,
      align: "end",
      render: (_, r) => (
        <b>
          {money(r.amount)}
          {r.type === "absence" && r.days != null ? ` (${r.days} ${t("Days")})` : ""}
        </b>
      ),
    },
    { title: t("Reason"), key: "reason", render: (_, r) => r.reason || "-" },
    {
      title: t("VoucherNo"),
      key: "voucher",
      width: 130,
      render: (_, r) => r.voucher?.docCode || "-",
    },
    {
      title: "",
      key: "actions",
      width: 90,
      render: (_, r) =>
        r.locked ? (
          <Tag title={t("LockedHint")}>{t("Locked")}</Tag>
        ) : (
          <Space size={2}>
            {can("employees.movementUpdate") && (
              <Button size="small" type="text" icon={<EditOutlined />} onClick={() => open(r)} />
            )}
            {can("employees.movementDelete") && (
              <Popconfirm title={t("DeleteConfirm")} onConfirm={() => remove(r.id)}>
                <Button size="small" type="text" danger icon={<DeleteOutlined />} />
              </Popconfirm>
            )}
          </Space>
        ),
    },
  ];

  return (
    <div>
      <div className="report-head flex flex-wrap justify-between items-center gap-2">
        <h1 className="font-bold">{t("MovementsTitle")}</h1>
        {can("employees.movements") && (
          <Button type="primary" icon={<PlusOutlined />} onClick={() => open(null)}>
            {t("NewMovement")}
          </Button>
        )}
      </div>
      <Card size="small" className="mb-2 report-filters">
        <Space wrap size={[8, 8]}>
          <DatePicker
            picker="month"
            format="MM/YYYY"
            allowClear={false}
            value={dayjs(`${filters.month}-01`)}
            onChange={(d) => d && applyFilters({ month: d.format("YYYY-MM") })}
            style={{ width: 150, maxWidth: "100%" }}
          />
          <Select
            allowClear
            showSearch
            optionFilterProp="label"
            placeholder={t("AllEmployees")}
            style={{ width: 240, maxWidth: "100%" }}
            value={filters.employeeId ? Number(filters.employeeId) : undefined}
            onChange={(v) => applyFilters({ employeeId: v ? String(v) : "" })}
            options={employees.map((e) => ({ value: e.id, label: e.name }))}
          />
        </Space>
      </Card>
      <Card size="small">
        <Table
          size="small"
          bordered
          rowKey="id"
          columns={columns}
          dataSource={movements}
          pagination={{ pageSize: 50, showSizeChanger: false }}
          scroll={{ x: 1000 }}
        />
      </Card>

      {/* النافذة في المتصفح بس (forceRender من غير hydration error) */}
      <ClientOnly>
      <Modal
        open={Boolean(editing)}
        onCancel={() => setEditing(null)}
        footer={null}
        forceRender
        width={640}
        className="compact-modal"
        title={editing?.id ? t("EditMovement") : t("NewMovement")}
      >
        <Form form={form} layout="vertical" className="compact-modal-form" onFinish={save}>
          <Form.Item
            name="employeeId"
            label={t("Name")}
            rules={[{ required: true, message: tAlerts("RequiredField") }]}
          >
            <Select
              showSearch
              allowClear
              placeholder={t("SelectEmployee")}
              optionFilterProp="label"
              options={employees.map((e) => ({ value: e.id, label: e.name }))}
            />
          </Form.Item>
          <Row gutter={[12, 0]}>
            <Col xs={24} sm={12}>
              <Form.Item
                name="type"
                label={t("MovementType")}
                rules={[{ required: true, message: tAlerts("RequiredField") }]}
              >
                <Select
                  onChange={setType}
                  options={Object.keys(TYPE_COLORS).map((k) => ({
                    value: k,
                    label: t(`types.${k}`),
                  }))}
                />
              </Form.Item>
            </Col>
            <Col xs={24} sm={12}>
              <Form.Item
                name="month"
                label={t("Month")}
                getValueProps={(v) => ({ value: v ? dayjs(`${v}-01`) : null })}
                normalize={(d) => (d ? d.format("YYYY-MM") : undefined)}
                rules={[{ required: true, message: tAlerts("RequiredField") }]}
              >
                <DatePicker picker="month" format="MM/YYYY" allowClear={false} style={{ width: "100%" }} />
              </Form.Item>
            </Col>
            <Col xs={24} sm={12}>
              {type === "absence" ? (
                <Form.Item
                  name="days"
                  label={t("AbsenceDays")}
                  extra={t("AbsenceHint")}
                  rules={[{ required: true, message: tAlerts("RequiredField") }]}
                >
                  <InputNumber min={0.5} step={0.5} max={31} style={{ width: "100%" }} />
                </Form.Item>
              ) : (
                <Form.Item
                  name="amount"
                  label={t("Amount")}
                  rules={[{ required: true, message: tAlerts("RequiredField") }]}
                >
                  <InputNumber min={0.01} style={{ width: "100%" }} />
                </Form.Item>
              )}
            </Col>
            <Col xs={24} sm={12}>
              <Form.Item name="date" label={t("Date")}>
                <DayPicker max={today()} />
              </Form.Item>
            </Col>
          </Row>
          {(type === "advance" || type === "partial") && (
            <Form.Item
              name="paymentMethodId"
              label={t("CashOrNetwork")}
              extra={type === "advance" ? t("AdvanceHint") : t("PartialHint")}
              rules={[{ required: true, message: tAlerts("RequiredField") }]}
            >
              <Select
                options={options.methods.map((m) => ({ value: m.id, label: methodLabel(m) }))}
              />
            </Form.Item>
          )}
          <Form.Item name="reason" label={t("Reason")}>
            <Input maxLength={500} />
          </Form.Item>
          <Button type="primary" htmlType="submit" loading={saving} block>
            {t("Save")}
          </Button>
        </Form>
      </Modal>
      </ClientOnly>
    </div>
  );
}
