// ============================================================
// Service Worker:
// - الكاشير الأوفلاين: شاشة الكاشير (/ar/pos و /en/pos) وملفاتها
//   الثابتة تتجهز في الخلفية من أي صفحة بعد تسجيل الدخول
//   (مش لازم المستخدم يفتح الكاشير بنفسه الأول)، فلو النت قطع
//   وهو على الرئيسية أو أي صفحة، الكاشير يفتح من الكاش ويكمل
//   بيع من لقطة IndexedDB. البيانات نفسها مش هنا.
// - أي صفحة تانية والنت قاطع: لو الكاشير متجهز، التوجيه ليه
//   (من الرئيسية) أو صفحة offline.html فيها زرار يفتحه.
// ============================================================
const CACHE = "erp-offline-v5";
const OFFLINE_URL = "/offline.html";
const POS_PATHS = ["/ar/pos", "/en/pos"];
const OFFLINE_PATHS = ["/ar/offline", "/en/offline"];
const APP_PATHS = [...OFFLINE_PATHS, ...POS_PATHS];
const isPos = (url) => POS_PATHS.some((p) => url.pathname === p);
const isOfflineApp = (url) => OFFLINE_PATHS.some((p) => url.pathname === p);
const isLogin = (url) => /\/(ar|en)\/login(\/|$)/.test(url.pathname);
const isStatic = (url) =>
  url.pathname.startsWith("/_next/static/") ||
  /\.(?:js|css|woff2?|png|jpg|jpeg|svg|webp|ico)$/.test(url.pathname);
const localeOf = (url) => (url.pathname.startsWith("/en") ? "en" : "ar");

// تخزين شاشة الكاشير + كل ملفاتها الثابتة المذكورة في الـHTML
// (chunks وخطوط وصور) عشان تفتح كاملة من غير نت.
// لو الجلسة مش داخلة، الطلب بيتحول لصفحة الدخول: ما نخزنش حاجة.
let precaching = null;
function precacheApp() {
  if (precaching) return precaching;
  precaching = (async () => {
    const cache = await caches.open(CACHE);
    for (const path of APP_PATHS) {
      try {
        const res = await fetch(path, { credentials: "same-origin" });
        const finalPath = new URL(res.url).pathname;
        if (!res.ok || finalPath !== path) continue; // اتحول للدخول أو خطأ
        const html = await res.clone().text();
        await cache.put(path, res);
        const assets = new Set();
        for (const m of html.matchAll(/(?:src|href)="(\/_next\/static\/[^"]+)"/g)) {
          assets.add(m[1]);
        }
        await Promise.allSettled(
          [...assets].map(async (a) => {
            if (await cache.match(a)) return;
            const r = await fetch(a, { credentials: "same-origin" });
            if (r.ok) await cache.put(a, r);
          }),
        );
      } catch {
        // النت قطع في النص: المحاولة الجاية تكمل
      }
    }
  })().finally(() => {
    // اسمح بإعادة التجهيز بعد فترة (نسخة جديدة من البرنامج مثلاً)
    setTimeout(() => {
      precaching = null;
    }, 5 * 60 * 1000);
  });
  return precaching;
}

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.add(OFFLINE_URL)));
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

// الصفحة بتطلب تجهيز الكاشير صراحة بعد تسجيل الدخول
self.addEventListener("message", (event) => {
  if (event.data && (event.data.type === "PRECACHE_OFFLINE" || event.data.type === "PRECACHE_POS")) {
    event.waitUntil(precacheApp());
  }
});

async function offlineNavigation(url) {
  const cache = await caches.open(CACHE);
  // البرنامج الأوفلاين أو الكاشير: الشاشة المخزنة (تجاهل أي query)
  if (isPos(url) || isOfflineApp(url)) {
    const page = await cache.match(url.pathname);
    if (page) return page;
  }
  const appPath = `/${localeOf(url)}/offline`;
  const app = await cache.match(appPath);
  // من الرئيسية أو الجذر: روح للبرنامج الأوفلاين (قائمة شاشات، مش كاشير إجباري)
  const isHome = /^\/(ar|en)?\/?$/.test(url.pathname);
  if (app && isHome) return Response.redirect(appPath, 302);
  // أي صفحة تانية: صفحة الانقطاع وفيها زرار «افتح البرنامج أوفلاين»
  // (الصفحة نفسها بتتأكد من وجود الكاشير في الكاش قبل ما تعرضه)
  return (await cache.match(OFFLINE_URL)) || Response.error();
}

self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;

  if (event.request.method === "GET" && isStatic(url)) {
    // كاش الأول، وتحديث في الخلفية لو النت موجود
    event.respondWith(
      caches.match(event.request).then((hit) => {
        const network = fetch(event.request)
          .then((res) => {
            if (res.ok) {
              const copy = res.clone();
              caches.open(CACHE).then((c) => c.put(event.request, copy));
            }
            return res;
          })
          .catch(() => hit);
        return hit || network;
      }),
    );
    return;
  }

  if (event.request.mode !== "navigate") return;
  event.respondWith(
    fetch(event.request)
      .then((res) => {
        // أي رد HTTP من السيرفر (حتى خطأ) يعني السيرفر وصل: نعرضه زي ما هو
        // وما نخفيهوش ورا الأوفلاين، وإلا البرنامج يفضل أوفلاين والنت شغال.
        // الأوفلاين بس لو الطلب نفسه فشل (مفيش اتصال فعلاً).
        if (res.ok && (isPos(url) || isOfflineApp(url))) {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(url.pathname, copy));
        } else if (res.ok && !isLogin(url)) {
          // أي صفحة داخلية أونلاين: جهّز البرنامج الأوفلاين في الخلفية
          event.waitUntil(precacheApp());
        }
        return res;
      })
      .catch(() => offlineNavigation(url)),
  );
});
