"use client";

import { useMemo, useState } from "react";
import {
  Button,
  Card,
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
import { useLocale, useTranslations } from "next-intl";
import { usePathname, useRouter } from "@/i18n/routing";
import {
  createExpenseAction,
  deleteExpenseAction,
  updateExpenseAction,
} from "@/actions/account.actions";
import { message } from "@/components/common/feedback";
import ClientOnly from "@/components/common/ClientOnly";
import "@/components/common/FormModal.css";
import { showActionError } from "@/components/common/actionError";
import { useCan } from "@/components/auth/AuthProvider";
import DayPicker from "@/components/common/DayPicker";
import ExportButtons from "@/components/reports/ExportButtons";
import { KpiRow } from "@/components/reports/ReportParts";
import { formatDay, today } from "@/lib/dates";
import { C } from "@/lib/theme";
import "@/components/reports/report.css";

const money = (v) =>
  Number(v || 0).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

// ============================================================
// المصروفات: إدخال (بند + مبلغ + تاريخ + سبب + كاش/شبكة، بدون ضريبة)
// + تقرير الفترة بالإجماليات حسب البند وطريقة الدفع + تصدير/طباعة
// ============================================================
export default function ExpensesView({ data, options, filters }) {
  const [form] = Form.useForm();
  const [editing, setEditing] = useState(null); // null | {} | row
  const [saving, setSaving] = useState(false);
  const locale = useLocale();
  const t = useTranslations("Expenses");
  const tAccounts = useTranslations("Accounts");
  const tReports = useTranslations("Reports");
  const tButtons = useTranslations("Buttons");
  const tAlerts = useTranslations("Alerts");
  const can = useCan();
  const router = useRouter();
  const pathname = usePathname();
  const nm = (x) => (x ? (locale === "ar" ? x.arName : x.enName) : "-");
  const un = (x) => (x ? (locale === "ar" ? x.arFullname : x.enFullname) : "-");

  const methodLabel = (m) =>
    `${nm(m)} (${m?.type === "cash" ? t("Cash") : t("Network")})`;

  const applyFilters = (patch) => {
    const next = { ...filters, ...patch };
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(next)) if (v) qs.set(k, v);
    router.push(qs.size ? `${pathname}?${qs}` : pathname);
  };

  const open = (row) => {
    setEditing(row ?? {});
    form.setFieldsValue(
      row
        ? {
            expenseCategoryId: row.expenseCategoryId,
            amount: row.amount,
            date: row.day,
            reason: row.notes ?? "",
            paymentMethodId: row.paymentMethodId,
          }
        : {
            expenseCategoryId: undefined,
            amount: undefined,
            date: today(),
            reason: "",
            paymentMethodId: options.methods[0]?.id,
          },
    );
  };

  const save = async (values) => {
    setSaving(true);
    const res = editing?.id
      ? await updateExpenseAction({ ...values, id: editing.id })
      : await createExpenseAction({ ...values, requestId: crypto.randomUUID() });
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
    setEditing(null);
  };

  const remove = async (id) => {
    const res = await deleteExpenseAction(id);
    if (!res.success) return showActionError(res, tAlerts, locale);
    message.success(t("Deleted"));
  };

  const build = () => ({
    title: t("Title"),
    fileName: t("Title"),
    info: [
      [tReports("Period"), `${formatDay(filters.from)} - ${formatDay(filters.to)}`],
      filters.categoryId && [
        t("Category"),
        nm(options.categories.find((c) => c.id === Number(filters.categoryId))),
      ],
      filters.methodId && [
        tAccounts("PaymentMethod"),
        methodLabel(options.methods.find((m) => m.id === Number(filters.methodId))),
      ],
    ].filter(Boolean),
    summary: [
      [t("TotalExpenses"), money(data.total), true],
      ...data.byMethod.map((g) => [methodLabel(g.method), money(g.total)]),
    ],
    columns: [
      { title: tAccounts("Date"), key: "day" },
      { title: t("Category"), key: "category" },
      { title: t("Reason"), key: "reason" },
      { title: tAccounts("PaymentMethod"), key: "method" },
      { title: tAccounts("Amount"), key: "amount", type: "money" },
    ],
    rows: data.rows.map((r) => ({
      id: r.id,
      day: formatDay(r.day),
      category: nm(r.expenseCategory),
      reason: r.notes ?? "",
      method: methodLabel(r.paymentMethod),
      amount: r.amount,
    })),
    totals: { amount: data.total },
    sections: [
      {
        title: t("ByCategory"),
        columns: [
          { title: t("Category"), key: "name" },
          { title: t("Count"), key: "count", type: "qty" },
          { title: tAccounts("Amount"), key: "total", type: "money" },
        ],
        rows: data.byCategory.map((g) => ({
          id: g.category?.id ?? nm(g.category),
          name: nm(g.category),
          count: g.count,
          total: g.total,
        })),
        totals: { total: data.total },
      },
    ],
  });

  const columns = [
    { title: "#", key: "rowNo", width: 48, align: "center", render: (_, __, i) => i + 1 },
    {
      title: tAccounts("Date"),
      key: "day",
      width: 110,
      render: (_, r) => formatDay(r.day),
    },
    { title: t("Category"), key: "cat", render: (_, r) => nm(r.expenseCategory) },
    { title: t("Reason"), key: "reason", render: (_, r) => r.notes || "-" },
    {
      title: tAccounts("PaymentMethod"),
      key: "method",
      width: 170,
      render: (_, r) => (
        <Tag color={r.paymentMethod?.type === "cash" ? "green" : "blue"}>
          {methodLabel(r.paymentMethod)}
        </Tag>
      ),
    },
    {
      title: tAccounts("Amount"),
      key: "amount",
      width: 130,
      align: "end",
      render: (_, r) => <b>{money(r.amount)}</b>,
    },
    { title: tAccounts("CreatedBy"), key: "by", width: 140, render: (_, r) => un(r.createdBy) },
    {
      title: "",
      key: "actions",
      width: 96,
      render: (_, r) =>
        r.payrollLinked ? (
          <Tag>{t("PayrollLinked")}</Tag>
        ) : (
          <Space size={2}>
            {can("expenses.update") && (
              <Button size="small" type="text" icon={<EditOutlined />} onClick={() => open(r)} />
            )}
            {can("expenses.delete") && (
              <Popconfirm title={t("DeleteConfirm")} onConfirm={() => remove(r.id)}>
                <Button size="small" type="text" danger icon={<DeleteOutlined />} />
              </Popconfirm>
            )}
          </Space>
        ),
    },
  ];

  const cashTotal = useMemo(
    () =>
      data.byMethod
        .filter((g) => g.method?.type === "cash")
        .reduce((s, g) => s + g.total, 0),
    [data.byMethod],
  );
  const networkTotal = data.total - cashTotal;

  return (
    <div>
      <div className="report-head flex flex-wrap justify-between items-center gap-2">
        <h1 className="font-bold">{t("Title")}</h1>
        <Space wrap>
          <ExportButtons build={build} />
          {can("expenses.create") && (
            <Button type="primary" icon={<PlusOutlined />} onClick={() => open(null)}>
              {t("New")}
            </Button>
          )}
        </Space>
      </div>

      <Card size="small" className="mb-2 report-filters">
        <Space wrap size={[8, 8]}>
          <span>{tReports("Period")}:</span>
          <DayPicker
            value={filters.from}
            onChange={(v) => v && applyFilters({ from: v })}
            style={{ width: 150, maxWidth: "100%" }}
          />
          <DayPicker
            value={filters.to}
            onChange={(v) => v && applyFilters({ to: v })}
            style={{ width: 150, maxWidth: "100%" }}
          />
          <Select
            allowClear
            showSearch
            optionFilterProp="label"
            placeholder={t("AllCategories")}
            style={{ width: 220, maxWidth: "100%" }}
            value={filters.categoryId ? Number(filters.categoryId) : undefined}
            onChange={(v) => applyFilters({ categoryId: v ? String(v) : "" })}
            options={options.categories.map((c) => ({ value: c.id, label: nm(c) }))}
          />
          <Select
            allowClear
            placeholder={t("AllMethods")}
            style={{ width: 220, maxWidth: "100%" }}
            value={filters.methodId ? Number(filters.methodId) : undefined}
            onChange={(v) => applyFilters({ methodId: v ? String(v) : "" })}
            options={options.methods.map((m) => ({ value: m.id, label: methodLabel(m) }))}
          />
          <Button onClick={() => router.push(pathname)}>
            {tButtons("Reset")}
          </Button>
        </Space>
      </Card>

      <KpiRow
        items={[
          { title: t("TotalExpenses"), value: money(data.total), color: C.navy, strong: true },
          { title: t("Cash"), value: money(cashTotal), color: C.successText },
          { title: t("Network"), value: money(networkTotal), color: C.infoText },
          { title: t("Count"), value: data.count ?? data.rows.length, color: C.purple },
        ]}
      />

      <div className="report-grid">
        <Card size="small" title={t("ByCategory")}>
          <Table
            size="small"
            bordered
            rowKey={(g) => g.category?.id ?? nm(g.category)}
            pagination={false}
            dataSource={data.byCategory}
            scroll={{ x: 360 }}
            columns={[
              { title: t("Category"), key: "n", render: (_, g) => nm(g.category) },
              { title: t("Count"), dataIndex: "count", align: "center", width: 80 },
              {
                title: tAccounts("Amount"),
                key: "t",
                align: "end",
                width: 140,
                render: (_, g) => <b>{money(g.total)}</b>,
              },
            ]}
          />
        </Card>
        <Card size="small" title={t("ByMethod")}>
          <Table
            size="small"
            bordered
            rowKey={(g) => g.method?.id ?? methodLabel(g.method)}
            pagination={false}
            dataSource={data.byMethod}
            scroll={{ x: 360 }}
            columns={[
              { title: tAccounts("PaymentMethod"), key: "n", render: (_, g) => methodLabel(g.method) },
              { title: t("Count"), dataIndex: "count", align: "center", width: 80 },
              {
                title: tAccounts("Amount"),
                key: "t",
                align: "end",
                width: 140,
                render: (_, g) => <b>{money(g.total)}</b>,
              },
            ]}
          />
        </Card>
      </div>

      <Card size="small" title={t("List")}>
        <Table
          size="small"
          bordered
          rowKey="id"
          columns={columns}
          dataSource={data.rows}
          pagination={{ pageSize: 50, showSizeChanger: false }}
          scroll={{ x: 900 }}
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
        title={editing?.id ? t("Edit") : t("New")}
      >
        <Form form={form} layout="vertical" className="compact-modal-form" onFinish={save}>
          <Form.Item
            name="expenseCategoryId"
            label={t("Category")}
            rules={[{ required: true, message: tAlerts("RequiredField") }]}
          >
            <Select
              showSearch
              optionFilterProp="label"
              placeholder={t("ChooseCategory")}
              options={options.categories.map((c) => ({ value: c.id, label: nm(c) }))}
            />
          </Form.Item>
          <Row gutter={[12, 0]}>
            <Col xs={24} sm={12}>
              <Form.Item
                name="amount"
                label={tAccounts("Amount")}
                rules={[{ required: true, message: tAlerts("RequiredField") }]}
              >
                <InputNumber min={0.01} style={{ width: "100%" }} />
              </Form.Item>
            </Col>
            <Col xs={24} sm={12}>
              <Form.Item name="date" label={tAccounts("Date")}>
                <DayPicker max={today()} disabled={!can("expenses.changeDate") && !editing?.id} />
              </Form.Item>
            </Col>
          </Row>
          <Form.Item name="reason" label={t("Reason")}>
            <Input maxLength={500} placeholder={t("ReasonHint")} />
          </Form.Item>
          <Form.Item
            name="paymentMethodId"
            label={t("CashOrNetwork")}
            rules={[{ required: true, message: tAlerts("RequiredField") }]}
          >
            <Select
              options={options.methods.map((m) => ({ value: m.id, label: methodLabel(m) }))}
            />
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
