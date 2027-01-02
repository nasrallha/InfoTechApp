"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  offlineSnapshotAction,
  syncOfflineAction,
} from "@/actions/offline.actions";
import {
  browseSnapshot,
  localStock,
  pendingStockDelta,
  searchSnapshot,
  tempNumber,
} from "@/lib/offline-queue";
import {
  deviceId as getDeviceId,
  kvGet,
  kvSet,
  loadSnapshot,
  nextLocalSeq,
  nextTempId,
  outboxAdd,
  outboxAll,
  outboxRemove,
  saveSnapshot,
  clearSnapshot as clearSnapshotStore,
  clearAllOffline,
  offlineStorageStats,
  pruneAfterSync,
  runOfflineSyncExclusive,
} from "./offline-store";

// ============================================================
// حالة الأوفلاين في الكاشير: لقطة آخر اتصال + طابور عمليات الجهاز
// - أول ما الكاشير يفتح أونلاين: اللقطة تتجدد وتتخزن IndexedDB
// - النت يقطع: البيع يكمل من اللقطة والفواتير تدخل الطابور
// - النت يرجع: مزامنة تلقائية (وبرضه زرار يدوي + إعادة محاولة)
// ============================================================

export function useOffline({ user, branch, shift }) {
  const [online, setOnline] = useState(
    () => typeof navigator === "undefined" || navigator.onLine !== false,
  );
  const [snapshot, setSnapshot] = useState(null);
  const [entries, setEntries] = useState([]);
  const [syncing, setSyncing] = useState(false);
  const [lastSync, setLastSync] = useState(null);
  const [lastResults, setLastResults] = useState([]);
  const syncingRef = useRef(false);
  const scope = useRef({ userId: user?.id, branchId: branch?.id });
  useEffect(() => {
    scope.current = { userId: user?.id, branchId: branch?.id };
  }, [user?.id, branch?.id]);

  const refreshEntries = useCallback(async () => {
    const all = await outboxAll().catch(() => []);
    // عمليات نفس المستخدم والفرع بس (جهاز مشترك بين كاشيرين)
    const mine = all.filter(
      (e) => e.userId === scope.current.userId && e.branchId === scope.current.branchId,
    );
    setEntries(mine);
    return mine;
  }, []);

  const fetchSnapshot = useCallback(async () => {
    if (navigator.onLine === false) return null;
    try {
      const res = await offlineSnapshotAction();
      if (res?.success && res.data) {
        setSnapshot(res.data);
        await saveSnapshot(scope.current.userId, scope.current.branchId, res.data).catch(() => {});
        return res.data;
      }
    } catch {
      // النت قطع في النص: اللقطة القديمة تفضل شغالة
    }
    return null;
  }, []);

  const syncNow = useCallback(async () => {
    if (syncingRef.current || navigator.onLine === false) return [];
    syncingRef.current = true;
    setSyncing(true);
    try {
      return await runOfflineSyncExclusive(async () => {
        const mine = [...new Map((await refreshEntries()).map((e) => [e.uuid, e])).values()];
        if (!mine.length) return [];
        const res = await syncOfflineAction({ entries: mine });
        if (!res?.success) return [];
        const results = res.data?.results ?? [];
        for (const r of results) {
          if (r.ok) await outboxRemove(r.uuid).catch(() => {});
        }
        // اللي فشل يفضل في الطابور مع سبب فشله
        for (const r of results.filter((x) => !x.ok)) {
          const entry = mine.find((e) => e.uuid === r.uuid);
          if (entry) await outboxAdd({ ...entry, lastError: r.error }).catch(() => {});
        }
        const at = new Date().toISOString();
        setLastSync(at);
        await kvSet("lastSync", at).catch(() => {});
        setLastResults(results);
        await refreshEntries();
        // لقطة طازة بعد المزامنة، وبعدها تفريغ القديم والمؤقت تلقائياً
        // (اللي فشل يفضل في الطابور، والمساحة تفضى على طول)
        const fresh = await fetchSnapshot();
        if (fresh) {
          await pruneAfterSync(scope.current.userId, scope.current.branchId).catch(() => {});
          await refreshEntries();
        }
        return results;
      });
    } catch {
      return [];
    } finally {
      syncingRef.current = false;
      setSyncing(false);
    }
  }, [fetchSnapshot, refreshEntries]);

  // بداية: لقطة محفوظة + طابور، وبعدين تحديث ومزامنة لو أونلاين
  useEffect(() => {
    (async () => {
      const saved = await loadSnapshot(scope.current.userId, scope.current.branchId);
      if (saved) setSnapshot(saved);
      setLastSync((await kvGet("lastSync").catch(() => null)) ?? null);
      await refreshEntries();
      if (navigator.onLine !== false) {
        await fetchSnapshot();
        await syncNow();
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const onOnline = () => {
      setOnline(true);
      fetchSnapshot();
      syncNow();
    };
    const onOffline = () => setOnline(false);
    const onOutboxChanged = () => {
      refreshEntries();
      kvGet("lastSync").then((v) => v && setLastSync(v)).catch(() => {});
    };
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    window.addEventListener("infotech-offline-outbox-changed", onOutboxChanged);
    const timer = setInterval(() => {
      if (navigator.onLine !== false) syncNow();
    }, 30_000);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
      window.removeEventListener("infotech-offline-outbox-changed", onOutboxChanged);
      clearInterval(timer);
    };
  }, [fetchSnapshot, refreshEntries, syncNow]);

  // إضافة عملية للطابور (بيع/شراء/بيانات أساسية) برقم مؤقت واضح
  // صلاحيات الأوفلاين من اللقطة (نفس صلاحيات المستخدم المسجل)
  const permissions = snapshot?.permissions ?? null;
  const queue = useCallback(
    async (kind, payload, { tempId = null } = {}) => {
      const KIND_FLAG = {
        product: "productsCreate",
        customer: "customersCreate",
        supplier: "suppliersCreate",
        purchase: "purchasesCreate",
        saleReturn: "saleReturnCreate",
        purchaseReturn: "purchaseReturnCreate",
      };
      const flag =
        kind === "sale"
          ? payload?.source === "pos" ? "salesPos" : "salesCreate"
          : KIND_FLAG[kind];
      const perms = (await loadSnapshot(scope.current.userId, scope.current.branchId).catch(() => null))?.permissions;
      if (perms && flag && !perms[flag]) throw new Error("Forbidden");
      const [dev, seq] = await Promise.all([getDeviceId(), nextLocalSeq()]);
      const entry = {
        uuid: crypto.randomUUID(),
        kind,
        payload,
        tempId,
        deviceId: dev,
        localSeq: seq,
        tempNumber:
          ["sale", "purchase", "saleReturn", "purchaseReturn"].includes(kind)
          ? tempNumber(dev, seq)
          : null,
        shiftId: shift?.id ?? null,
        userId: scope.current.userId,
        branchId: scope.current.branchId,
        createdAt: new Date().toISOString(),
      };
      await outboxAdd(entry);
      await refreshEntries();
      return entry;
    },
    [refreshEntries, shift?.id],
  );

  // حذف عملية عالقة (بتأكيد في الواجهة) / تعديل حمولتها وإعادة المحاولة
  const discardEntry = useCallback(async (uuid) => {
    await outboxRemove(uuid).catch(() => {});
    await refreshEntries();
  }, [refreshEntries]);
  const updateEntry = useCallback(async (uuid, patch) => {
    const all = await outboxAll().catch(() => []);
    const entry = all.find((e) => e.uuid === uuid);
    if (!entry) return;
    await outboxAdd({
      ...entry,
      payload: { ...entry.payload, ...patch },
      lastError: null,
    }).catch(() => {});
    await refreshEntries();
  }, [refreshEntries]);
  const clearSnapshot = useCallback(async () => {
    await clearSnapshotStore(scope.current.userId, scope.current.branchId).catch(() => {});
    setSnapshot(null);
  }, []);
  const clearAll = useCallback(async () => {
    await clearAllOffline().catch(() => {});
    setSnapshot(null);
    setEntries([]);
    setLastSync(null);
  }, []);

  const delta = useMemo(() => pendingStockDelta(entries), [entries]);

  // الأصناف المعروضة أوفلاين: اللقطة برصيدها المحلي + الأصناف المؤقتة
  const products = useMemo(() => {
    const base = (snapshot?.products ?? []).map((p) => ({
      ...p,
      stock: localStock(p.stock, p.id, delta),
    }));
    const unitName = (id) => (snapshot?.units ?? []).find((u) => u.id === id);
    const temp = entries
      .filter((e) => e.kind === "product" && e.tempId != null)
      .map((e) => {
        const p = e.payload;
        const unit = unitName(p.baseUnitId) ?? { id: p.baseUnitId, arName: "", enName: "" };
        return {
          id: e.tempId,
          code: p.code || `OFF${e.tempId}`,
          arName: p.arName,
          enName: p.enName,
          image: null,
          categoryId: p.categoryId ?? null,
          parentCategoryId: null,
          taxRate: Number(p.taxRate || 0),
          priceIncludesTax: Boolean(p.isPriceIncludeTax),
          cost: Number(p.cost || 0),
          stock: localStock(p.startStock, e.tempId, delta),
          isService: Boolean(p.isService),
          serialCount: 0,
          units: [
            {
              unit,
              factor: 1,
              price: Number(p.price || 0),
              basePrice: Number(p.price || 0),
              cost: Number(p.cost || 0),
              barcode: p.code || null,
            },
          ],
          offlineTemp: true,
        };
      });
    return [...temp, ...base];
  }, [snapshot, entries, delta]);

  const tempParties = useCallback(
    (kind) =>
      entries
        .filter((e) => e.kind === kind && e.tempId != null)
        .map((e) => ({
          id: e.tempId,
          code: null,
          arName: e.payload.arName,
          enName: e.payload.enName,
          phone: e.payload.phone ?? null,
          offlineTemp: true,
        })),
    [entries],
  );

  const customers = useMemo(
    () => [...tempParties("customer"), ...(snapshot?.customers ?? [])],
    [snapshot, tempParties],
  );
  const suppliers = useMemo(
    () => [...tempParties("supplier"), ...(snapshot?.suppliers ?? [])],
    [snapshot, tempParties],
  );

  const search = useCallback(
    (q) => searchSnapshot(products, q),
    [products],
  );
  const browse = useCallback(
    (input) => browseSnapshot(products, input),
    [products],
  );

  return {
    online,
    snapshot,
    entries,
    pendingCount: entries.length,
    syncing,
    lastSync,
    lastResults,
    syncNow,
    fetchSnapshot,
    discardEntry,
    updateEntry,
    clearSnapshot,
    clearAll,
    storageStats: offlineStorageStats,
    queue,
    nextTempId,
    products,
    customers,
    suppliers,
    search,
    browse,
    allowNegativeStock: snapshot?.allowNegativeStock ?? false,
    permissions,
    showDeliveryDate: snapshot?.showDeliveryDate ?? false,
  };
}
