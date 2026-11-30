// Server Component: أرصدة المخزون وكارت الصنف
import { Suspense } from "react";
import { connection } from "next/server";
import { getPageAccess } from "@/lib/auth";
import { getVisibleWarehouses } from "@/services/stock.service";
import { getPurchaseCategories } from "@/services/purchase.service";
import StockView from "@/components/inventory/StockView";
import NoAccess from "@/components/common/NoAccess";
import TableSkeleton from "@/components/common/TableSkeleton";

async function Content({ searchParams }) {
  const { user, allowed } = await getPageAccess("stock.view");
  if (!allowed) return <NoAccess />;

  await connection();
  const [warehouses, categories] = await Promise.all([
    getVisibleWarehouses(user),
    getPurchaseCategories(),
  ]);
  // ?low=1 ← الأصناف اللي رصيدها قليل (كارت الصفحة الرئيسية)
  const initialLow = (await searchParams)?.low === "1";
  return (
    <StockView
      key={initialLow ? "low" : "all"}
      warehouses={warehouses}
      categories={categories}
      initialLow={initialLow}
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
