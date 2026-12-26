// Server Component: الإدارة ← الموظفون (وحدة employees)
import { Suspense } from "react";
import { connection } from "next/server";
import { getPageAccess } from "@/lib/auth";
import { getPayrollOptions, listEmployees } from "@/services/employee.service";
import EmployeesView from "@/components/employees/EmployeesView";
import NoAccess from "@/components/common/NoAccess";
import TableSkeleton from "@/components/common/TableSkeleton";

async function Content({ searchParams }) {
  const { user, allowed } = await getPageAccess("employees.view");
  if (!allowed) return <NoAccess />;
  await connection();
  const sp = await searchParams;
  const filters = { q: sp?.q ?? "", branchId: sp?.branchId ?? "" };
  const [employees, options] = await Promise.all([
    listEmployees(user, {
      q: filters.q,
      branchId: filters.branchId ? Number(filters.branchId) : undefined,
    }),
    getPayrollOptions(user),
  ]);
  return <EmployeesView employees={employees} options={options} filters={filters} />;
}

export default function Page({ searchParams }) {
  return (
    <Suspense fallback={<TableSkeleton />}>
      <Content searchParams={searchParams} />
    </Suspense>
  );
}
