"use client";

import { useState } from "react";
import {
  Button,
  InputNumber,
  Card,
  DatePicker,
  Modal,
  Popconfirm,
  Select,
  Space,
  Table,
  Tag,
} from "antd";
import dayjs from "dayjs";
import { useLocale, useTranslations } from "next-intl";
import { usePathname, useRouter } from "@/i18n/routing";
import { payPayrollAction, unpayPayrollAction } from "@/actions/employee.actions";
import { message } from "@/components/common/feedback";
import ClientOnly from "@/components/common/ClientOnly";
import "@/components/common/FormModal.css";
import { showActionError } from "@/components/common/actionError";
import { useCan } from "@/components/auth/AuthProvider";
import ExportButtons from "@/components/reports/ExportButtons";
import { KpiRow } from "@/components/reports/ReportParts";
import { C } from "@/lib/theme";
import "@/components/reports/report.css";

const money = (v) =>
  Number(v || 0).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

// تقرير المرتبات لشهر: الأساسي + البدلات + الإضافي - السلف - الخصومات - الغياب = الصافي
export default function PayrollView({ data, options, filters }) {
  const [paying, setPaying] = useState(null); // row
  const [methodId, setMethodId] = useState(options.methods[0]?.id);
  const [amount1, setAmount1] = useState(null);
  const [method2Id, setMethod2Id] = useState(undefined);
  const [amount2, setAmount2] = useState(null);
  const [saving, setSaving] = useState(false);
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

  const openPay = (row) => {
    setPaying(row);
    setMethodId(options.methods[0]?.id);
    setAmount1(row.remaining);
    setMethod2Id(undefined);
    setAmount2(null);
  };

  const pay = async () => {
    const splits = [{ paymentMethodId: methodId, amount: Number(amount1) || 0 }].filter(
      (x) => x.amount > 0,
    );
    if (method2Id && Number(amount2) > 0) {
      splits.push({ paymentMethodId: method2Id, amount: Number(amount2) });
    }
    setSaving(true);
    const res = await payPayrollAction({
      requestId: crypto.randomUUID(),
      employeeId: paying.employee.id,
      month: filters.month,
      paymentMethodId: methodId,
      splits,
    });
    setSaving(false);
    if (!res.success) return showActionError(res, tAlerts, locale);
    message.success(t("PaidDone"));
    setPaying(null);
    router.refresh();
  };

  const unpay = async (row) => {
    const res = await unpayPayrollAction({
      employeeId: row.employee.id,
      month: filters.month,
    });
    if (!res.success) return showActionError(res, tAlerts, locale);
    message.success(t("UnpaidDone"));
    router.refresh();
  };

  const cols = [
    { title: t("Name"), key: "name", render: (_, r) => r.employee.name },
    { title: t("Branch"), key: "branch", render: (_, r) => nm(r.employee.branch) },
    { title: t("BaseSalary"), key: "baseSalary", align: "end", render: (_, r) => money(r.baseSalary) },
    { title: t("Allowances"), key: "allowances", align: "end", render: (_, r) => money(r.allowances) },
    { title: t("types.overtime"), key: "overtime", align: "end", render: (_, r) => money(r.overtime) },
    { title: t("types.bonus"), key: "bonus", align: "end", render: (_, r) => money(r.bonus) },
    { title: t("types.advance"), key: "advances", align: "end", render: (_, r) => money(r.advances) },
    { title: t("types.deduction"), key: "deductions", align: "end", render: (_, r) => money(r.deductions) },
    { title: t("types.absence"), key: "absence", align: "end", render: (_, r) => money(r.absence) },
    { title: t("types.partial"), key: "partials", align: "end", render: (_, r) => money(r.partials) },
    {
      title: t("Net"),
      key: "net",
      align: "end",
      render: (_, r) => (
        <b style={{ color: r.net < 0 ? C.dangerText : undefined }}>{money(r.net)}</b>
      ),
    },
    {
      title: t("Remaining"),
      key: "remaining",
      align: "end",
      render: (_, r) => <b>{money(r.remaining)}</b>,
    },
    {
      title: t("Status"),
      key: "status",
      width: 190,
      render: (_, r) =>
        r.paid ? (
          <div>
            <Tag color="green">{t("Paid")}</Tag>
            <div style={{ fontSize: 12, color: C.muted }}>
              {[r.paidAt, nm(r.voucher?.paymentMethod), nm(r.voucher2?.paymentMethod)]
                .filter((x) => x && x !== "-")
                .join(" - ")}
            </div>
          </div>
        ) : r.partials > 0 ? (
          <div>
            <Tag color="orange">{t("PartiallyPaid")}</Tag>
            <div style={{ fontSize: 12, color: C.muted }}>
              {money(r.partials)} / {t("Remaining")} {money(r.remaining)}
            </div>
          </div>
        ) : (
          <Tag>{t("Unpaid")}</Tag>
        ),
    },
    {
      title: "",
      key: "actions",
      width: 150,
      render: (_, r) =>
        can("employees.pay") &&
        (r.paid ? (
          <Popconfirm title={t("UnpayConfirm")} onConfirm={() => unpay(r)}>
            <Button size="small" danger>
              {t("Unpay")}
            </Button>
          </Popconfirm>
        ) : (
          <Button
            size="small"
            type="primary"
            disabled={r.remaining < 0}
            onClick={() => openPay(r)}
          >
            {t("Pay")}
          </Button>
        )),
    },
  ];

  const build = () => ({
    title: `${t("PayrollTitle")} - ${filters.month}`,
    fileName: `${t("PayrollTitle")}-${filters.month}`,
    landscape: true,
    info: [
      [t("Month"), filters.month],
      filters.branchId && [
        t("Branch"),
        nm(options.branches.find((b) => b.id === Number(filters.branchId))),
      ],
    ].filter(Boolean),
    summary: [
      [t("TotalNet"), money(data.totals.net), true],
      [t("TotalPaid"), money(data.totals.paidNet)],
      [t("TotalUnpaid"), money(data.totals.unpaidNet)],
      [t("types.advance"), money(data.totals.advances)],
    ],
    columns: [
      { title: t("Name"), key: "name" },
      { title: t("Branch"), key: "branch" },
      { title: t("BaseSalary"), key: "baseSalary", type: "money" },
      { title: t("Allowances"), key: "allowances", type: "money" },
      { title: t("types.overtime"), key: "overtime", type: "money" },
      { title: t("types.bonus"), key: "bonus", type: "money" },
      { title: t("types.advance"), key: "advances", type: "money" },
      { title: t("types.deduction"), key: "deductions", type: "money" },
      { title: t("types.absence"), key: "absence", type: "money" },
      { title: t("types.partial"), key: "partials", type: "money" },
      { title: t("Net"), key: "net", type: "money" },
      { title: t("Remaining"), key: "remaining", type: "money" },
      { title: t("Status"), key: "status" },
    ],
    rows: data.rows.map((r) => ({
      id: r.employee.id,
      name: r.employee.name,
      branch: nm(r.employee.branch),
      baseSalary: r.baseSalary,
      allowances: r.allowances,
      overtime: r.overtime,
      bonus: r.bonus,
      advances: r.advances,
      deductions: r.deductions,
      absence: r.absence,
      partials: r.partials,
      net: r.net,
      remaining: r.remaining,
      status: r.paid ? t("Paid") : r.partials > 0 ? t("PartiallyPaid") : t("Unpaid"),
    })),
    totals: {
      baseSalary: data.totals.baseSalary,
      allowances: data.totals.allowances,
      overtime: data.totals.overtime,
      bonus: data.totals.bonus,
      advances: data.totals.advances,
      deductions: data.totals.deductions,
      absence: data.totals.absence,
      partials: data.totals.partials,
      net: data.totals.net,
    },
    signatures: [t("PreparedBy"), t("ApprovedBy")],
  });

  return (
    <div>
      <div className="report-head flex flex-wrap justify-between items-center gap-2">
        <h1 className="font-bold">{t("PayrollTitle")}</h1>
        <ExportButtons build={build} />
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
            placeholder={t("AllBranches")}
            style={{ width: 200, maxWidth: "100%" }}
            value={filters.branchId ? Number(filters.branchId) : undefined}
            onChange={(v) => applyFilters({ branchId: v ? String(v) : "" })}
            options={options.branches.map((b) => ({ value: b.id, label: nm(b) }))}
          />
        </Space>
      </Card>

      <KpiRow
        items={[
          { title: t("TotalNet"), value: money(data.totals.net), color: C.navy, strong: true },
          { title: t("TotalPaid"), value: money(data.totals.paidNet), color: C.successText },
          { title: t("TotalUnpaid"), value: money(data.totals.unpaidNet), color: C.warningText },
          { title: t("types.advance"), value: money(data.totals.advances), color: C.purple },
        ]}
      />

      <Card size="small">
        <Table
          size="small"
          bordered
          rowKey={(r) => r.employee.id}
          columns={cols}
          dataSource={data.rows}
          pagination={{ pageSize: 50, showSizeChanger: false }}
          scroll={{ x: 1450 }}
          summary={() => (
            <Table.Summary.Row style={{ background: C.bg, fontWeight: 800 }}>
              <Table.Summary.Cell index={0} colSpan={2}>
                {t("Total")}
              </Table.Summary.Cell>
              {[
                "baseSalary",
                "allowances",
                "overtime",
                "bonus",
                "advances",
                "deductions",
                "absence",
                "partials",
                "net",
              ].map((k, i) => (
                <Table.Summary.Cell key={k} index={i + 2} align="end">
                  {money(data.totals[k])}
                </Table.Summary.Cell>
              ))}
              <Table.Summary.Cell index={11} align="end">
                {money(data.totals.unpaidNet)}
              </Table.Summary.Cell>
              <Table.Summary.Cell index={12} />
              <Table.Summary.Cell index={13} />
            </Table.Summary.Row>
          )}
        />
      </Card>

      {/* النافذة في المتصفح بس (forceRender من غير hydration error) */}
      <ClientOnly>
      <Modal
        open={Boolean(paying)}
        onCancel={() => setPaying(null)}
        onOk={pay}
        confirmLoading={saving}
        okText={t("Pay")}
        title={t("PayTitle")}
        forceRender
        width={440}
        className="compact-modal"
      >
        {paying && (
          <>
            <p>
              {paying.employee.name} - {filters.month}:{" "}
              <b>
                {t("Remaining")} {money(paying.remaining)}
              </b>
              {paying.partials > 0
                ? ` (${t("types.partial")}: ${money(paying.partials)})`
                : ""}
            </p>
            <p style={{ color: C.muted }}>{t("PayHint")}</p>
            <Space.Compact style={{ width: "100%", marginBottom: 8 }}>
              <Select
                style={{ width: "60%" }}
                value={methodId}
                onChange={setMethodId}
                options={options.methods.map((m) => ({ value: m.id, label: methodLabel(m) }))}
              />
              <InputNumber
                style={{ width: "40%" }}
                min={0}
                value={amount1}
                onChange={(v) => {
                  setAmount1(v);
                  if (method2Id) {
                    setAmount2(Math.max(Math.round((paying.remaining - (v || 0)) * 100) / 100, 0));
                  }
                }}
              />
            </Space.Compact>
            <Space.Compact style={{ width: "100%" }}>
              <Select
                allowClear
                placeholder={t("SecondMethod")}
                style={{ width: "60%" }}
                value={method2Id}
                onChange={(v) => {
                  setMethod2Id(v);
                  setAmount2(
                    v ? Math.max(Math.round((paying.remaining - (amount1 || 0)) * 100) / 100, 0) : null,
                  );
                }}
                options={options.methods
                  .filter((m) => m.id !== methodId)
                  .map((m) => ({ value: m.id, label: methodLabel(m) }))}
              />
              <InputNumber
                style={{ width: "40%" }}
                min={0}
                disabled={!method2Id}
                value={amount2}
                onChange={(v) => {
                  setAmount2(v);
                  setAmount1(Math.max(Math.round((paying.remaining - (v || 0)) * 100) / 100, 0));
                }}
              />
            </Space.Compact>
          </>
        )}
      </Modal>
      </ClientOnly>
    </div>
  );
}
