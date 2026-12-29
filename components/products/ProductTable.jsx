"use client";
import { useEffect, useRef, useState } from "react";
import {
  Table,
  Space,
  Button,
  Tag,
  Popconfirm,
  Flex,
  Avatar,
  Tooltip,
} from "antd";
import { message } from "@/components/common/feedback";
import {
  PictureOutlined,
  BarcodeOutlined,
  EyeOutlined,
  ColumnHeightOutlined,
  DeleteOutlined,
  EditOutlined,
} from "@ant-design/icons";
import { useLocale, useTranslations } from "next-intl";
import { useCan, useModule, useNoBarcode } from "@/components/auth/AuthProvider";
import { useRouter } from "@/i18n/routing";
import {
  textFilter,
  statusFilter,
  StatusBadge,
} from "@/components/common/tableFilters";
import { deleteProductsAction } from "@/actions/product.actions";
import { imageUrl } from "@/lib/image";
import UnitBreakdown from "@/components/inventory/UnitBreakdown";
import ProductDetailsModal from "./ProductDetailsModal";
import VariantsModal from "./VariantsModal";
import { C } from "@/lib/theme";
import "@/components/common/table.css";
import { actionErrorText } from "@/components/common/actionError";
import { productsListQuery } from "@/lib/products-list-state";
import "./products.css";

// تنسيق الأرقام المالية: 1234.5 ← 1,234.50
const formatMoney = (v) =>
  Number(v ?? 0).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

// products: صفحة واحدة من السيرفر (الترقيم والفلترة والترتيب في القاعدة)
// total: إجمالي الأصناف بعد الفلترة | onLoadPage(params): تجيب صفحة جديدة
// warehouses: (المدير + أكتر من مستودع) عمود المستودعات المتاح فيها الصنف وفلتره
const ProductTable = ({ products = [], total = 0, loading: pageLoading = false, onLoadPage, warehouses = [], onSelectionChange, initialState = null, onStateChange }) => {
  const [selectedRows, setSelectedRows] = useState([]);
  // التحديد يُستخدم كمان في التصدير (Excel / طباعة / PDF): المحدد فقط أو الكل
  useEffect(() => {
    onSelectionChange?.(selectedRows);
  }, [selectedRows, onSelectionChange]);
  const [deleting, setDeleting] = useState(false);
  // الحالة الابتدائية من الرابط (رجوع من تعديل صنف بنفس الصفحة والفلاتر)
  const [page, setPage] = useState(initialState?.page ?? 1);
  // 50 في الصفحة (وتتغير) - الجدول بياخد ارتفاع الشاشة
  const [pageSize, setPageSize] = useState(initialState?.pageSize ?? 50);
  // آخر فلترة/ترتيب (لإعادة التحميل بعد الحذف)
  const [query, setQuery] = useState(() =>
    initialState
      ? {
          code: initialState.code ?? "",
          name: initialState.name ?? "",
          category: initialState.category ?? "",
          warehouseId: initialState.warehouseId ?? null,
          serial: initialState.serial ?? null,
          status: initialState.status ?? null,
          sortField: initialState.sortField ?? null,
          sortOrder: initialState.sortOrder ?? null,
        }
      : {},
  );
  // الصنف اللي رجعنا نقف عليه بعد تعديله (مظلّل لحد ما الفلترة/الصفحة تتغير)
  const [highlightId, setHighlightId] = useState(initialState?.focusId ?? null);
  const scrolledToHighlight = useRef(null);
  useEffect(() => {
    if (!highlightId || scrolledToHighlight.current === highlightId) return;
    if (!products.some((r) => r.id === highlightId)) return;
    scrolledToHighlight.current = highlightId;
    // نوسّط الصف جوه سكرول الجدول نفسه (مش الصفحة)، ونعيد المحاولة كذا مرة
    // لأن الجدول ممكن يكون لسه بيترسم/بيتحجّم أول ما نرجع من التعديل
    const center = () => {
      const row = document.querySelector(
        `tr[data-row-key="${highlightId}"]`,
      );
      if (!row) return;
      const box = row.closest(".ant-table-body");
      if (box) {
        const delta =
          row.getBoundingClientRect().top -
          box.getBoundingClientRect().top -
          box.clientHeight / 2 +
          row.offsetHeight / 2;
        box.scrollBy({ top: delta, behavior: "smooth" });
      } else {
        row.scrollIntoView({ block: "center", behavior: "smooth" });
      }
    };
    const timers = [0, 150, 400, 900].map((ms) => setTimeout(center, ms));
    return () => timers.forEach(clearTimeout);
  }, [highlightId, products]);
  // الصنف المعروض في نافذة "كارت الصنف"
  const [viewId, setViewId] = useState(null);

  const router = useRouter();
  const locale = useLocale();
  const tTable = useTranslations("Table");
  const tButtons = useTranslations("Buttons");
  const can = useCan();
  const tSerial = useTranslations("Serials");
  // الأرقام التسلسلية (وحدة serials): عمود + فلتر
  const serialsOn = useModule("serials");
  // المقاسات والألوان (وحدة variants): زرار «المقاسات» للصنف
  const variantsOn = useModule("variants");
  const tVariants = useTranslations("Variants");
  const [variantsId, setVariantsId] = useState(null);
  const canEdit = can("products.update");
  const canDelete = can("products.delete");
  // الأنشطة اللي من غير باركود: مفيش طباعة باركود
  const noBarcode = useNoBarcode();
  const canPrint = can("barcodes.print") && !noBarcode;

  // فتح شاشة طباعة الباركود ومعها المنتجات المختارة
  const printBarcodes = (ids) =>
    router.push(`/printing/barcodes?ids=${ids.join(",")}`);
  const tForm = useTranslations("Form");
  const tAlerts = useTranslations("Alerts");

  const nameOf = (x) => (x ? (locale === "ar" ? x.arName : x.enName) : "");

  const deleteProducts = async (ids) => {
    setDeleting(true);
    const res = await deleteProductsAction(ids);
    setDeleting(false);

    if (!res.success) {
      message.error(actionErrorText(res, tAlerts));
      return;
    }

    // أصناف عليها حركات ماتحذفتش (والباقي اتحذف)
    const kept = res.data?.kept ?? [];
    if (kept.length)
      message.warning({
        duration: 10,
        content: tAlerts("ProductsPartlyDeleted", {
          deleted: res.data.deleted,
          kept: kept.length,
          names: kept.slice(0, 10).map(nameOf).join("، ") + (kept.length > 10 ? " ..." : ""),
        }),
      });
    else message.success(tAlerts("ProductDeleted"));
    setSelectedRows([]);
    onLoadPage?.({ page, pageSize, ...query });
  };

  const columns = [
    {
      // المسلسل 1، 2، 3 ... حسب الصفوف المعروضة (مش رقم السجل في القاعدة)
      // ومكمّل في الصفحات اللي بعدها (الصفحة 2 تبدأ بعد آخر رقم في الأولى)
      title: tTable("ID"),
      key: "rowNo",
      width: 70,
      align: "center",
      render: (_, __, i) => (page - 1) * pageSize + i + 1,
    },
    {
      title: tTable("Image"),
      dataIndex: "image",
      key: "image",
      width: 90,
      align: "center",
      render: (image) => (
        <Avatar
          shape="square"
          size={40}
          src={imageUrl(image)}
          icon={<PictureOutlined />}
        />
      ),
    },
    {
      title: tTable("Code"),
      dataIndex: "code",
      key: "code",
      width: 160,
      ellipsis: true,
      align: "center",
      sorter: true,
      sortOrder: query.sortField === "code" ? query.sortOrder : null,
      filteredValue: query.code ? [query.code] : null,
      ...textFilter({
        getValue: (r) => r.code,
        placeholder: tTable("Code"),
        tButtons,
      }),
    },
    {
      title: tTable("Name"),
      key: "name",
      width: 240,
      ellipsis: true,
      align: "center",
      render: (_, r) => (
        <>
          {nameOf(r)}
          {r.id === highlightId && (
            <Tag color={C.primary} style={{ marginInlineStart: 6, fontWeight: 700 }}>
              {locale === "ar" ? "آخر صنف عدلته" : "Last edited"}
            </Tag>
          )}
          {r.isService && (
            <Tag color="cyan" style={{ marginInlineStart: 6 }}>
              {tForm("Service")}
            </Tag>
          )}
        </>
      ),
      sorter: true,
      sortOrder: query.sortField === "name" ? query.sortOrder : null,
      filteredValue: query.name ? [query.name] : null,
      // البحث في الاسم العربي والإنجليزي معاً
      ...textFilter({
        getValue: (r) => `${r.arName} ${r.enName}`,
        placeholder: tTable("Name"),
        tButtons,
      }),
    },
    {
      title: tTable("Category"),
      key: "category",
      width: 180,
      ellipsis: true,
      align: "center",
      render: (_, r) => nameOf(r.category),
      filteredValue: query.category ? [query.category] : null,
      ...textFilter({
        getValue: (r) => `${r.category?.arName} ${r.category?.enName}`,
        placeholder: tTable("Category"),
        tButtons,
      }),
    },
    // المستودعات (الفروع) اللي الصنف متاح فيها - الرئيسي فيه كل الأصناف
    ...(warehouses.length
      ? [
          {
            title: tForm("AvailableIn"),
            key: "warehouses",
            width: 200,
            ellipsis: true,
            align: "center",
            filters: warehouses.map((w) => ({ text: nameOf(w), value: w.id })),
            filterMultiple: false,
            filteredValue: query.warehouseId ? [query.warehouseId] : null,
            render: (_, r) =>
              r.allWarehouses ? (
                <span style={{ color: C.muted }}>{tForm("AllWarehouses")}</span>
              ) : (
                warehouses
                  .filter((w) => w.isMain || r.warehouseIds.includes(w.id))
                  .map((w) => (
                    <Tag key={w.id}>
                      {nameOf(w)}
                    </Tag>
                  ))
              ),
          },
        ]
      : []),
    {
      title: tTable("BaseUnit"),
      key: "baseUnit",
      width: 130,
      ellipsis: true,
      align: "center",
      render: (_, r) => nameOf(r.baseUnit),
    },
    {
      title: tTable("Cost"),
      dataIndex: "cost",
      key: "cost",
      width: 130,
      align: "center",
      sorter: true,
      sortOrder: query.sortField === "cost" ? query.sortOrder : null,
      render: formatMoney,
    },
    {
      title: tTable("Price"),
      dataIndex: "price",
      key: "price",
      width: 130,
      align: "center",
      sorter: true,
      sortOrder: query.sortField === "price" ? query.sortOrder : null,
      render: formatMoney,
    },
    {
      title: tTable("WholesalePrice"),
      dataIndex: "wholesalePrice",
      key: "wholesalePrice",
      width: 170,
      align: "center",
      render: formatMoney,
    },
    {
      title: tTable("TaxRate"),
      dataIndex: "taxRate",
      key: "taxRate",
      width: 110,
      align: "center",
      render: (v) => `${v}%`,
    },
    // الرصيد: لو مختار مستودع من فلتر «متاح في» = رصيد الصنف في المستودع
    // ده بس، ومن غير اختيار = مجموع كل المستودعات. بالوحدات عند الوقوف عليه
    {
      title: (() => {
        const w = warehouses.find((x) => x.id === query.warehouseId);
        if (w) return `${tTable("Stock")} — ${nameOf(w)}`;
        // موظف الفرع شايف مستودع فرعه بس ← «الرصيد» من غير «كل المستودعات»
        return warehouses.length
          ? `${tTable("Stock")} (${tForm("AllWarehouses")})`
          : tTable("Stock");
      })(),
      key: "stock",
      width: 140,
      align: "center",
      render: (_, r) => (
        <Tooltip
          title={
            r.units?.length > 1 ? (
              <UnitBreakdown qty={r.stock} units={r.units} />
            ) : null
          }
        >
          <b
            className={
              r.stock < 0
                ? "text-red-600"
                : r.stock === 0
                  ? "text-gray-400"
                  : undefined
            }
          >
            {Number(r.stock.toFixed(3))}
          </b>{" "}
          <span style={{ fontSize: 12, color: C.muted }}>
            {nameOf(r.baseUnit)}
          </span>
        </Tooltip>
      ),
    },
    ...(serialsOn
      ? [
          {
            title: tSerial("TrackSerial"),
            key: "serialCount",
            width: 150,
            align: "center",
            filters: [
              { text: tSerial("Tracked"), value: true },
              { text: tSerial("Count0"), value: false },
            ],
            filterMultiple: false,
            filteredValue:
              query.serial === null || query.serial === undefined
                ? null
                : [query.serial],
            render: (_, r) =>
              r.serialCount > 0 ? (
                <Tag color="purple">{tSerial(`Count${r.serialCount}`)}</Tag>
              ) : (
                <span style={{ color: C.subtle }}>—</span>
              ),
          },
        ]
      : []),
    {
      title: tTable("AdditionalUnits"),
      key: "units",
      width: 170,
      align: "center",
      render: (_, r) => r._count?.productUnits ?? 0,
    },
    {
      title: tTable("Status"),
      dataIndex: "isActive",
      key: "isActive",
      width: 130,
      align: "center",
      render: (active) => <StatusBadge active={active} tForm={tForm} />,
      filteredValue:
        query.status === null || query.status === undefined
          ? null
          : [query.status],
      ...statusFilter({ tForm }),
    },
    {
      title: (
        <Flex justify="center" align="center" gap="small">
          <span>{tTable("Actions")}</span>
          {canPrint && selectedRows.length > 0 && (
            <Button
              size="small"
              icon={<BarcodeOutlined />}
              onClick={() => printBarcodes(selectedRows)}
            >
              {tButtons("PrintBarcode")} ({selectedRows.length})
            </Button>
          )}
          {canDelete && selectedRows.length > 0 && (
            <Popconfirm
              title={tAlerts("Confirm")}
              description={tAlerts("ConfirmDelete")}
              onConfirm={() => deleteProducts(selectedRows)}
              okText={tButtons("Yes")}
              cancelText={tButtons("No")}
            >
              <Button
                color="danger"
                variant="outlined"
                size="small"
                icon={<DeleteOutlined />}
                loading={deleting}
              >
                {tButtons("Delete")} ({selectedRows.length})
              </Button>
            </Popconfirm>
          )}
        </Flex>
      ),
      key: "action",
      width: (canPrint ? 420 : 290) + (variantsOn ? 120 : 0),
      align: "center",
      fixed: locale === "ar" ? "left" : "right",
      render: (_, record) => (
        <Space size="middle">
          {/* عرض الصنف بالتفصيل (كارت الصنف) */}
          <Tag
            color={C.info}
            style={{ padding: "6px 12px", fontSize: 14, cursor: "pointer" }}
            icon={<EyeOutlined />}
            onClick={() => setViewId(record.id)}
          >
            {tButtons("View")}
          </Tag>

          {/* طباعة باركود لهذا المنتج */}
          {canPrint && (
            <Tag
              color={C.header}
              style={{ padding: "6px 12px", fontSize: 14, cursor: "pointer" }}
              icon={<BarcodeOutlined />}
              onClick={() => printBarcodes([record.id])}
            >
              {tButtons("Barcode")}
            </Tag>
          )}

          {/* المقاسات والألوان (وحدة variants) */}
          {variantsOn && !record.isService && (
            <Tag
              color={record.modelId ? C.success : C.muted}
              style={{ padding: "6px 12px", fontSize: 14, cursor: "pointer" }}
              icon={<ColumnHeightOutlined />}
              onClick={() => setVariantsId(record.id)}
            >
              {tVariants("Button")}
            </Tag>
          )}

          {/* التعديل في صفحة مستقلة لأن فورم المنتج كبير */}
          {canEdit && (
            <Tag
              color={C.primary}
              style={{ padding: "6px 12px", fontSize: 14, cursor: "pointer" }}
              icon={<EditOutlined />}
              onClick={() => {
                const q = productsListQuery({ page, pageSize, ...query });
                router.push(
                  `/products/${record.id}/edit${q ? `?${q}` : ""}`,
                );
              }}
            >
              {tButtons("Edit")}
            </Tag>
          )}

          {canDelete && (
            <Popconfirm
              title={tAlerts("Confirm")}
              description={tAlerts("ConfirmDelete")}
              onConfirm={() => deleteProducts([record.id])}
              okText={tButtons("Yes")}
              cancelText={tButtons("No")}
            >
              <Tag
                color={C.danger}
                variant="filled"
                style={{ padding: "6px 12px", fontSize: 14, cursor: "pointer" }}
                icon={<DeleteOutlined />}
              >
                {tButtons("Delete")}
              </Tag>
            </Popconfirm>
          )}
        </Space>
      ),
    },
  ];

  // مجموع عرض الأعمدة + عمود التحديد (checkbox)
  const TABLE_WIDTH = columns.reduce((sum, c) => sum + (c.width ?? 0), 50);

  return (
    <>
      <Table
        bordered
        rowKey="id"
        rowClassName={(r) =>
          r.id === highlightId ? "product-row--highlight" : ""
        }
        onRow={(r) => ({
          onClick: () => setHighlightId(r.id),
        })}
        columns={columns}
        dataSource={products}
        loading={deleting || pageLoading}
        /* عرض ثابت لكل عمود حتى يتطابق الهيدر مع الصفوف (مهم مع scroll.y) */
        tableLayout="fixed"
        // الارتفاع: الشاشة كلها ناقص الرأس والفلاتر والترقيم (بحد أدنى على الشاشات الصغيرة)
        scroll={{ x: TABLE_WIDTH, y: "max(420px, calc(100vh - 300px))" }}
        size="small"
        pagination={{
          current: page,
          pageSize,
          total,
          showSizeChanger: true,
          pageSizeOptions: [20, 50, 100, 200],
        }}
        onChange={(pagination, filters, sorter) => {
          const p = pagination.current ?? 1;
          const ps = pagination.pageSize ?? 50;
          setPage(p);
          setPageSize(ps);
          const params = {
            code: filters.code?.[0] ?? "",
            name: filters.name?.[0] ?? "",
            category: filters.category?.[0] ?? "",
            warehouseId: filters.warehouses?.[0] ?? null,
            serial: filters.serialCount?.[0] ?? null,
            status: filters.isActive?.[0] ?? null,
            sortField: sorter?.order ? sorter.columnKey : null,
            sortOrder: sorter?.order ?? null,
          };
          // الفلتر أو الترتيب اتغير ← نرجع لأول صفحة
          const changed = JSON.stringify(params) !== JSON.stringify(query);
          setQuery(params);
          // التظليل يفضل واقف على آخر صنف عدّلناه، ويتشال بس لو غيّرنا
          // الفلتر/الترتيب أو روحنا صفحة تانية
          if (changed || p !== page) setHighlightId(null);
          onStateChange?.({
            page: changed ? 1 : p,
            pageSize: ps,
            ...params,
          });
          onLoadPage?.({ page: changed ? 1 : p, pageSize: ps, ...params });
          if (changed) setPage(1);
        }}
        // التحديد متاح دائماً (للتصدير والباركود)، والحذف بصلاحيته
        rowSelection={{
          selectedRowKeys: selectedRows,
          onChange: (keys) => setSelectedRows(keys),
        }}
      />
      <ProductDetailsModal productId={viewId} onClose={() => setViewId(null)} />
      {variantsId && (
        <VariantsModal
          productId={variantsId}
          onClose={() => setVariantsId(null)}
        />
      )}
    </>
  );
};

export default ProductTable;
