// Server Component: المصروفات (إدخال + تقرير الفترة)
import { Suspense } from "react";
import { connection } from "next/server";
import { getPageAccess } from "@/lib/auth";
import { isDay, today } from "@/lib/dates";
import { normalizeRange } from "@/lib/list-range";
import { getExpenseOptions, listExpenses } from "@/services/expense.service";
import ExpensesView from "@/components/accounts/ExpensesView";
import NoAccess from "@/components/common/NoAccess";
import TableSkeleton from "@/components/common/TableSkeleton";

async function Content({ searchParams }) {
  const { user, allowed } = await getPageAccess("expenses.view");
  if (!allowed) return <NoAccess />;
  await connection();
  const sp = await searchParams;
  const now = today();
  const period = normalizeRange(
    isDay(sp?.from) ? sp.from : `${now.slice(0, 7)}-01`,
    isDay(sp?.to) ? sp.to : now,
  );
  const filters = {
    from: period.from,
    to: period.to,
    categoryId: sp?.categoryId ?? "",
    methodId: sp?.methodId ?? "",
  };
  const [data, options] = await Promise.all([
    listExpenses(
      {
        from: filters.from,
        to: filters.to,
        expenseCategoryId: filters.categoryId ? Number(filters.categoryId) : undefined,
        paymentMethodId: filters.methodId ? Number(filters.methodId) : undefined,
      },
      user,
    ),
    getExpenseOptions(),
  ]);
  return <ExpensesView data={data} options={options} filters={filters} />;
}

export default function Page({ searchParams }) {
  return (
    <Suspense fallback={<TableSkeleton />}>
      <Content searchParams={searchParams} />
    </Suspense>
  );
}
