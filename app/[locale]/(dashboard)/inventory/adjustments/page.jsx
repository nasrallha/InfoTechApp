// Server Component: قائمة التوالف والزيادات (?type=damage&q=AJ-5&page=2)
import { Suspense } from "react";
import { connection } from "next/server";
import { can } from "@/lib/permissions";
import { getPageAccess } from "@/lib/auth";
import { parseListRange, parsePage } from "@/lib/purchase-pages";
import { listAdjustments } from "@/services/stock-adjustment.service";
import AdjustmentsList from "@/components/inventory/AdjustmentsList";
import NoAccess from "@/components/common/NoAccess";
import TableSkeleton from "@/components/common/TableSkeleton";

const TYPES = ["damage", "surplus"];

async function Content({ searchParams }) {
  const { user, allowed } = await getPageAccess("stockAdjustments.view");
  if (!allowed) return <NoAccess />;

  await connection();
  const { q = "", page, type, from, to } = await searchParams;
  const query = String(q).slice(0, 50);
  const ty = TYPES.includes(type) ? type : undefined;
  // الفترة: النهارده لو مفيش بحث ولا فترة
  const range = parseListRange({ from, to, q: query });
  const data = await listAdjustments({
    user,
    type: ty,
    q: query,
    page: parsePage(page),
    from: range.from,
    to: range.to,
  });

  return (
    <AdjustmentsList
      data={data}
      q={query}
      type={ty}
      range={range}
      canCreate={can(user, "stockAdjustments.create")}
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
