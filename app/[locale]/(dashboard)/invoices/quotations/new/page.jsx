// Server Component: عرض سعر جديد
import { Suspense } from "react";
import { connection } from "next/server";
import { getPageAccess } from "@/lib/auth";
import { quotationPerms } from "@/lib/sale-pages";
import {
  getSaleCategories,
  getSaleCustomers,
} from "@/services/sale-catalog.service";
import SaleForm from "@/components/sales/SaleForm";
import { listSalesReps } from "@/services/sales-rep.service";
import { getActivePromotions } from "@/services/promotion.service";
import NoAccess from "@/components/common/NoAccess";
import TableSkeleton from "@/components/common/TableSkeleton";
import DbPageGuard from "@/components/common/DbPageGuard";

async function Content() {
  const { user, allowed } = await getPageAccess("quotations.create");
  if (!allowed) return <NoAccess />;

  await connection();
  const [customers, categories, promotions, salesReps] = await Promise.all([
    getSaleCustomers(user),
    getSaleCategories(),
    getActivePromotions(user.branch.id),
    listSalesReps(),
  ]);
  return (
    <SaleForm
      mode="quotation"
      customers={customers}
      categories={categories}
      perms={quotationPerms(user)}
      promotions={promotions}
      salesReps={salesReps}
    />
  );
}

export default function Page() {
  return (
    <Suspense fallback={<TableSkeleton />}>
      <DbPageGuard
        content={Content}
        contentProps={{}}
      />
    </Suspense>
  );
}
