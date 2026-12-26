"use client";

import { Alert, Card, Table } from "antd";
import { useLocale, useTranslations } from "next-intl";
import { useCurrency } from "@/components/common/CurrencyProvider";
import { usePathname, useRouter } from "@/i18n/routing";
import { invoiceProfitExportAction } from "@/actions/report.actions";
import ReportFilters from "./ReportFilters";
import ExportButtons from "./ExportButtons";
import { KpiRow, useFilterInfo } from "./ReportParts";
import { C } from "@/lib/theme";
import { formatDay } from "@/lib/dates";
import "./report.css";

// ============================================================
// أرباح الفواتير التفصيلي: كل فاتورة بسطر (رقمها وربحها أو خسارتها)
// الإيراد بدون ضريبة بعد الخصومات، والتكلفة المحفوظة وقت البيع
// المرتجع والإشعار الدائن بالسالب، فالإجمالي = مجمل ربح الفترة
// ============================================================
export default function InvoiceProfitReportView({ data, filters, options }) {
  const locale = useLocale();
  const t = useTranslations("Reports");
  const router = useRouter();
  const pathname = usePathname();
  const { amount: money, symbol } = useCurrency();
  const info = useFilterInfo(filters, options);
  const nm = (x) => (x ? (locale === "ar" ? x.arName : x.enName) : "");
  const un = (x) => (x ? (locale === "ar" ? x.arFullname : x.enFullname) : "");
  const D = data;
  const red = (v) => (v < 0 ? { color: C.dangerText } : undefined);
  const typeLabel = (r) =>
    r.type === "return"
      ? t("Return")
      : r.type === "credit"
        ? t("CreditNote")
        : r.type === "debit"
          ? t("DebitNote")
          : t("Invoice");
  const customerOf = (r) =>
    (locale === "ar" ? r.customerArName : r.customerEnName || r.customerArName) ||
    t("CashCustomer");

  const build = (all) => {
    const rows = all?.rows ?? D.rows;
    const totals = all?.totals ?? D.totals;
    return {
      title: t("names.invoiceProfit"),
      landscape: true,
      info: info(),
      summary: [
        [t("Invoices"), String(totals.count)],
        [t("SalesValue"), money(totals.revenue)],
        [t("Cost"), money(totals.cost)],
        [t("Profit"), `${money(totals.profit)} (${totals.margin}%)`, true],
      ],
      columns: [
        { title: t("DocNo"), key: "docNo", type: "text", width: 16 },
        { title: t("Date"), key: "date", type: "text", width: 12 },
        { title: t("Type"), key: "typeLabel", type: "text", width: 12 },
        { title: t("Customer"), key: "customer", type: "text", width: 26 },
        { title: t("Branch"), key: "branch", type: "text", width: 16 },
        { title: t("Cashier"), key: "cashier", type: "text", width: 18 },
        { title: t("SalesValue"), key: "revenue", type: "money" },
        { title: t("Cost"), key: "cost", type: "money" },
        { title: t("Profit"), key: "profit", type: "money" },
        { title: t("Margin"), key: "margin", type: "text", width: 10 },
      ],
      rows: rows.map((r) => ({
        key: r.id,
        docNo: r.docNo,
        date: formatDay(r.date),
        typeLabel: typeLabel(r),
        customer: customerOf(r),
        branch: nm(r.branch),
        cashier: un(r.createdBy),
        revenue: r.revenue,
        cost: r.cost,
        profit: r.profit,
        margin: `${r.margin}%`,
      })),
      totals: { revenue: totals.revenue, cost: totals.cost, profit: totals.profit },
      signatures: [t("Accountant"), t("Approved")],
    };
  };

  // التصدير بيجيب كل صفوف الفترة من السيرفر (الجدول مقسم صفحات)
  const loadAll = async () => {
    const res = await invoiceProfitExportAction({
      from: filters.from,
      to: filters.to,
      fromTime: filters.fromTime,
      toTime: filters.toTime,
      branchId: filters.branchId,
      userId: filters.userId,
      customerId: filters.customerId,
      q: filters.q,
    });
    return res.success ? res.data : null;
  };

  const goPage = (page) => {
    const q = new URLSearchParams();
    if (filters.year) {
      q.set("year", String(filters.year));
      if (filters.qtr) q.set("qtr", String(filters.qtr));
    } else {
      q.set("from", filters.from);
      q.set("to", filters.to);
    }
    if (filters.fromTime) q.set("ft", filters.fromTime);
    if (filters.toTime) q.set("tt", filters.toTime);
    if (filters.branchId) q.set("branch", String(filters.branchId));
    if (filters.userId) q.set("user", String(filters.userId));
    if (filters.customerId) q.set("customer", String(filters.customerId));
    if (filters.q) q.set("q", filters.q);
    if (page > 1) q.set("page", String(page));
    router.push(`${pathname}?${q.toString()}`);
  };

  return (
    <div>
      <div className="report-head flex flex-wrap justify-between items-center gap-2">
        <h1 className="font-bold">{t("names.invoiceProfit")}</h1>
        <ExportButtons build={build} loadAll={loadAll} disabled={!D.total} />
      </div>
      <ReportFilters
        filters={filters}
        options={options}
        fields={["branch", "user", "customer", "q"]}
        quarters
      />
      <Alert type="info" showIcon className="mb-3" title={t("InvoiceProfitHint")} />
      <KpiRow
        items={[
          { title: t("Invoices"), value: D.totals.count, color: C.infoText },
          { title: t("SalesValue"), value: money(D.totals.revenue), color: C.infoText },
          { title: t("Cost"), value: money(D.totals.cost), color: C.warningText },
          {
            title: t("Profit"),
            value: `${money(D.totals.profit)} ${symbol}`,
            hint: `${D.totals.margin}%`,
            color: D.totals.profit >= 0 ? C.successText : C.dangerText,
            strong: true,
          },
        ]}
      />
      <Card size="small" title={t("InvoiceProfit")} className="mb-3">
        <Table
          size="small"
          bordered
          rowKey="id"
          dataSource={D.rows}
          scroll={{ x: 1080 }}
          pagination={{
            current: D.page,
            pageSize: D.pageSize,
            total: D.total,
            showSizeChanger: false,
            onChange: goPage,
          }}
          columns={[
            {
              title: t("DocNo"),
              dataIndex: "docNo",
              width: 140,
              render: (v) => <bdi className="font-bold">{v}</bdi>,
            },
            {
              title: t("Date"),
              dataIndex: "date",
              width: 110,
              render: (v) => formatDay(v),
            },
            {
              title: t("Type"),
              key: "type",
              width: 100,
              render: (_, r) => typeLabel(r),
            },
            {
              title: t("Customer"),
              key: "customer",
              width: 190,
              render: (_, r) => customerOf(r),
            },
            {
              title: t("Branch"),
              key: "branch",
              width: 130,
              render: (_, r) => nm(r.branch),
            },
            {
              title: t("Cashier"),
              key: "cashier",
              width: 150,
              render: (_, r) => un(r.createdBy),
            },
            {
              title: t("SalesValue"),
              dataIndex: "revenue",
              width: 120,
              align: "end",
              render: (v) => <span style={red(v)}>{money(v)}</span>,
            },
            {
              title: t("Cost"),
              dataIndex: "cost",
              width: 120,
              align: "end",
              render: (v) => <span style={red(v)}>{money(v)}</span>,
            },
            {
              title: t("Profit"),
              dataIndex: "profit",
              width: 120,
              align: "end",
              render: (v) => (
                <b style={red(v) ?? { color: C.successText }}>{money(v)}</b>
              ),
            },
            {
              title: t("Margin"),
              dataIndex: "margin",
              width: 90,
              align: "center",
              render: (v) => <span style={red(v)}>{v}%</span>,
            },
          ]}
        />
      </Card>
    </div>
  );
}
