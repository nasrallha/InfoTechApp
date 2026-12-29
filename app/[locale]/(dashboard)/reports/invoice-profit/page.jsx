// Server Component: تقرير أرباح الفواتير التفصيلي
import { Suspense } from "react";
import { currentFiscalStart } from "@/services/fiscal-year.service";
import { connection } from "next/server";
import { getPageAccess } from "@/lib/auth";
import { parseReportFilters } from "@/lib/report-pages";
import { getDayStartHour } from "@/lib/business-day-server";
import { getReportOptions, invoiceProfitReport } from "@/services/report.service";
import InvoiceProfitReportView from "@/components/reports/InvoiceProfitReportView";
import NoAccess from "@/components/common/NoAccess";
import TableSkeleton from "@/components/common/TableSkeleton";
import DbPageGuard from "@/components/common/DbPageGuard";

async function Content({ searchParams }) {
  const { user, allowed } = await getPageAccess("reports.profit");
  if (!allowed) return <NoAccess />;
  await connection();
  const sp = await searchParams;
  const filters = parseReportFilters(sp, {
    defaultRange: "today",
    fiscalFrom: await currentFiscalStart(),
    dayStartHour: await getDayStartHour(),
  });
  const page = Math.max(1, Number(sp.page) || 1);
  const [data, options] = await Promise.all([
    invoiceProfitReport(filters, user, { page, pageSize: 50 }),
    getReportOptions(user, { parties: ["customer"] }),
  ]);
  return (
    <InvoiceProfitReportView
      key={JSON.stringify({ ...filters, page })}
      data={data}
      filters={filters}
      options={options}
    />
  );
}

export default function Page({ searchParams }) {
  return (
    <Suspense fallback={<TableSkeleton />}>
      <DbPageGuard content={Content} contentProps={{ searchParams }} label="reports/invoice-profit" />
    </Suspense>
  );
}
