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

export const outboxAdd = (entry) => tx("outbox", "readwrite", (s) => s.put(entry));
export const outboxAll = async () =>
  (await tx("outbox", "readonly", (s) => s.getAll())) ?? [];
export const outboxRemove = (uuid) => tx("outbox", "readwrite", (s) => s.delete(uuid));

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
