// Server Component: الإدارة ← حركات الموظفين (سلف وخصومات) (وحدة employees)
import { Suspense } from "react";
import { connection } from "next/server";
import { getPageAccess } from "@/lib/auth";
import { today } from "@/lib/dates";
import {
  getPayrollOptions,
  listEmployees,
  listMovements,
} from "@/services/employee.service";
import MovementsView from "@/components/employees/MovementsView";
import NoAccess from "@/components/common/NoAccess";
import TableSkeleton from "@/components/common/TableSkeleton";

async function Content({ searchParams }) {
  const { user, allowed } = await getPageAccess("employees.movements");
  if (!allowed) return <NoAccess />;
  await connection();
  const sp = await searchParams;
  const filters = {
    month: sp?.month ?? today().slice(0, 7),
    employeeId: sp?.employeeId ?? "",
  };
  const [movements, employees, options] = await Promise.all([
    listMovements(user, {
      month: filters.month,
      employeeId: filters.employeeId ? Number(filters.employeeId) : undefined,
    }),
    listEmployees(user),
    getPayrollOptions(user),
  ]);
  return (
    <MovementsView
      movements={movements}
      employees={employees}
      options={options}
      filters={filters}
    />
  );
}

export default function Page({ searchParams }) {
  return (
    <Suspense fallback={<TableSkeleton />}>
      <Content searchParams={searchParams} />
    </Suspense>
  );
}
