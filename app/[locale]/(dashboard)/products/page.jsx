// Server Component: يجيب المنتجات من قاعدة البيانات ويرسلها جاهزة
import { Suspense } from "react";
import { getPageAccess } from "@/lib/auth";
import NoAccess from "@/components/common/NoAccess";
import { connection } from "next/server";
import { getProductsPage } from "@/services/product.service";
import {
  getVisibleWarehouses,
  userWarehouseId,
} from "@/services/stock.service";
import { can } from "@/lib/permissions";
import { parseProductsListState } from "@/lib/products-list-state";
import ProductsView from "@/components/products/ProductsView";
import TableSkeleton from "@/components/common/TableSkeleton";

async function ProductsContent({ searchParams }) {
  // لازم يكون مسجل دخول ويملك صلاحية "products.view"
  const { user, allowed } = await getPageAccess("products.view");
  if (!allowed) return <NoAccess />;

  await connection();
  // حالة القائمة من الرابط (رجوع من تعديل صنف: نفس الفلاتر والترتيب،
  // والصنف المعدّل مظلّل وفي صفحته الجديدة لو مكانه اتغير)
  const state = parseProductsListState(await searchParams);
  // الرصيد في الجدول = مجموع المستودعات التي يراها المستخدم
  const warehouses = await getVisibleWarehouses(user);
  // موظف الفرع: أصناف مستودع فرعه بس | المدير: الكل + فلتر بالمستودع
  const all = can(user, "allBranches.view");
  const { rows, total, page, focusFound } = await getProductsPage({
    ...state,
    warehouseIds: warehouses.map((w) => w.id),
    onlyWarehouseId: all ? null : await userWarehouseId(user),
  });
  return (
    <ProductsView
      products={rows}
      total={total}
      warehouses={all && warehouses.length > 1 ? warehouses : []}
      initialState={{ ...state, page }}
      focusMissing={Boolean(state.focusId) && focusFound === false}
    />
  );
}

export default function ProductsPage({ searchParams }) {
  return (
    <Suspense fallback={<TableSkeleton />}>
      <ProductsContent searchParams={searchParams} />
    </Suspense>
  );
}
