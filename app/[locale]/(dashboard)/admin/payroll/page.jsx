// Server Component: الإدارة ← تقرير المرتبات (وحدة employees)
import { Suspense } from "react";
import { connection } from "next/server";
import { getPageAccess } from "@/lib/auth";
import { today } from "@/lib/dates";
import { getPayrollOptions, payrollReport } from "@/services/employee.service";
import PayrollView from "@/components/employees/PayrollView";
import NoAccess from "@/components/common/NoAccess";
import TableSkeleton from "@/components/common/TableSkeleton";

async function Content({ searchParams }) {
  const { user, allowed } = await getPageAccess("employees.payroll");
  if (!allowed) return <NoAccess />;
  await connection();
  const sp = await searchParams;
  const filters = {
    month: sp?.month ?? today().slice(0, 7),
    branchId: sp?.branchId ?? "",
  };
  const [data, options] = await Promise.all([
    payrollReport(user, {
      month: filters.month,
      branchId: filters.branchId ? Number(filters.branchId) : undefined,
    }),
    getPayrollOptions(user),
  ]);
  return <PayrollView data={data} options={options} filters={filters} />;
}

export default function Page({ searchParams }) {
  return (
    <Suspense fallback={<TableSkeleton />}>
      <Content searchParams={searchParams} />
    </Suspense>
  );
}
