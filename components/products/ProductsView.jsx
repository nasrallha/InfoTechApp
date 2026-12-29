"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { useCan } from "@/components/auth/AuthProvider";
import { useRouter } from "@/i18n/routing";
import { Tag } from "antd";
import { message } from "@/components/common/feedback";
import PageHeader from "@/components/common/PageHeader";
import { ProductsExport } from "@/components/reports/ListExports";
import ImportButton from "@/components/import/ImportButton";
import ProductTable from "./ProductTable";
import {
  getProductsPageAction,
  getProductsExportAction,
} from "@/actions/product.actions";
import { actionErrorText } from "@/components/common/actionError";
import { productsListQuery } from "@/lib/products-list-state";

// الجزء التفاعلي من صفحة المنتجات
// products/total: أول صفحة من page.jsx، والباقي بييجي من السيرفر
// (ترقيم وفلترة وترتيب في قاعدة البيانات - مهم مع 30-35 ألف صنف)
// warehouses: للمدير لو فيه أكتر من مستودع (عمود «المستودعات» وفلتره)
export default function ProductsView({ products, total: initialTotal, warehouses = [], initialState = null, focusMissing = false }) {
  const router = useRouter();
  const [rows, setRows] = useState(products);
  const [total, setTotal] = useState(initialTotal ?? products.length);
  const [loading, setLoading] = useState(false);
  // آخر طلب بس هو اللي يتعرض (طلبات الفلترة السريعة متلخبطش النتيجة)
  const reqRef = useRef(0);
  // المحدد في الجدول (للتصدير)
  const [selectedIds, setSelectedIds] = useState([]);
  const tSidebar = useTranslations("Sidebar");
  const tButtons = useTranslations("Buttons");
  const tTable = useTranslations("Table");
  const tAlerts = useTranslations("Alerts");
  const can = useCan();
  // حالة القائمة الحالية (صفحة/فلاتر/ترتيب) عشان زرار الإضافة يرجع لنفس المكان
  const [listState, setListState] = useState(initialState);
  // الصنف المعدّل بقى بره الفلتر الحالي (اتغير قسمه/حالته مثلاً)
  useEffect(() => {
    if (focusMissing) message.warning(tAlerts("ProductOutsideFilter"));
    // مرة واحدة عند الرجوع بس
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const loadPage = useCallback(
    async (params) => {
      const req = ++reqRef.current;
      setLoading(true);
      const res = await getProductsPageAction(params);
      if (req !== reqRef.current) return;
      setLoading(false);
      if (!res.success) {
        message.error(actionErrorText(res, tAlerts));
        return;
      }
      setRows(res.data.rows);
      setTotal(res.data.total);
    },
    [tAlerts],
  );

  // التصدير: كل الأصناف (أو المحدد) بتتجاب وقت التصدير بس
  const loadExport = useCallback(async () => {
    const res = await getProductsExportAction(selectedIds);
    if (!res.success) {
      message.error(actionErrorText(res, tAlerts));
      return null;
    }
    return res.data;
  }, [selectedIds, tAlerts]);

  return (
    <>
      <PageHeader
        extra={
          <div className="flex flex-wrap gap-2">
            <ImportButton kind="products" />
            <ProductsExport
              products={rows}
              total={total}
              selectedIds={selectedIds}
              loadAll={loadExport}
            />
          </div>
        }
        title={
          <span>
            {tSidebar("Products")}{" "}
            {/* إجمالي المنتجات */}
            <Tag style={{ marginInlineStart: 8, fontSize: 14, padding: "2px 10px" }}>
              {tTable("TotalProducts", { n: total })}
            </Tag>
          </span>
        }
        buttonTitle={can("products.create") ? tButtons("AddNewProduct") : null}
        onButtonClick={() => {
          const q = productsListQuery(listState ?? {});
          router.push(q ? `/products/addproduct?${q}` : "/products/addproduct");
        }}
      />
      <ProductTable
        products={rows}
        total={total}
        loading={loading}
        onLoadPage={loadPage}
        warehouses={warehouses}
        onSelectionChange={setSelectedIds}
        initialState={initialState}
        onStateChange={setListState}
      />
    </>
  );
}
