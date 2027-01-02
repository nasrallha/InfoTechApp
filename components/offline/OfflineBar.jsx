"use client";

import { useMemo, useState } from "react";
import {
  Alert,
  Button,
  Card,
  Col,
  Form,
  Input,
  InputNumber,
  Modal,
  Row,
  Select,
  Space,
  Switch,
  Table,
  Tabs,
  Tag,
} from "antd";
import {
  CloudSyncOutlined,
  DeleteOutlined,
  DisconnectOutlined,
  SaveOutlined,
  WifiOutlined,
} from "@ant-design/icons";
import { useTranslations, useLocale } from "next-intl";
import { message } from "@/components/common/feedback";
import { offlineStockViolations } from "@/lib/offline-queue";
import { calcInvoice } from "@/lib/invoice-calc";
import { today } from "@/lib/dates";
import DayPicker from "@/components/common/DayPicker";
import ProductPicker from "@/components/purchases/ProductPicker";
import PaymentsEditor from "@/components/purchases/PaymentsEditor";
import TotalsSummary from "@/components/purchases/TotalsSummary";
import DiscountInput from "@/components/purchases/DiscountInput";
import "@/components/purchases/purchases.css";
import "./offline.css";

// ============================================================
// شريط حالة الأوفلاين + شاشات العمليات الأوفلاين بنفس تصميم
// ومكونات شاشات البرنامج الأونلاين (بحث الصنف، جدول الأصناف،
// المدفوعات، الإجماليات) عشان العميل ما يتلخبطش: فاتورة البيع
// هي فاتورة البيع، والمرتجع هو المرتجع، والإضافة هي الإضافة.
// الفرق الوحيد: البيانات من لقطة الجهاز والحفظ في الطابور.
// ============================================================

export default function OfflineBar({ offline }) {
  const t = useTranslations("Offline");
  const [open, setOpen] = useState(false);
  const { online, pendingCount, syncing, syncNow, snapshot, lastSync } = offline;

  const onSync = async () => {
    const results = await syncNow();
    const ok = results.filter((r) => r.ok).length;
    const bad = results.length - ok;
    if (ok) message.success(t("Synced", { n: ok }));
    if (bad) message.warning(t("SyncFailed", { n: bad }));
    const conflicts = results.reduce((s, r) => s + (r.conflicts?.length ?? 0), 0);
    if (conflicts) message.warning(t("Conflicts", { n: conflicts }));
  };

  return (
    <>
      <Space size={6} wrap>
        <Tag color={online ? "green" : "red"} icon={online ? <WifiOutlined /> : <DisconnectOutlined />}>
          {online ? t("Online") : t("Offline")}
        </Tag>
        {pendingCount > 0 && <Tag color="orange">{t("Pending", { n: pendingCount })}</Tag>}
        {pendingCount > 0 && (
          <Button size="small" icon={<CloudSyncOutlined />} loading={syncing} disabled={!online} onClick={onSync}>
            {syncing ? t("Syncing") : t("SyncNow")}
          </Button>
        )}
        <Button size="small" onClick={() => setOpen(true)}>
          {t("OfflineForms")}
        </Button>
      </Space>
      <Modal
        open={open}
        onCancel={() => setOpen(false)}
        footer={null}
        width={1100}
        title={t("OfflineForms")}
        destroyOnHidden
      >
        <Space direction="vertical" style={{ width: "100%" }} size={8}>
          {snapshot ? (
            <Alert type="info" showIcon message={t("SnapshotAt", { time: new Date(snapshot.takenAt).toLocaleString() })} />
          ) : (
            <Alert type="warning" showIcon message={t("NoSnapshot")} />
          )}
          {pendingCount > 0 && <Alert type="warning" showIcon message={t("ClearWarning")} />}
          {lastSync && <div>{t("LastSync", { time: new Date(lastSync).toLocaleString() })}</div>}
          <Tabs
            items={[
              // التبويبات بنفس صلاحيات المستخدم المسجل
              ...(offline.permissions?.productsCreate !== false ? [{ key: "product", label: t("AddProduct"), children: <ProductForm offline={offline} /> }] : []),
              ...(offline.permissions?.customersCreate !== false ? [{ key: "customer", label: t("AddCustomer"), children: <PartyForm offline={offline} kind="customer" /> }] : []),
              ...(offline.permissions?.suppliersCreate !== false ? [{ key: "supplier", label: t("AddSupplier"), children: <PartyForm offline={offline} kind="supplier" /> }] : []),
              ...(offline.permissions?.salesCreate !== false ? [{ key: "sale", label: t("SaleInvoice"), children: <DocForm offline={offline} kind="sale" /> }] : []),
              ...(offline.permissions?.purchasesCreate !== false ? [{ key: "purchase", label: t("PurchaseInvoice"), children: <DocForm offline={offline} kind="purchase" /> }] : []),
              ...(offline.permissions?.saleReturnCreate !== false ? [{ key: "saleReturn", label: t("SaleReturn"), children: <ReturnForm offline={offline} kind="saleReturn" /> }] : []),
              ...(offline.permissions?.purchaseReturnCreate !== false ? [{ key: "purchaseReturn", label: t("PurchaseReturn"), children: <ReturnForm offline={offline} kind="purchaseReturn" /> }] : []),
            ]}
          />
        </Space>
      </Modal>
    </>
  );
}

export function ProductForm({ offline }) {
  const t = useTranslations("Offline");
  const tAlerts = useTranslations("Alerts");
  const [form] = Form.useForm();
  const snap = offline.snapshot;
  const save = async (v) => {
    const tempId = await offline.nextTempId();
    await offline.queue(
      "product",
      {
        code: v.code || "",
        arName: v.arName,
        enName: v.enName || v.arName,
        categoryId: v.categoryId ?? null,
        baseUnitId: v.baseUnitId,
        cost: Number(v.cost || 0),
        price: Number(v.price || 0),
        taxRate: Number(v.taxRate ?? 15),
        isPriceIncludeTax: Boolean(v.isPriceIncludeTax),
        startStock: Number(v.startStock || 0),
      },
      { tempId },
    );
    message.success(t("Queued", { number: v.arName }));
    form.resetFields();
  };
  return (
    <Card size="small">
      <Form form={form} layout="vertical" onFinish={save} initialValues={{ taxRate: 15, isPriceIncludeTax: true }}>
        <Row gutter={[12, 0]}>
          <Col xs={24} md={8}><Form.Item name="arName" label={t("NameAr")} rules={[{ required: true, whitespace: true, message: tAlerts("RequiredField") }]}><Input /></Form.Item></Col>
          <Col xs={24} md={8}><Form.Item name="enName" label={t("NameEn")}><Input /></Form.Item></Col>
          <Col xs={12} md={4}><Form.Item name="code" label={t("Code")}><Input /></Form.Item></Col>
          <Col xs={12} md={4}>
            <Form.Item name="categoryId" label={t("Category")}>
              <Select allowClear options={(snap?.categories ?? []).map((c) => ({ value: c.id, label: c.arName }))} />
            </Form.Item>
          </Col>
          <Col xs={12} md={4}>
            <Form.Item name="baseUnitId" label={t("Unit")} rules={[{ required: true, message: tAlerts("RequiredField") }]}>
              <Select options={(snap?.units ?? []).map((u) => ({ value: u.id, label: u.arName }))} />
            </Form.Item>
          </Col>
          <Col xs={12} md={4}><Form.Item name="cost" label={t("Cost")} rules={[{ required: true, message: tAlerts("RequiredField") }]}><InputNumber min={0} style={{ width: "100%" }} /></Form.Item></Col>
          <Col xs={12} md={4}><Form.Item name="price" label={t("Price")} rules={[{ required: true, message: tAlerts("RequiredField") }]}><InputNumber min={0} style={{ width: "100%" }} /></Form.Item></Col>
          <Col xs={12} md={4}><Form.Item name="taxRate" label={t("TaxRate")}><InputNumber min={0} max={100} style={{ width: "100%" }} /></Form.Item></Col>
          <Col xs={12} md={4}><Form.Item name="startStock" label={t("OpeningStock")}><InputNumber min={0} style={{ width: "100%" }} /></Form.Item></Col>
          <Col xs={12} md={4}><Form.Item name="isPriceIncludeTax" label={t("PriceIncludesTax")} valuePropName="checked"><Switch /></Form.Item></Col>
        </Row>
        <Button type="primary" size="large" icon={<SaveOutlined />} htmlType="submit">{t("SaveOffline")}</Button>
      </Form>
    </Card>
  );
}

export function PartyForm({ offline, kind }) {
  const t = useTranslations("Offline");
  const tAlerts = useTranslations("Alerts");
  const [form] = Form.useForm();
  const save = async (v) => {
    const tempId = await offline.nextTempId();
    await offline.queue(
      kind,
      { arName: v.arName, enName: v.enName || v.arName, phone: v.phone || null },
      { tempId },
    );
    message.success(t("Queued", { number: v.arName }));
    form.resetFields();
  };
  return (
    <Card size="small">
      <Form form={form} layout="vertical" onFinish={save}>
        <Row gutter={[12, 0]}>
          <Col xs={24} md={8}><Form.Item name="arName" label={t("NameAr")} rules={[{ required: true, whitespace: true, message: tAlerts("RequiredField") }]}><Input /></Form.Item></Col>
          <Col xs={24} md={8}><Form.Item name="enName" label={t("NameEn")}><Input /></Form.Item></Col>
          <Col xs={24} md={8}><Form.Item name="phone" label={t("Phone")}><Input /></Form.Item></Col>
        </Row>
        <Button type="primary" size="large" icon={<SaveOutlined />} htmlType="submit">{t("SaveOffline")}</Button>
      </Form>
    </Card>
  );
}

// بحث الصنف من لقطة الجهاز بنفس خانة البحث بتاعة شاشة البيع/الشراء
const snapshotSearch = (offline) => async (q) => ({
  success: true,
  data: offline.search(q),
});

let lineSeq = 0;

export function DocForm({ offline, kind }) {
  const t = useTranslations("Offline");
  const tP = useTranslations("Purchases");
  const tAlerts = useTranslations("Alerts");
  const locale = useLocale();
  const [form] = Form.useForm();
  const [lines, setLines] = useState([]);
  const [payments, setPayments] = useState(null);
  const [discount, setDiscount] = useState({ type: "amount", value: 0 });
  const isSale = kind === "sale";
  const customerId = Form.useWatch("customerId", form);
  const nameOf = (x) => (locale === "ar" ? x.arName : x.enName || x.arName);

  const addProduct = (product, unitId, options = {}) => {
    const unit = product.units.find((u) => u.unit.id === unitId) ?? product.units[0];
    const addQty = Number(options?.qty) > 0 ? Number(options.qty) : 1;
    setLines((prev) => {
      const found = prev.find((l) => l.productId === product.id && l.unitId === unit.unit.id);
      if (found) {
        return prev.map((l) => (l === found ? { ...l, qty: l.qty + addQty } : l));
      }
      return [
        ...prev,
        {
          key: `o${++lineSeq}`,
          productId: product.id,
          unitId: unit.unit.id,
          factor: unit.factor,
          arName: product.arName,
          enName: product.enName,
          code: product.code,
          stock: product.stock,
          units: product.units,
          qty: addQty,
          price: isSale ? Number(unit.price || 0) : Number(product.cost || 0),
          taxRate: Number(product.taxRate || 0),
          taxMode: product.priceIncludesTax ? "inclusive" : "exclusive",
          discountType: "amount",
          discountValue: 0,
        },
      ];
    });
  };

  const { lines: calcLines, totals } = useMemo(
    () =>
      calcInvoice({
        items: lines,
        taxMode: isSale ? "exclusive" : (offline.snapshot?.purchaseTaxMode ?? "exclusive"),
        discountType: discount.type,
        discountValue: discount.value,
      }),
    [lines, discount, isSale, offline.snapshot],
  );

  const save = async (v) => {
    // نفس تحققات الشاشات الأونلاين قبل الحفظ في الطابور
    if (!v.date) return message.error(tAlerts("RequiredField"));
    if (!isSale) {
      if (!v.supplierId) return message.error(tAlerts("RequiredField"));
      if (!String(v.supplierInvoiceNo ?? "").trim())
        return message.error(tAlerts("RequiredField"));
      if (!v.supplierInvoiceDate) return message.error(tAlerts("RequiredField"));
      if (v.date < v.supplierInvoiceDate)
        return message.error(tAlerts("DateBeforeSupplierInvoice"));
    }
    if (!lines.length) return message.error(tAlerts("NoItems"));
    if (lines.some((l) => !(Number(l.qty) > 0)))
      return message.error(tP("QtyRequired"));
    if (lines.some((l) => l.price == null || !(Number(l.price) >= 0)))
      return message.error(tAlerts("RequiredField"));
    // الشراء أونلاين: طريقة الدفع إلزامية دايماً، البيع لو فيه مبلغ مستحق
    if (payments === null && (!isSale || totals.total > 0)) {
      return message.error(tP("ChoosePaymentMethod"));
    }
    if ((payments ?? []).some((p) => !p.paymentMethodId)) {
      return message.error(tP("ChoosePaymentMethod"));
    }
    if ((payments ?? []).some((p) => !(Number(p.amount) > 0))) {
      return message.error(tP("PaymentAmountRequired"));
    }
    const paid = (payments ?? []).reduce((s, p) => s + Number(p.amount || 0), 0);
    if (paid > totals.total + 0.005) {
      return message.error(tP("PaidExceedsTotal"));
    }
    if (isSale && paid < totals.total - 0.005 && !v.customerId) {
      return message.error(tAlerts("CustomerRequiredForCredit"));
    }
    if (isSale) {
      const violations = offlineStockViolations(offline.products, lines);
      if (violations.length) {
        const x = violations[0];
        return message.error(t("StockCap", { name: x.arName, available: x.available, wanted: x.wanted }));
      }
    }
    const items = lines.map(({ productId, unitId, factor, qty, price }) => ({
      productId, unitId, factor, qty, price,
    }));
    const payRows = (payments ?? [])
      .filter((p) => p.paymentMethodId && Number(p.amount) > 0)
      .map((p) => ({ paymentMethodId: p.paymentMethodId, amount: Number(p.amount), reference: p.reference || undefined }));
    const tempId = await offline.nextTempId();
    const entry = isSale
      ? await offline.queue("sale", {
          source: "invoice",
          customerId: v.customerId ?? null,
          date: v.date ?? today(),
          deliveryDate: offline.showDeliveryDate ? (v.deliveryDate ?? null) : null,
          notes: v.notes || undefined,
          discountType: discount.type,
          discountValue: Number(discount.value) || 0,
          items,
          payments: payRows,
        }, { tempId })
      : await offline.queue("purchase", {
          supplierId: v.supplierId,
          supplierInvoiceNo: v.supplierInvoiceNo,
          supplierInvoiceDate: v.supplierInvoiceDate ?? today(),
          date: v.date ?? today(),
          notes: v.notes || undefined,
          taxMode: offline.snapshot?.purchaseTaxMode ?? "exclusive",
          discountType: discount.type,
          discountValue: Number(discount.value) || 0,
          items,
          payments: payRows,
        }, { tempId });
    message.success(t("Queued", { number: entry.tempNumber }));
    setLines([]);
    setPayments(null);
    setDiscount({ type: "amount", value: 0 });
    form.resetFields();
  };

  const columns = [
    {
      title: t("Product"),
      render: (_, l) => (
        <>
          <div className="pur-line__name">{nameOf(l)}</div>
          <div className="pur-line__code">
            {l.code} · {t("Available")}: {l.stock}
          </div>
        </>
      ),
    },
    {
      title: t("Unit"),
      width: 130,
      render: (_, l) => (
        <Select
          value={l.unitId}
          style={{ width: "100%" }}
          options={l.units.map((u) => ({ value: u.unit.id, label: nameOf(u.unit) }))}
          onChange={(unitId) => {
            const unit = l.units.find((u) => u.unit.id === unitId);
            setLines((prev) =>
              prev.map((x) =>
                x.key === l.key
                  ? { ...x, unitId, factor: unit.factor, price: isSale ? Number(unit.price || 0) : x.price }
                  : x,
              ),
            );
          }}
        />
      ),
    },
    {
      title: t("Qty"),
      width: 120,
      render: (_, l) => (
        <InputNumber
          min={0.001}
          value={l.qty}
          style={{ width: "100%" }}
          onChange={(qty) =>
            setLines((prev) => prev.map((x) => (x.key === l.key ? { ...x, qty: qty ?? 1 } : x)))
          }
        />
      ),
    },
    {
      title: t("Price"),
      width: 130,
      render: (_, l) => (
        <InputNumber
          min={0}
          value={l.price}
          style={{ width: "100%" }}
          onChange={(price) =>
            setLines((prev) => prev.map((x) => (x.key === l.key ? { ...x, price: price ?? 0 } : x)))
          }
        />
      ),
    },
    {
      title: t("Total"),
      width: 120,
      render: (_, l) => {
        const c = calcLines.find((x) => x.key === l.key);
        return <bdi>{(c?.total ?? 0).toFixed(2)}</bdi>;
      },
    },
    {
      title: "",
      width: 48,
      render: (_, l) => (
        <Button
          danger
          type="text"
          icon={<DeleteOutlined />}
          onClick={() => setLines((prev) => prev.filter((x) => x.key !== l.key))}
        />
      ),
    },
  ];

  return (
    <Form form={form} layout="vertical" requiredMark={false} onFinish={save} initialValues={{ date: today() }}>
      <Card size="small" className="mb-3">
        <Row gutter={[12, 0]}>
          {isSale ? (
            <Col xs={24} md={8}>
              <Form.Item name="customerId" label={t("Customer")}>
                <Select
                  showSearch
                  allowClear
                  optionFilterProp="label"
                  placeholder={t("CashCustomer")}
                  options={offline.customers.map((c) => ({ value: c.id, label: nameOf(c) }))}
                />
              </Form.Item>
            </Col>
          ) : (
            <>
              <Col xs={24} md={8}>
                <Form.Item name="supplierId" label={t("Supplier")} rules={[{ required: true, message: tAlerts("RequiredField") }]}>
                  <Select
                    showSearch
                    optionFilterProp="label"
                    options={offline.suppliers.map((c) => ({ value: c.id, label: nameOf(c) }))}
                  />
                </Form.Item>
              </Col>
              <Col xs={12} md={4}>
                <Form.Item name="supplierInvoiceNo" label={t("SupplierInvoiceNo")} rules={[{ required: true, whitespace: true, message: tAlerts("RequiredField") }, { max: 50, message: tAlerts("TextTooLong") }]}>
                  <Input maxLength={50} />
                </Form.Item>
              </Col>
              <Col xs={12} md={4}>
                <Form.Item name="supplierInvoiceDate" label={t("SupplierInvoiceDate")} rules={[{ required: true, message: tAlerts("RequiredField") }]}>
                  <DayPicker />
                </Form.Item>
              </Col>
            </>
          )}
          <Col xs={12} md={4}>
            <Form.Item name="date" label={t("Date")} rules={[{ required: true, message: tAlerts("RequiredField") }]}>
              <DayPicker max={today()} />
            </Form.Item>
          </Col>
          {isSale && offline.showDeliveryDate && (
            <Col xs={12} md={4}>
              <Form.Item name="deliveryDate" label={t("DeliveryDate")}>
                <DayPicker allowClear />
              </Form.Item>
            </Col>
          )}
          <Col xs={24} md={isSale ? 8 : 4}>
            <Form.Item name="notes" label={t("Notes")} className="mb-2">
              <Input.TextArea rows={1} autoSize={{ minRows: 1, maxRows: 3 }} maxLength={500} />
            </Form.Item>
          </Col>
        </Row>
      </Card>

      <Card size="small" className="mb-3 pur-doc__items">
        <div className="pur-add-bar">
          <div className="pur-add-bar__search">
            <ProductPicker autoFocus onAdd={addProduct} searchAction={snapshotSearch(offline)} />
          </div>
        </div>
        <Table
          className="mt-2 pur-doc__table"
          size="small"
          bordered
          rowKey="key"
          columns={columns}
          dataSource={lines}
          pagination={false}
          scroll={{ x: 760 }}
          locale={{ emptyText: tP("NoItemsYet") }}
        />
      </Card>

      <Row gutter={[12, 12]} className="pur-doc__bottom">
        <Col xs={24} lg={14}>
          <Card size="small" title={tP("Payments")} className="h-full">
            <PaymentsEditor
              methods={offline.snapshot?.methods ?? []}
              creditMethod={offline.snapshot?.creditMethod ?? null}
              allowCredit={isSale ? Boolean(customerId) : true}
              total={totals.total}
              value={payments}
              onChange={setPayments}
            />
          </Card>
        </Col>
        <Col xs={24} lg={10}>
          <Card size="small" title={tP("Totals")} className="h-full">
            <div className="pur-invoice-discount">
              <span>{tP("InvoiceDiscount")}</span>
              <DiscountInput
                type={discount.type}
                value={discount.value}
                onChange={(type, value) => setDiscount({ type, value })}
              />
            </div>
            <TotalsSummary
              totals={totals}
              taxMode={isSale ? "exclusive" : (offline.snapshot?.purchaseTaxMode ?? "exclusive")}
            />
          </Card>
        </Col>
      </Row>

      <Card size="small" className="mt-3 pur-doc__actions">
        <Button type="primary" size="large" icon={<SaveOutlined />} htmlType="submit">
          {t("SaveOffline")}
        </Button>
      </Card>
    </Form>
  );
}

export function ReturnForm({ offline, kind }) {
  const t = useTranslations("Offline");
  const tP = useTranslations("Purchases");
  const tAlerts = useTranslations("Alerts");
  const [payments, setPayments] = useState(null);
  const [date, setDate] = useState(today());
  const isSale = kind === "saleReturn";
  const docs = useMemo(() => {
    const fromSnap = (isSale ? offline.snapshot?.recentSales : offline.snapshot?.recentPurchases) ?? [];
    const fromQueue = offline.entries
      .filter((e) => e.kind === (isSale ? "sale" : "purchase"))
      .map((e) => ({
        id: e.tempId,
        customerId: e.payload.customerId ?? null,
        date: e.payload.date ?? null,
        number: e.tempNumber,
        docCode: null,
        items: (e.payload.items ?? []).map((l) => ({
          id: null,
          productId: l.productId,
          unitId: l.unitId,
          qty: l.qty,
          factor: l.factor ?? 1,
          price: l.price,
          arName: offline.products.find((p) => p.id === l.productId)?.arName ?? "",
        })),
      }));
    return [...fromQueue, ...fromSnap];
  }, [offline, isSale]);
  const [docId, setDocId] = useState(null);
  const [qtys, setQtys] = useState({});
  const doc = docs.find((d) => d.id === docId);
  const docItems = (doc?.items ?? []).map((l, i) => ({
    ...l,
    _key: `${l.id ?? "temp"}:${l.productId}:${l.unitId}:${i}`,
  }));
  const total = docItems.reduce(
    (s, l) => s + Number(qtys[l._key] || 0) * Number(l.price || 0),
    0,
  );

  const save = async () => {
    // نفس تحققات مرتجع الأونلاين قبل الحفظ في الطابور
    if (!doc) return message.error(t("Required"));
    if (!date) return message.error(tAlerts("RequiredField"));
    if (doc.date && date < String(doc.date).slice(0, 10))
      return message.error(tAlerts("DateBeforeOriginal"));
    const chosen = docItems.filter((l) => Number(qtys[l._key]) > 0);
    if (!chosen.length) return message.error(tP("ChooseItemsToReturn"));
    if (chosen.some((l) => Number(qtys[l._key]) > Number(l.qty)))
      return message.error(tAlerts("ReturnQtyExceeded"));
    const items = chosen.map((l) => ({
      itemId: l.id ?? null,
      productId: l.productId,
      unitId: l.unitId,
      factor: l.factor,
      qty: Number(qtys[l._key]),
    }));
    // طريقة الدفع إلزامية زي الأونلاين (مرتجع الشراء دايماً، البيع لو فيه رد)
    if (payments === null && (!isSale || total > 0))
      return message.error(tP("ChoosePaymentMethod"));
    if ((payments ?? []).some((p) => !p.paymentMethodId))
      return message.error(tP("ChoosePaymentMethod"));
    if ((payments ?? []).some((p) => !(Number(p.amount) > 0)))
      return message.error(tP("PaymentAmountRequired"));
    const paid = (payments ?? []).reduce((s, p) => s + Number(p.amount || 0), 0);
    if (paid > total + 0.005) return message.error(tP("PaidExceedsTotal"));
    if (isSale && paid < total - 0.005 && !doc.customerId)
      return message.error(tAlerts("CashCustomerFullRefund"));
    const payRows = (payments ?? [])
      .filter((p) => p.paymentMethodId && Number(p.amount) > 0)
      .map((p) => ({ paymentMethodId: p.paymentMethodId, amount: Number(p.amount), reference: p.reference || undefined }));
    if (!isSale) {
      const violations = offlineStockViolations(offline.products, items);
      if (violations.length) {
        const x = violations[0];
        return message.error(t("StockCap", { name: x.arName, available: x.available, wanted: x.wanted }));
      }
    }
    const tempId = await offline.nextTempId();
    const entry = await offline.queue(
      kind,
      isSale
        ? { saleId: doc.id, date, items, payments: payRows }
        : { purchaseId: doc.id, date, items, payments: payRows },
      { tempId },
    );
    message.success(t("Queued", { number: entry.tempNumber }));
    setDocId(null);
    setQtys({});
    setPayments(null);
  };

  return (
    <>
      <Card size="small" className="mb-3">
        <Form layout="vertical" requiredMark={false}>
          <Row gutter={[12, 0]}>
            <Col xs={24} md={10}>
              <Form.Item label={t("OriginalInvoice")}>
                <Select
                  showSearch
                  optionFilterProp="label"
                  value={docId}
                  onChange={setDocId}
                  options={docs.map((d) => ({
                    value: d.id,
                    label: d.docCode ? `${d.docCode}-${d.number}` : String(d.number),
                  }))}
                />
              </Form.Item>
            </Col>
            <Col xs={12} md={4}>
              <Form.Item label={t("Date")} required>
                <DayPicker value={date} onChange={setDate} max={today()} />
              </Form.Item>
            </Col>
          </Row>
        </Form>
      </Card>
      <Card size="small" className="mb-3 pur-doc__items">
        <Table
          size="small"
          bordered
          rowKey="_key"
          pagination={false}
          scroll={{ x: 640 }}
          locale={{ emptyText: tP("NoItemsYet") }}
          dataSource={docItems}
          columns={[
            {
              title: t("Product"),
              render: (_, l) => <div className="pur-line__name">{l.arName}</div>,
            },
            { title: t("Qty"), width: 110, render: (_, l) => l.qty },
            {
              title: t("Price"),
              width: 120,
              render: (_, l) => <bdi>{Number(l.price || 0).toFixed(2)}</bdi>,
            },
            {
              title: t("ReturnQty"),
              width: 150,
              render: (_, l) => (
                <InputNumber
                  min={0}
                  max={l.qty}
                  value={qtys[l._key] ?? 0}
                  style={{ width: "100%" }}
                  onChange={(v) => setQtys((prev) => ({ ...prev, [l._key]: v ?? 0 }))}
                />
              ),
            },
            {
              title: t("Total"),
              width: 120,
              render: (_, l) => (
                <bdi>{(Number(qtys[l._key] || 0) * Number(l.price || 0)).toFixed(2)}</bdi>
              ),
            },
          ]}
        />
      </Card>
      <Card size="small" className="mb-3" title={tP("Payments")}>
        <PaymentsEditor
          methods={offline.snapshot?.methods ?? []}
          creditMethod={offline.snapshot?.creditMethod ?? null}
          allowCredit={isSale ? Boolean(doc?.customerId) : true}
          total={total}
          value={payments}
          onChange={setPayments}
        />
      </Card>
      <Card size="small" className="pur-doc__actions">
        <Space wrap>
          <Button type="primary" size="large" icon={<SaveOutlined />} onClick={save}>
            {t("SaveOffline")}
          </Button>
          <strong>
            {t("Total")}: <bdi>{total.toFixed(2)}</bdi>
          </strong>
        </Space>
      </Card>
    </>
  );
}
