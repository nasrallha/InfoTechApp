// Server Component: عرض مرتجع مشتريات (?print=1 ← يُطبع فور الفتح)
import { Suspense } from "react";
import { PurchaseViewContent } from "@/lib/purchase-view";
import TableSkeleton from "@/components/common/TableSkeleton";
import DbPageGuard from "@/components/common/DbPageGuard";

export default function Page({ params, searchParams }) {
  return (
    <Suspense fallback={<TableSkeleton />}>
      <DbPageGuard
        content={PurchaseViewContent}
        contentProps={{ type: "return", params: params, searchParams: searchParams }}
      />
    </Suspense>
  );
}
