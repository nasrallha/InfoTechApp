// Server Component: يجيب الأقسام والوحدات لقوائم الاختيار، ثم يعرض فورم الإضافة
import { Suspense } from "react";
import { getPageAccess } from "@/lib/auth";
import NoAccess from "@/components/common/NoAccess";
import { connection } from "next/server";
import {
  getProductFormOptions,
  getProductWarehouseOptions,
} from "@/services/product.service";
import { getSystemSettings } from "@/services/system-settings.service";
import ProductForm from "@/components/products/ProductForm";
import { isAnyZatcaActive } from "@/services/zatca.service";
import TableSkeleton from "@/components/common/TableSkeleton";
import { parseProductsListState } from "@/lib/products-list-state";

async function AddProductContent({ searchParams }) {
  // لازم يكون مسجل دخول ويملك صلاحية "products.create"
  const { user, allowed } = await getPageAccess("products.create");
  if (!allowed) return <NoAccess />;

  await connection();
  const returnState = parseProductsListState(await searchParams);
  const [{ categories, units }, settings, stores, zatcaLinked] = await Promise.all([
    getProductFormOptions(),
    getSystemSettings(),
    getProductWarehouseOptions(user),
    isAnyZatcaActive(),
  ]);

  // الصنف الجديد يأخذ نسبة الضريبة ووضع السعر من الإعدادات العامة
  // + الوحدة «حبة» (أو أول وحدة) وأول قسم موجود: جاهزين عشان الإضافة تبقى أسرع
  const piece =
    units.find((u) => ["حبة", "حبه"].includes(u.arName?.trim())) ??
    units.find((u) => /^(piece|pcs|pc)$/i.test(u.enName?.trim() ?? "")) ??
    units[0];
  const defaults = {
    taxRate: settings.taxRate,
    priceIncludesTax: settings.productPriceIncludesTax,
    baseUnitId: piece?.id,
    categoryId: categories[0]?.id,
  };

  return (
    <ProductForm
      mode="add"
      categories={categories}
      units={units}
      defaults={defaults}
      stores={stores}
      zatcaLinked={zatcaLinked}
      returnState={returnState}
    />
  );
}

export default function AddProductPage({ searchParams }) {
  return (
    <Suspense fallback={<TableSkeleton />}>
      <AddProductContent searchParams={searchParams} />
    </Suspense>
  );
}
