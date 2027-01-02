// ============================================================
// تخزين الأوفلاين على الجهاز: قاعدة IndexedDB جوه متصفح الجهاز
// (مش ملفات) - لكل شركة/مستخدم/فرع مفتاحها، وبتفضل بعد قفل
// المتصفح وإعادة تشغيل الجهاز. مسح بيانات المتصفح بيمسح
// العمليات اللي لسه ما اتزامنتش - عشان كده الواجهة بتنبه.
// ============================================================

const DB_NAME = "infotech-offline";
const DB_VERSION = 1;

let dbPromise = null;
function openDb() {
  if (typeof indexedDB === "undefined") return Promise.reject(new Error("no-idb"));
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains("kv")) db.createObjectStore("kv");
        if (!db.objectStoreNames.contains("outbox")) {
          db.createObjectStore("outbox", { keyPath: "uuid" });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }
  return dbPromise;
}

const tx = async (store, mode, run) => {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const t = db.transaction(store, mode);
    const req = run(t.objectStore(store));
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
};

export const kvGet = (key) => tx("kv", "readonly", (s) => s.get(key));
export const kvSet = (key, value) => tx("kv", "readwrite", (s) => s.put(value, key));

const notifyOutboxChanged = () => {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event("infotech-offline-outbox-changed"));
  }
};

export const outboxAdd = async (entry) => {
  const result = await tx("outbox", "readwrite", (s) => s.put(entry));
  notifyOutboxChanged();
  return result;
};
export const outboxAll = async () =>
  (await tx("outbox", "readonly", (s) => s.getAll())) ?? [];
export const outboxRemove = async (uuid) => {
  const result = await tx("outbox", "readwrite", (s) => s.delete(uuid));
  notifyOutboxChanged();
  return result;
};

// قفل مزامنة واحد لكل تبويبات/شاشات البرنامج على الجهاز، عشان
// المزامنة العامة وشاشة الأوفلاين ما يبعتوش نفس العملية مع بعض.
let syncChain = Promise.resolve();
export function runOfflineSyncExclusive(run) {
  if (typeof navigator !== "undefined" && navigator.locks?.request) {
    // مهلة للقفل: لو تبويب تاني ماسكه ومزامنته علقت، ما نستناش للأبد
    // (المزامنة آمنة ضد التكرار بمعرف UUID على السيرفر)
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 20_000);
    return navigator.locks
      .request("infotech-offline-sync", { signal: ctrl.signal }, run)
      .catch((e) => (e?.name === "AbortError" ? run() : Promise.reject(e)))
      .finally(() => clearTimeout(timer));
  }
  const next = syncChain.then(run, run);
  syncChain = next.catch(() => {});
  return next;
}

// معرف الجهاز ثابت (بيظهر في الرقم المؤقت OFF-xxxxxx-12)
export async function deviceId() {
  let id = await kvGet("deviceId").catch(() => null);
  if (!id) {
    id = crypto.randomUUID();
    await kvSet("deviceId", id).catch(() => {});
  }
  return id;
}

// تسلسل محلي لكل جهاز (للرقم المؤقت وترتيب العمليات)
export async function nextLocalSeq() {
  const cur = Number((await kvGet("localSeq").catch(() => 0)) || 0) + 1;
  await kvSet("localSeq", cur).catch(() => {});
  return cur;
}

// معرف مؤقت سالب للبيانات الأساسية اللي اتعملت أوفلاين
export async function nextTempId() {
  const cur = Number((await kvGet("tempId").catch(() => 0)) || 0) - 1;
  await kvSet("tempId", cur).catch(() => {});
  return cur;
}

export const snapshotKey = (userId, branchId) => `snapshot:${userId}:${branchId}`;
export const saveSnapshot = (userId, branchId, snapshot) =>
  kvSet(snapshotKey(userId, branchId), snapshot);
export const loadSnapshot = (userId, branchId) =>
  kvGet(snapshotKey(userId, branchId)).catch(() => null);

// ---------- تحكم من داخل البرنامج (من غير DevTools) ----------
export const kvDelete = (key) => tx("kv", "readwrite", (s) => s.delete(key));
export const kvAll = async () => {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const t = db.transaction("kv", "readonly");
    const store = t.objectStore("kv");
    const keysReq = store.getAllKeys();
    const valsReq = store.getAll();
    t.oncomplete = () =>
      resolve((keysReq.result ?? []).map((k, i) => [k, valsReq.result?.[i]]));
    t.onerror = () => reject(t.error);
  });
};
export const clearSnapshot = (userId, branchId) =>
  kvDelete(snapshotKey(userId, branchId));
export const outboxClear = async () => {
  const result = await tx("outbox", "readwrite", (s) => s.clear());
  notifyOutboxChanged();
  return result;
};

// مسح كل بيانات الأوفلاين من الجهاز (لقطات + طابور).
// العدادات الداخلية تفضل: لو اتصفّرت، معرف مؤقت جديد ممكن يتصادم
// مع عملية قديمة اتزامنت والسيرفر يربطه بسجل غلط.
export async function clearAllOffline() {
  await outboxClear().catch(() => {});
  const keep = new Set(["deviceId", "localSeq", "tempId"]);
  const pairs = await kvAll().catch(() => []);
  for (const [k] of pairs) {
    if (!keep.has(String(k))) await kvDelete(k).catch(() => {});
  }
}

// تفريغ تلقائي بعد مزامنة ناجحة: العمليات المتزامنة بتتمسح أصلاً من
// الطابور، وهنا بنمسح اللقطات القديمة (مستخدم/فرع تاني أو نسخ قديمة)
// وأي بيانات مؤقتة فاضلة، ونسيب بس اللقطة الطازة اللي لسه نازلة
// والعدادات الداخلية وآخر مزامنة. اللي لسه معلّق (فشل/جزئي) يفضل
// هو ولقطة صاحبه، عشان ما يضيعش شغل ما اتزامنش.
export async function pruneAfterSync(keepUserId, keepBranchId) {
  const entries = await outboxAll().catch(() => []);
  const keep = new Set([
    "deviceId", "localSeq", "tempId", "lastSync",
    snapshotKey(keepUserId, keepBranchId),
    // لقطات أصحاب عمليات لسه معلّقة على نفس الجهاز
    ...entries.map((e) => snapshotKey(e.userId, e.branchId)),
  ]);
  const pairs = await kvAll().catch(() => []);
  let removed = 0;
  for (const [k] of pairs) {
    if (!keep.has(String(k))) {
      await kvDelete(k).catch(() => {});
      removed += 1;
    }
  }
  notifyOutboxChanged();
  return removed;
}

// حجم وعدد بيانات الأوفلاين على الجهاز (للعرض في شاشة المزامنة)
export async function offlineStorageStats() {
  const [pairs, entries] = await Promise.all([
    kvAll().catch(() => []),
    outboxAll().catch(() => []),
  ]);
  const sizeOf = (v) => {
    try { return new Blob([JSON.stringify(v ?? null)]).size; } catch { return 0; }
  };
  let snapshotBytes = 0;
  let snapshots = 0;
  for (const [k, v] of pairs) {
    if (String(k).startsWith("snapshot:")) { snapshots += 1; snapshotBytes += sizeOf(v); }
  }
  const estimate = await navigator.storage?.estimate?.().catch(() => null);
  return {
    snapshots,
    snapshotBytes,
    pending: entries.length,
    outboxBytes: sizeOf(entries),
    usage: estimate?.usage ?? null,
    quota: estimate?.quota ?? null,
  };
}
