"use client";

import { useState } from "react";
import { Alert, Button, Card, Input, Space, Table, Tag } from "antd";
import {
  AppstoreOutlined,
  CloudSyncOutlined,
  DesktopOutlined,
  FileDoneOutlined,
  HomeOutlined,
  RollbackOutlined,
  ShoppingCartOutlined,
  ShoppingOutlined,
  TeamOutlined,
  TruckOutlined,
} from "@ant-design/icons";
import { useTranslations, useLocale } from "next-intl";
import { useOffline } from "./useOffline";
import { DocForm, PartyForm, ProductForm, ReturnForm } from "./OfflineBar";
import { message } from "@/components/common/feedback";

// ============================================================
// البرنامج أوفلاين: رئيسية بقائمة الشاشات (مش كاشير إجباري)
// - النت يقطع: المستخدم يختار الشاشة بنفسه
// - الكاشير يظهر بس لو النشاط بيستخدمه (snapshot.cashierEnabled)
// - الدخول والقوائم من غير وردية؛ الوردية من اللقطة لو موجودة
// - التنقل كله جوه الصفحة دي (متخزنة في كاش المتصفح) فالتحديث
//   أوفلاين يفضل شغال، والبيانات من لقطة IndexedDB + الطابور
// ============================================================

export default function OfflineHome({ user, branch, shift }) {
  const t = useTranslations("Offline");
  const locale = useLocale();
  const offline = useOffline({ user, branch, shift });
  const [view, setView] = useState("home");
  const [q, setQ] = useState("");
  const snap = offline.snapshot;
  const name = (x) => (locale === "ar" ? x.arName : x.enName || x.arName);

  const cards = [
    { key: "products", icon: <ShoppingOutlined />, label: t("Products") },
    { key: "sale", icon: <FileDoneOutlined />, label: t("SaleInvoice") },
    { key: "purchase", icon: <ShoppingCartOutlined />, label: t("PurchaseInvoice") },
    { key: "saleReturn", icon: <RollbackOutlined />, label: t("SaleReturn") },
    { key: "purchaseReturn", icon: <RollbackOutlined />, label: t("PurchaseReturn") },
    { key: "customers", icon: <TeamOutlined />, label: t("Customers") },
    { key: "suppliers", icon: <TruckOutlined />, label: t("Suppliers") },
    {
      key: "sync",
      icon: <CloudSyncOutlined />,
      label: t("InvoicesSync"),
      badge: offline.pendingCount || null,
    },
    // الكاشير بس لو النظام/النشاط مفعّله
    ...(snap?.cashierEnabled
      ? [{ key: "pos", icon: <DesktopOutlined />, label: t("Cashier") }]
      : []),
  ];

  const filtered = (rows) =>
    rows.filter(
      (r) =>
        !q ||
        `${r.arName ?? ""} ${r.enName ?? ""} ${r.code ?? ""} ${r.phone ?? ""}`
          .toLowerCase()
          .includes(q.toLowerCase()),
    );

  const kindLabel = {
    product: t("AddProduct"),
    customer: t("AddCustomer"),
    supplier: t("AddSupplier"),
    sale: t("SaleInvoice"),
    purchase: t("PurchaseInvoice"),
    saleReturn: t("SaleReturn"),
    purchaseReturn: t("PurchaseReturn"),
  };

  const onSync = async () => {
    const results = await offline.syncNow();
    const ok = results.filter((r) => r.ok).length;
    const bad = results.length - ok;
    if (ok) message.success(t("Synced", { n: ok }));
    if (bad) message.warning(t("SyncFailed", { n: bad }));
  };

  const listView = (rows, columns, addView) => (
    <Space direction="vertical" style={{ width: "100%" }} size={10}>
      <Space wrap>
        <Input.Search
          allowClear
          style={{ width: 280 }}
          placeholder={t("Search")}
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        <Button type="primary" onClick={() => setView(addView)}>
          {t("Add")}
        </Button>
      </Space>
      <Table
        size="small"
        rowKey="id"
        pagination={{ pageSize: 20 }}
        dataSource={filtered(rows)}
        columns={columns}
        scroll={{ x: true }}
      />
    </Space>
  );

  const tempTag = (r) =>
    r.offlineTemp ? <Tag color="orange">{t("TempRecord")}</Tag> : null;

  const views = {
    home: (
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fill,minmax(150px,1fr))",
          gap: 12,
        }}
      >
        {cards.map((c) => (
          <Card
            key={c.key}
            hoverable
            onClick={() =>
              c.key === "pos"
                ? (window.location.href = `/${locale}/pos`)
                : setView(c.key)
            }
            styles={{ body: { textAlign: "center", padding: 18 } }}
          >
            <div style={{ fontSize: 30, color: "#1d4ed8" }}>{c.icon}</div>
            <div style={{ fontWeight: 600, marginTop: 8 }}>{c.label}</div>
            {c.badge ? (
              <Tag color="orange" style={{ marginTop: 6 }}>
                {t("Pending", { n: c.badge })}
              </Tag>
            ) : null}
          </Card>
        ))}
      </div>
    ),
    products: listView(
      offline.products,
      [
        { title: t("Code"), dataIndex: "code" },
        {
          title: t("Product"),
          render: (_, r) => (
            <>
              {name(r)} {tempTag(r)}
            </>
          ),
        },
        { title: t("Available"), dataIndex: "stock" },
        {
          title: t("Price"),
          render: (_, r) => r.units?.[0]?.price ?? "",
        },
      ],
      "addProduct",
    ),
    customers: listView(
      offline.customers,
      [
        { title: t("Code"), dataIndex: "code" },
        {
          title: t("Customer"),
          render: (_, r) => (
            <>
              {name(r)} {tempTag(r)}
            </>
          ),
        },
        { title: t("Phone"), dataIndex: "phone" },
      ],
      "addCustomer",
    ),
    suppliers: listView(
      offline.suppliers,
      [
        { title: t("Code"), dataIndex: "code" },
        {
          title: t("Supplier"),
          render: (_, r) => (
            <>
              {name(r)} {tempTag(r)}
            </>
          ),
        },
        { title: t("Phone"), dataIndex: "phone" },
      ],
      "addSupplier",
    ),
    addProduct: <ProductForm offline={offline} />,
    addCustomer: <PartyForm offline={offline} kind="customer" />,
    addSupplier: <PartyForm offline={offline} kind="supplier" />,
    sale: <DocForm offline={offline} kind="sale" />,
    purchase: <DocForm offline={offline} kind="purchase" />,
    saleReturn: <ReturnForm offline={offline} kind="saleReturn" />,
    purchaseReturn: <ReturnForm offline={offline} kind="purchaseReturn" />,
    sync: (
      <Space direction="vertical" style={{ width: "100%" }} size={10}>
        <Space wrap>
          <Tag color={offline.online ? "green" : "red"}>
            {offline.online ? t("Online") : t("Offline")}
          </Tag>
          <Tag color="orange">{t("Pending", { n: offline.pendingCount })}</Tag>
          {offline.lastSync && (
            <span>
              {t("LastSync", {
                time: new Date(offline.lastSync).toLocaleString(),
              })}
            </span>
          )}
          <Button
            type="primary"
            icon={<CloudSyncOutlined />}
            loading={offline.syncing}
            disabled={!offline.online || !offline.pendingCount}
            onClick={onSync}
          >
            {t("SyncNow")}
          </Button>
        </Space>
        {offline.pendingCount > 0 && (
          <Alert type="warning" showIcon message={t("ClearWarning")} />
        )}
        <Table
          size="small"
          rowKey="uuid"
          pagination={false}
          dataSource={offline.entries}
          scroll={{ x: true }}
          columns={[
            {
              title: t("Operation"),
              render: (_, r) => kindLabel[r.kind] ?? r.kind,
            },
            {
              title: t("TempNumber"),
              render: (_, r) => r.tempNumber ?? "—",
            },
            {
              title: t("Time"),
              render: (_, r) => new Date(r.createdAt).toLocaleString(),
            },
            {
              title: t("Status"),
              render: (_, r) =>
                r.lastError ? (
                  <Tag color="red">{String(r.lastError)}</Tag>
                ) : (
                  <Tag color="orange">{t("WaitingSync")}</Tag>
                ),
            },
          ]}
        />
      </Space>
    ),
  };

  const title =
    view === "home"
      ? t("Home")
      : (cards.find((c) => c.key === view)?.label ??
        {
          addProduct: t("AddProduct"),
          addCustomer: t("AddCustomer"),
          addSupplier: t("AddSupplier"),
        }[view] ??
        t("Home"));

  return (
    <div style={{ maxWidth: 1100, margin: "0 auto", padding: 16 }}>
      <Space
        wrap
        style={{
          width: "100%",
          justifyContent: "space-between",
          marginBottom: 12,
        }}
      >
        <Space wrap>
          <AppstoreOutlined style={{ fontSize: 22, color: "#1d4ed8" }} />
          <strong style={{ fontSize: 20 }}>{t("OfflineApp")}</strong>
          {snap?.branch && <Tag>{name(snap.branch)}</Tag>}
          <Tag color={offline.online ? "green" : "red"}>
            {offline.online ? t("Online") : t("Offline")}
          </Tag>
          {offline.pendingCount > 0 && (
            <Tag color="orange">
              {t("Pending", { n: offline.pendingCount })}
            </Tag>
          )}
        </Space>
        {view !== "home" && (
          <Button icon={<HomeOutlined />} onClick={() => setView("home")}>
            {t("Home")}
          </Button>
        )}
      </Space>

      {snap ? (
        <Alert
          type="info"
          showIcon
          style={{ marginBottom: 12 }}
          message={t("SnapshotAt", {
            time: new Date(snap.takenAt).toLocaleString(),
          })}
        />
      ) : (
        <Alert
          type="warning"
          showIcon
          style={{ marginBottom: 12 }}
          message={t("NoSnapshot")}
        />
      )}

      <h2 style={{ margin: "4px 0 12px" }}>{title}</h2>
      {views[view] ?? views.home}
    </div>
  );
}
