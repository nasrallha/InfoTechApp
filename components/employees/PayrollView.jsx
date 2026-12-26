"use client";

import { useState } from "react";
import {
  Button,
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
  const [saving, setSaving] = useState(false);
  const locale = useLocale();
  const t = useTranslations("Employees");
  const tAlerts = useTranslations("Alerts");
  const can = useCan();
  const router = useRouter();
  const pathname = usePathname();
  const nm = (x) => (x ? (locale === "ar" ? x.arName : x.enName) : "-");
  const methodLabel = (m) =>
    `${nm(m)} (${m?.type === "cash" ? t("Cash") : t("Network")})`;

  const applyFilters = (patch) => {
    const next = { ...filters, ...patch };
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(next)) if (v) qs.set(k, v);
    router.push(qs.size ? `${pathname}?${qs}` : pathname);
  };

  const pay = async () => {
    setSaving(true);
    const res = await payPayrollAction({
      requestId: crypto.randomUUID(),
      employeeId: paying.employee.id,
      month: filters.month,
      paymentMethodId: methodId,
    });
    setSaving(false);
    if (!res.success) return showActionError(res, tAlerts, locale);
    message.success(t("PaidDone"));
    setPaying(null);
  };

  const unpay = async (row) => {
    const res = await unpayPayrollAction({
      employeeId: row.employee.id,
      month: filters.month,
    });
    if (!res.success) return showActionError(res, tAlerts, locale);
    message.success(t("UnpaidDone"));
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
    {
      title: t("Net"),
      key: "net",
      align: "end",
      render: (_, r) => (
        <b style={{ color: r.net < 0 ? C.dangerText : undefined }}>{money(r.net)}</b>
      ),
    },
    {
      title: t("Status"),
      key: "status",
      width: 150,
      render: (_, r) =>
        r.paid ? (
          <Tag color="green">
            {t("Paid")}
            {r.voucher?.docCode ? ` - ${r.voucher.docCode}` : ""}
          </Tag>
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
            disabled={r.net < 0}
            onClick={() => setPaying(r)}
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
      { title: t("Net"), key: "net", type: "money" },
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
      net: r.net,
      status: r.paid ? t("Paid") : t("Unpaid"),
    })),
    totals: {
      baseSalary: data.totals.baseSalary,
      allowances: data.totals.allowances,
      overtime: data.totals.overtime,
      bonus: data.totals.bonus,
      advances: data.totals.advances,
      deductions: data.totals.deductions,
      absence: data.totals.absence,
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
          scroll={{ x: 1250 }}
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
                "net",
              ].map((k, i) => (
                <Table.Summary.Cell key={k} index={i + 2} align="end">
                  {money(data.totals[k])}
                </Table.Summary.Cell>
              ))}
              <Table.Summary.Cell index={10} />
              <Table.Summary.Cell index={11} />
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
              {paying.employee.name} - {filters.month}: <b>{money(paying.net)}</b>
            </p>
            <p style={{ color: C.muted }}>{t("PayHint")}</p>
            <Select
              style={{ width: "100%" }}
              value={methodId}
              onChange={setMethodId}
              options={options.methods.map((m) => ({ value: m.id, label: methodLabel(m) }))}
            />
          </>
        )}
      </Modal>
      </ClientOnly>
    </div>
  );
}
