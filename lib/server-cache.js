import "server-only";
import { currentCompanyCode, multiTenant } from "./tenant";

// ============================================================
// كاش ذاكرة بسيط على السيرفر (لكل شركة لوحدها)
// - المفتاح دايماً يبدأ بكود الشركة: بيانات شركة عمرها ما تظهر لشركة تانية
// - TTL قصير + إلغاء صريح عند التعديل (invalidateCache)
// - بيتحط فيه بس بيانات ثابتة نسبياً (أقسام، سياق فرع، إعدادات ميزان)
//   الرصيد والأسعار في نتائج البحث/التصفح بتتجاب طازة من القاعدة دايماً
// ============================================================
const store = (globalThis.__serverCache ??= new Map());

async function companyKey() {
  if (!multiTenant()) return "main";
  return (await currentCompanyCode()) ?? "none";
}

export async function cached(key, ttlMs, load) {
  const full = `${await companyKey()}:${key}`;
  const hit = store.get(full);
  if (hit && hit.expires > Date.now()) return hit.value;
  const value = await load();
  store.set(full, { value, expires: Date.now() + ttlMs });
  return value;
}

// إلغاء كل مفاتيح الشركة الحالية اللي بتبدأ بـ prefix (أو الكل من غير prefix)
export async function invalidateCache(prefix = "") {
  const head = `${await companyKey()}:${prefix}`;
  for (const k of store.keys()) if (k.startsWith(head)) store.delete(k);
}
