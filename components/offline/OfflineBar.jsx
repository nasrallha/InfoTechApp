"use client";

import { useMemo, useState } from "react";
import {
  Alert,
  Button,
  DatePicker,
  Form,
  Input,
  InputNumber,
  Modal,
  Select,
  Space,
  Switch,
  Tabs,
  Tag,
} from "antd";
import { CloudSyncOutlined, DisconnectOutlined, WifiOutlined } from "@ant-design/icons";
import { useTranslations } from "next-intl";
import dayjs from "dayjs";
import { message } from "@/components/common/feedback";
import { offlineStockViolations } from "@/lib/offline-queue";

// ============================================================
// شريط حالة الأوفلاين في الكاشير + نماذج العمليات الأوفلاين:
// إضافة صنف/عميل/مورد، فاتورة بيع/شراء، مرتجع بيع/شراء.
// كلها تدخل طابور الجهاز وتتزامن بترتيب الاعتماديات،
// والرصيد المحلي حد صلب للبيع ومرتجع الشراء.
// ============================================================

const today = () => dayjs().format("YYYY-MM-DD");

export default function OfflineBar({ offline }) {
  const t = useTranslations("Offline");
  const [open, setOpen] = useState(false);
  const {
    online, pendingCount, syncing, syncNow, snapshot, lastSync,
  } = offline;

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
        width={760}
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
              { key: "product", label: t("AddProduct"), children: <ProductForm offline={offline} /> },
              { key: "customer", label: t("AddCustomer"), children: <PartyForm offline={offline} kind="customer" /> },
              { key: "supplier", label: t("AddSupplier"), children: <PartyForm offline={offline} kind="supplier" /> },
              { key: "sale", label: t("SaleInvoice"), children: <DocForm offline={offline} kind="sale" /> },
              { key: "purchase", label: t("PurchaseInvoice"), children: <DocForm offline={offline} kind="purchase" /> },
              { key: "saleReturn", label: t("SaleReturn"), children: <ReturnForm offline={offline} kind="saleReturn" /> },
              { key: "purchaseReturn", label: t("PurchaseReturn"), children: <ReturnForm offline={offline} kind="purchaseReturn" /> },
            ]}
          />
        </Space>
      </Modal>
    </>
  );
}

export function ProductForm({ offline }) {
  const t = useTranslations("Offline");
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
    <Form form={form} layout="vertical" onFinish={save} initialValues={{ taxRate: 15, isPriceIncludeTax: true }}>
      <Space wrap>
        <Form.Item name="arName" label={t("NameAr")} rules={[{ required: true }]}><Input /></Form.Item>
        <Form.Item name="enName" label={t("NameEn")}><Input /></Form.Item>
        <Form.Item name="code" label={t("Code")}><Input /></Form.Item>
        <Form.Item name="categoryId" label={t("Category")}>
          <Select allowClear style={{ width: 180 }} options={(snap?.categories ?? []).map((c) => ({ value: c.id, label: c.arName }))} />
        </Form.Item>
        <Form.Item name="baseUnitId" label={t("Unit")} rules={[{ required: true }]}>
          <Select style={{ width: 140 }} options={(snap?.units ?? []).map((u) => ({ value: u.id, label: u.arName }))} />
        </Form.Item>
        <Form.Item name="cost" label={t("Cost")}><InputNumber min={0} /></Form.Item>
        <Form.Item name="price" label={t("Price")} rules={[{ required: true }]}><InputNumber min={0} /></Form.Item>
        <Form.Item name="taxRate" label={t("TaxRate")}><InputNumber min={0} max={100} /></Form.Item>
        <Form.Item name="startStock" label={t("OpeningStock")}><InputNumber min={0} /></Form.Item>
        <Form.Item name="isPriceIncludeTax" label={t("PriceIncludesTax")} valuePropName="checked"><Switch /></Form.Item>
      </Space>
      <Button type="primary" htmlType="submit">{t("SaveOffline")}</Button>
    </Form>
  );
}

export function PartyForm({ offline, kind }) {
  const t = useTranslations("Offline");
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
    <Form form={form} layout="vertical" onFinish={save}>
      <Space wrap>
        <Form.Item name="arName" label={t("NameAr")} rules={[{ required: true }]}><Input /></Form.Item>
        <Form.Item name="enName" label={t("NameEn")}><Input /></Form.Item>
        <Form.Item name="phone" label={t("Phone")}><Input /></Form.Item>
      </Space>
      <Button type="primary" htmlType="submit">{t("SaveOffline")}</Button>
    </Form>
  );
}

// سطور مستند (بيع/شراء): صنف من اللقطة + كمية + سعر
function useLines(offline) {
  const [lines, setLines] = useState([]);
  const [productId, setProductId] = useState(null);
  const [qty, setQty] = useState(1);
  const [price, setPrice] = useState(0);
  const product = offline.products.find((p) => p.id === productId);
  const add = () => {
    if (!product || !(qty > 0)) return;
    setLines((prev) => [
      ...prev,
      {
        productId: product.id,
        unitId: product.units[0].unit.id,
        factor: product.units[0].factor,
        arName: product.arName,
        qty: Number(qty),
        price: Number(price),
      },
    ]);
    setProductId(null);
    setQty(1);
  };
  const total = lines.reduce((s, l) => s + l.qty * l.price, 0);
  return { lines, setLines, productId, setProductId, qty, setQty, price, setPrice, product, add, total };
}

function LineEditor({ offline, state, priceOf }) {
  const t = useTranslations("Offline");
  return (
    <Space direction="vertical" style={{ width: "100%" }}>
      <Space wrap>
        <Select
          showSearch
          optionFilterProp="label"
          style={{ width: 280 }}
          placeholder={t("Product")}
          value={state.productId}
          onChange={(id) => {
            state.setProductId(id);
            const p = offline.products.find((x) => x.id === id);
            if (p) state.setPrice(priceOf(p));
          }}
          options={offline.products.map((p) => ({
            value: p.id,
            label: `${p.arName} (${t("Available")}: ${p.stock})`,
          }))}
        />
        <InputNumber min={0.001} value={state.qty} onChange={(v) => state.setQty(v ?? 1)} addonBefore={t("Qty")} />
        <InputNumber min={0} value={state.price} onChange={(v) => state.setPrice(v ?? 0)} addonBefore={t("Price")} />
        <Button onClick={state.add}>{t("AddLine")}</Button>
      </Space>
      {state.lines.map((l, i) => (
        <div key={i}>
          {l.arName} × {l.qty} = {(l.qty * l.price).toFixed(2)}{" "}
          <Button size="small" danger type="link" onClick={() => state.setLines(state.lines.filter((_, x) => x !== i))}>×</Button>
        </div>
      ))}
      <strong>{t("Total")}: {state.total.toFixed(2)}</strong>
    </Space>
  );
}

export function DocForm({ offline, kind }) {
  const t = useTranslations("Offline");
  const [form] = Form.useForm();
  const state = useLines(offline);
  const isSale = kind === "sale";
  const save = async (v) => {
    if (!state.lines.length) return message.warning(t("Required"));
    if (isSale) {
      // حد صلب: ما يتباعش أكتر من الرصيد المحلي
      const violations = offlineStockViolations(offline.products, state.lines);
      if (violations.length) {
        const x = violations[0];
        return message.error(t("StockCap", { name: x.arName, available: x.available, wanted: x.wanted }));
      }
    }
    const payments =
      v.paymentMethodId && Number(v.paid) > 0
        ? [{ paymentMethodId: v.paymentMethodId, amount: Number(v.paid) }]
        : [];
    const items = state.lines.map(({ productId, unitId, factor, qty, price }) => ({
      productId, unitId, factor, qty, price,
    }));
    const tempId = await offline.nextTempId();
    const entry = isSale
      ? await offline.queue("sale", {
          source: "invoice",
          customerId: v.customerId ?? null,
          date: today(),
          discountType: "amount",
          discountValue: 0,
          items,
          payments,
        }, { tempId })
      : await offline.queue("purchase", {
          supplierId: v.supplierId,
          supplierInvoiceNo: v.supplierInvoiceNo,
          supplierInvoiceDate: v.supplierInvoiceDate?.format("YYYY-MM-DD") ?? today(),
          date: today(),
          taxMode: offline.snapshot?.purchaseTaxMode ?? "exclusive",
          discountType: "amount",
          discountValue: 0,
          items,
          payments,
        }, { tempId });
    message.success(t("Queued", { number: entry.tempNumber }));
    state.setLines([]);
    form.resetFields();
  };
  return (
    <Form form={form} layout="vertical" onFinish={save} initialValues={{ paid: 0 }}>
      <Space wrap>
        {isSale ? (
          <Form.Item name="customerId" label={t("Customer")}>
            <Select allowClear style={{ width: 220 }} placeholder={t("CashCustomer")}
              options={offline.customers.map((c) => ({ value: c.id, label: c.arName }))} />
          </Form.Item>
        ) : (
          <>
            <Form.Item name="supplierId" label={t("Supplier")} rules={[{ required: true }]}>
              <Select style={{ width: 220 }} options={offline.suppliers.map((c) => ({ value: c.id, label: c.arName }))} />
            </Form.Item>
            <Form.Item name="supplierInvoiceNo" label={t("SupplierInvoiceNo")} rules={[{ required: true }]}><Input /></Form.Item>
            <Form.Item name="supplierInvoiceDate" label={t("SupplierInvoiceDate")}><DatePicker /></Form.Item>
          </>
        )}
        <Form.Item name="paymentMethodId" label={t("PaymentMethod")}>
          <Select allowClear style={{ width: 180 }}
            options={(offline.snapshot?.methods ?? []).map((m) => ({ value: m.id, label: m.arName ?? m.name }))} />
        </Form.Item>
        <Form.Item name="paid" label={t("Paid")}><InputNumber min={0} /></Form.Item>
      </Space>
      <LineEditor offline={offline} state={state} priceOf={(p) => (isSale ? p.units[0].price : p.cost)} />
      <Button type="primary" htmlType="submit" style={{ marginTop: 8 }}>{t("SaveOffline")}</Button>
    </Form>
  );
}

export function ReturnForm({ offline, kind }) {
  const t = useTranslations("Offline");
  const isSale = kind === "saleReturn";
  // الفواتير الأصلية: من اللقطة + اللي اتعملت أوفلاين ولسه في الطابور
  const docs = useMemo(() => {
    const fromSnap = (isSale ? offline.snapshot?.recentSales : offline.snapshot?.recentPurchases) ?? [];
    const fromQueue = offline.entries
      .filter((e) => e.kind === (isSale ? "sale" : "purchase"))
      .map((e) => ({
        id: e.tempId,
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

  const save = async () => {
    if (!doc) return message.warning(t("Required"));
    const items = doc.items
      .filter((l) => Number(qtys[l.productId]) > 0)
      .map((l) => ({
        itemId: l.id ?? null,
        productId: l.productId,
        unitId: l.unitId,
        factor: l.factor,
        qty: Number(qtys[l.productId]),
      }));
    if (!items.length) return message.warning(t("Required"));
    if (!isSale) {
      // مرتجع الشراء خروج من المخزون: نفس الحد الصلب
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
        ? { saleId: doc.id, date: today(), items, payments: [] }
        : { purchaseId: doc.id, date: today(), items, payments: [] },
      { tempId },
    );
    message.success(t("Queued", { number: entry.tempNumber }));
    setDocId(null);
    setQtys({});
  };

  return (
    <Space direction="vertical" style={{ width: "100%" }}>
      <Select
        style={{ width: 320 }}
        placeholder={t("OriginalInvoice")}
        value={docId}
        onChange={setDocId}
        options={docs.map((d) => ({
          value: d.id,
          label: d.docCode ? `${d.docCode}-${d.number}` : String(d.number),
        }))}
      />
      {(doc?.items ?? []).map((l) => (
        <Space key={l.productId} wrap>
          <span>{l.arName} ({t("Qty")}: {l.qty})</span>
          <InputNumber
            min={0}
            max={l.qty}
            value={qtys[l.productId] ?? 0}
            onChange={(v) => setQtys((prev) => ({ ...prev, [l.productId]: v ?? 0 }))}
            addonBefore={t("ReturnQty")}
          />
        </Space>
      ))}
      <Button type="primary" onClick={save}>{t("SaveOffline")}</Button>
    </Space>
  );
}
