"use client";

import { useEffect, useRef, useState } from "react";
import { Alert, Button, Card, Input, Modal, Popconfirm, Select, Space, Table, Tag } from "antd";
import {
  AppstoreOutlined,
  CloudSyncOutlined,
  DeleteOutlined,
  DesktopOutlined,
  FileDoneOutlined,
  HomeOutlined,
  ReloadOutlined,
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
import { C } from "@/lib/theme";
import "./offline.css";

// ============================================================
// البرنامج أوفلاين: رئيسية بنفس تصميم الرئيسية الأونلاين
// (كروت بيضاء + شارة أيقونة ملونة) والشاشات نفس شاشات البرنامج.
// المزامنة تلقائية أول ما النت يرجع، وشاشة المزامنة فيها التحكم
// في بيانات الجهاز (حجم/تحديث لقطة/مسح) من غير DevTools.
// ============================================================

const fmtBytes = (n) => {
  if (n == null) return "—";
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(2)} MB`;
};

export default function OfflineHome({ user, branch, shift }) {
  const t = useTranslations("Offline");
  const tAlerts = useTranslations("Alerts");
  const locale = useLocale();
  const offline = useOffline({ user, branch, shift });
  const [view, setView] = useState("home");
  const [q, setQ] = useState("");
  const [stats, setStats] = useState(null);
  const [returning, setReturning] = useState(false);
  const [backOnline, setBackOnline] = useState(false);
  const returningRef = useRef(false);
  // حماية الإدخال: أي كتابة/اختيار في نموذج أوفلاين = شغل غير محفوظ،
  // والرجوع التلقائي ممنوع لحد ما يحفظ أو يرجع بنفسه للرئيسية/المزامنة
  const viewRef = useRef("home");
  const dirtyRef = useRef(false);
  const prevPendingRef = useRef(0);
  const FORM_VIEWS = ["sale", "purchase", "saleReturn", "purchaseReturn", "addProduct", "addCustomer", "addSupplier"];
  useEffect(() => { viewRef.current = view; dirtyRef.current = false; }, [view]);
  useEffect(() => {
    // عملية دخلت الطابور = حفظ تم، النموذج اتصفّر فمفيش شغل معلّق
    if (offline.pendingCount > prevPendingRef.current) dirtyRef.current = false;
    prevPendingRef.current = offline.pendingCount;
  }, [offline.pendingCount]);
  const markDirty = () => {
    if (FORM_VIEWS.includes(viewRef.current)) dirtyRef.current = true;
  };
  // مشغول = كتب/اختار حاجة ولسه ما حفظش. نموذج فاضي لسه ما لمسوش،
  // أو حفظ خلاص (dirty اتصفّرت)، أو على الرئيسية/المزامنة: الرجوع مسموح
  const busyEntering = () => dirtyRef.current;
  const snap = offline.snapshot;

  // النت رجع: مزامنة المعلّق وبعدين رجوع تلقائي للبرنامج الأونلاين
  // (مش لازم المستخدم يرجع بإيده، ومش بيتحبس أوفلاين لو المزامنة فشلت:
  // الطابور بيكمل محاولاته من أي شاشة في البرنامج)
  // بنتأكد إن السيرفر بيرد فعلاً (/api/health) قبل الرجوع، عشان
  // navigator.onLine لوحده ممكن يقول أونلاين والسيرفر واقع فنلف في دايرة
  useEffect(() => {
    let cancelled = false;
    const tryReturn = async () => {
      if (cancelled || returningRef.current || navigator.onLine === false) return;
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 6000);
      let reachable = false;
      try {
        const res = await fetch(`/api/health?t=${Date.now()}`, {
          cache: "no-store",
          signal: ctrl.signal,
        });
        reachable = res.ok;
      } catch {
        reachable = false;
      } finally {
        clearTimeout(timer);
      }
      if (cancelled || returningRef.current) return;
      if (busyEntering()) {
        // النت رجع (أو السيرفر مش بيرد) وهو في نص إدخال: بانر بس،
        // ممنوع أي رجوع تلقائي يضيّع اللي بيكتبه. المزامنة تكمل في الخلفية.
        if (reachable) {
          setBackOnline(true);
          offline.syncNow().catch(() => []);
        }
        return;
      }
      if (!reachable) {
        // فحص الصحة فشل رغم إن المتصفح شايف نت: ما نحبسش المستخدم أوفلاين.
        // محاولة رجوع واحدة كل دقيقة بالكتير (حارس ضد اللف لو السيرفر واقع فعلاً،
        // ساعتها الـSW هيرجعه أوفلاين والمحاولة الجاية بعد دقيقة).
        const KEY = "offline-return-attempt-at";
        const last = Number(sessionStorage.getItem(KEY) || 0);
        if (Date.now() - last < 60_000) return;
        sessionStorage.setItem(KEY, String(Date.now()));
      }
      returningRef.current = true;
      setReturning(true);
      message.info(t("BackOnlineReturning"));
      // مزامنة سريعة قبل الرجوع، بس ما نعلّقش الرجوع عليها
      await Promise.race([
        offline.syncNow().catch(() => []),
        new Promise((r) => setTimeout(r, 8000)),
      ]);
      if (!cancelled) window.location.href = `/${locale}`;
    };
    tryReturn();
    const onOnline = () => tryReturn();
    const onVisible = () => {
      if (document.visibilityState === "visible") tryReturn();
    };
    window.addEventListener("online", onOnline);
    document.addEventListener("visibilitychange", onVisible);
    const timer = setInterval(tryReturn, 10_000);
    return () => {
      cancelled = true;
      window.removeEventListener("online", onOnline);
      document.removeEventListener("visibilitychange", onVisible);
      clearInterval(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [locale]);
  const name = (x) => (locale === "ar" ? x.arName : x.enName || x.arName);

  useEffect(() => {
    if (view === "sync") offline.storageStats().then(setStats).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, offline.pendingCount, snap?.takenAt]);

  // الكروت بنفس صلاحيات المستخدم المسجل: من غير صلاحية الكارت مخفي
  // (لقطة قديمة من غير صلاحيات: تظهر الكل لحد ما تتجدد أونلاين)
  const perms = offline.permissions;
  const canView = (flag) => !perms || Boolean(perms[flag]);
  const cards = [
    ...(canView("productsView") ? [{ key: "products", icon: <ShoppingOutlined />, label: t("Products"), color: C.primary }] : []),
    ...(canView("salesCreate") ? [{ key: "sale", icon: <FileDoneOutlined />, label: t("SaleInvoice"), color: C.successText }] : []),
    ...(canView("purchasesCreate") ? [{ key: "purchase", icon: <ShoppingCartOutlined />, label: t("PurchaseInvoice"), color: C.infoText }] : []),
    ...(canView("saleReturnCreate") ? [{ key: "saleReturn", icon: <RollbackOutlined />, label: t("SaleReturn"), color: C.dangerText }] : []),
    ...(canView("purchaseReturnCreate") ? [{ key: "purchaseReturn", icon: <RollbackOutlined />, label: t("PurchaseReturn"), color: C.warningText }] : []),
    ...(canView("customersView") ? [{ key: "customers", icon: <TeamOutlined />, label: t("Customers"), color: C.purple }] : []),
    ...(canView("suppliersView") ? [{ key: "suppliers", icon: <TruckOutlined />, label: t("Suppliers"), color: C.accent }] : []),
    {
      key: "sync",
      icon: <CloudSyncOutlined />,
      label: t("InvoicesSync"),
      color: C.navy,
      badge: offline.pendingCount || null,
    },
    ...(snap?.cashierEnabled && canView("salesPos")
      ? [{ key: "pos", icon: <DesktopOutlined />, label: t("Cashier"), color: C.header }]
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

  // سبب فشل المزامنة بالعربي (مش كود خام زي CustomerRequiredForCredit)
  const errorText = (code) => {
    try {
      const text = tAlerts(code);
      return text && text !== code && text !== `Alerts.${code}`
        ? text
        : t("SyncErrorGeneric");
    } catch {
      return t("SyncErrorGeneric");
    }
  };

  const onSync = async () => {
    const results = await offline.syncNow();
    const ok = results.filter((r) => r.ok).length;
    const bad = results.length - ok;
    if (ok) message.success(t("Synced", { n: ok }));
    if (bad) message.warning(t("SyncFailed", { n: bad }));
    // الحجم بعد التفريغ التلقائي يبان على طول
    offline.storageStats().then(setStats).catch(() => {});
  };

  const listView = (rows, columns, addView, canAdd = true) => (
    <Space direction="vertical" style={{ width: "100%" }} size={10}>
      <Space wrap>
        <Input.Search
          allowClear
          style={{ width: 280 }}
          placeholder={t("Search")}
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        {canAdd && (
          <Button type="primary" onClick={() => setView(addView)}>
            {t("Add")}
          </Button>
        )}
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

  const fixStuck = async (entry, mode) => {
    if (mode === "cash") {
      // نقدي مدفوع بالإجمالي: السيرفر بيصلحها وقت المزامنة
      await offline.updateEntry(entry.uuid, { payments: [], customerId: null });
    }
    await onSync();
  };

  const views = {
    home: (
      <div className="off-grid">
        {cards.map((c) => (
          <button
            key={c.key}
            type="button"
            className="off-card"
            style={{ "--c": c.color }}
            onClick={() =>
              c.key === "pos"
                ? (window.location.href = `/${locale}/pos`)
                : setView(c.key)
            }
          >
            <span className="off-card__icon">{c.icon}</span>
            <span className="off-card__label">{c.label}</span>
            {c.badge ? <Tag color="orange">{t("Pending", { n: c.badge })}</Tag> : null}
          </button>
        ))}
      </div>
    ),
    products: listView(
      offline.products,
      [
        { title: t("Code"), dataIndex: "code" },
        { title: t("Product"), render: (_, r) => (<>{name(r)} {tempTag(r)}</>) },
        { title: t("Available"), dataIndex: "stock" },
        { title: t("Price"), render: (_, r) => r.units?.[0]?.price ?? "" },
      ],
      "addProduct",
      canView("productsCreate"),
    ),
    customers: listView(
      offline.customers,
      [
        { title: t("Code"), dataIndex: "code" },
        { title: t("Customer"), render: (_, r) => (<>{name(r)} {tempTag(r)}</>) },
        { title: t("Phone"), dataIndex: "phone" },
      ],
      "addCustomer",
      canView("customersCreate"),
    ),
    suppliers: listView(
      offline.suppliers,
      [
        { title: t("Code"), dataIndex: "code" },
        { title: t("Supplier"), render: (_, r) => (<>{name(r)} {tempTag(r)}</>) },
        { title: t("Phone"), dataIndex: "phone" },
      ],
      "addSupplier",
      canView("suppliersCreate"),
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
            <span>{t("LastSync", { time: new Date(offline.lastSync).toLocaleString() })}</span>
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
        <Alert type="info" showIcon message={t("AutoSyncNote")} />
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
            { title: t("Operation"), render: (_, r) => kindLabel[r.kind] ?? r.kind },
            { title: t("TempNumber"), render: (_, r) => r.tempNumber ?? "—" },
            { title: t("Time"), render: (_, r) => new Date(r.createdAt).toLocaleString() },
            {
              title: t("Status"),
              render: (_, r) =>
                r.lastError ? (
                  <Tag color="red">{errorText(r.lastError)}</Tag>
                ) : (
                  <Tag color="orange">{t("WaitingSync")}</Tag>
                ),
            },
            {
              title: t("Actions"),
              render: (_, r) => (
                <Space wrap>
                  {r.kind === "sale" && r.lastError && (
                    <>
                      <Button size="small" onClick={() => fixStuck(r, "cash")}>
                        {t("FixAsCash")}
                      </Button>
                      <Select
                        size="small"
                        style={{ width: 170 }}
                        placeholder={t("PickCustomerCredit")}
                        options={offline.customers.map((c) => ({ value: c.id, label: name(c) }))}
                        onChange={async (customerId) => {
                          await offline.updateEntry(r.uuid, { customerId });
                          await onSync();
                        }}
                      />
                    </>
                  )}
                  <Popconfirm
                    title={t("DiscardConfirm")}
                    onConfirm={() => offline.discardEntry(r.uuid)}
                  >
                    <Button size="small" danger icon={<DeleteOutlined />}>
                      {t("Discard")}
                    </Button>
                  </Popconfirm>
                </Space>
              ),
            },
          ]}
        />
        <Card size="small" title={t("DeviceData")}>
          <Space direction="vertical" style={{ width: "100%" }} size={8}>
            <div>
              {t("StorageInfo", {
                products: snap?.products?.length ?? 0,
                pending: offline.pendingCount,
                size: fmtBytes((stats?.snapshotBytes ?? 0) + (stats?.outboxBytes ?? 0)),
              })}
              {stats?.usage != null && (
                <> · {t("BrowserUsage", { size: fmtBytes(stats.usage) })}</>
              )}
            </div>
            <Space wrap>
              <Button
                icon={<ReloadOutlined />}
                disabled={!offline.online}
                onClick={async () => {
                  const fresh = await offline.fetchSnapshot();
                  message[fresh ? "success" : "warning"](
                    fresh ? t("SnapshotRefreshed") : t("SyncErrorGeneric"),
                  );
                }}
              >
                {t("RefreshSnapshot")}
              </Button>
              <Popconfirm
                title={t("ClearSnapshotConfirm")}
                onConfirm={async () => {
                  await offline.clearSnapshot();
                  message.success(t("Cleared"));
                }}
              >
                <Button>{t("ClearSnapshot")}</Button>
              </Popconfirm>
              <Button
                danger
                icon={<DeleteOutlined />}
                onClick={() => {
                  Modal.confirm({
                    title: t("ClearAllTitle"),
                    content:
                      offline.pendingCount > 0
                        ? t("ClearAllPendingWarning", { n: offline.pendingCount })
                        : t("ClearAllConfirm"),
                    okText: t("ClearAll"),
                    okButtonProps: { danger: true },
                    cancelText: t("Cancel"),
                    onOk: async () => {
                      await offline.clearAll();
                      message.success(t("Cleared"));
                    },
                  });
                }}
              >
                {t("ClearAll")}
              </Button>
            </Space>
          </Space>
        </Card>
      </Space>
    ),
  };

  // شاشة من غير صلاحية ما تفتحش حتى لو اتطلبت (ترجع للرئيسية)
  const VIEW_FLAG = {
    products: "productsView", sale: "salesCreate", purchase: "purchasesCreate",
    saleReturn: "saleReturnCreate", purchaseReturn: "purchaseReturnCreate",
    customers: "customersView", suppliers: "suppliersView",
    addProduct: "productsCreate", addCustomer: "customersCreate", addSupplier: "suppliersCreate",
  };
  const activeView = VIEW_FLAG[view] && !canView(VIEW_FLAG[view]) ? "home" : view;

  const title =
    activeView === "home"
      ? t("Home")
      : (cards.find((c) => c.key === activeView)?.label ??
        {
          addProduct: t("AddProduct"),
          addCustomer: t("AddCustomer"),
          addSupplier: t("AddSupplier"),
        }[activeView] ??
        t("Home"));

  return (
    <div className="off-home">
      <div className="off-hero">
        <Space wrap>
          <AppstoreOutlined style={{ fontSize: 22 }} />
          <h1>{t("OfflineApp")}</h1>
          {snap?.branch && <Tag>{name(snap.branch)}</Tag>}
          <Tag color={offline.online ? "green" : "red"}>
            {offline.online ? t("Online") : t("Offline")}
          </Tag>
          {offline.pendingCount > 0 && (
            <Tag color="orange">{t("Pending", { n: offline.pendingCount })}</Tag>
          )}
        </Space>
        {activeView !== "home" && (
          <Button icon={<HomeOutlined />} onClick={() => setView("home")}>
            {t("Home")}
          </Button>
        )}
      </div>

      {returning && (
        <Alert
          type="success"
          showIcon
          style={{ marginBottom: 12 }}
          message={t("BackOnlineReturning")}
        />
      )}
      {backOnline && !returning && (
        <Alert
          type="success"
          showIcon
          style={{ marginBottom: 12 }}
          message={t("BackOnlineStay")}
          action={
            <Button
              size="small"
              type="primary"
              onClick={() => { window.location.href = `/${locale}`; }}
            >
              {t("ReturnNow")}
            </Button>
          }
        />
      )}
      {snap ? (
        <Alert
          type="info"
          showIcon
          style={{ marginBottom: 12 }}
          message={t("SnapshotAt", { time: new Date(snap.takenAt).toLocaleString() })}
        />
      ) : (
        <Alert type="warning" showIcon style={{ marginBottom: 12 }} message={t("NoSnapshot")} />
      )}

      <h2 style={{ margin: "4px 0 12px" }}>{title}</h2>
      <div onInput={markDirty} onChange={markDirty} onClick={markDirty}>
        {views[activeView] ?? views.home}
      </div>
    </div>
  );
}
