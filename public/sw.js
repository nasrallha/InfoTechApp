// ============================================================
// Service Worker:
// - صفحة "مفيش اتصال" لو الموقع اتفتح والنت أو السيرفر واقع
// - كاشير الأوفلاين: صفحة الكاشير (/ar/pos و /en/pos) وملفاتها
//   الثابتة تتخزن بعد أول فتح أونلاين، فالكاشير يفتح ويكمل
//   بيع من لقطة IndexedDB لو النت قطع أو الصفحة اتعملها تحديث.
//   البيانات نفسها مش هنا: اللقطة والطابور في IndexedDB.
// - أي صفحة تانية: شبكة الأول، ولو فشلت صفحة offline.html
// ============================================================
const CACHE = "erp-offline-v2";
const OFFLINE_URL = "/offline.html";
const POS_PATHS = ["/ar/pos", "/en/pos"];
const isPos = (url) => POS_PATHS.some((p) => url.pathname === p);
const isStatic = (url) =>
  url.pathname.startsWith("/_next/static/") ||
  /\.(?:js|css|woff2?|png|jpg|jpeg|svg|webp|ico)$/.test(url.pathname);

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

self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;

  if (event.request.method === "GET" && isStatic(url)) {
    event.respondWith(
      caches.match(event.request).then(
        (hit) =>
          hit ||
          fetch(event.request).then((res) => {
            if (res.ok) {
              const copy = res.clone();
              caches.open(CACHE).then((c) => c.put(event.request, copy));
            }
            return res;
          }),
      ),
    );
    return;
  }

  if (event.request.mode !== "navigate") return;
  event.respondWith(
    fetch(event.request)
      .then((res) => {
        if ([502, 503, 504].includes(res.status)) {
          return caches
            .match(event.request)
            .then((page) => page || caches.match(OFFLINE_URL))
            .then((page) => page || res);
        }
        if (res.ok && isPos(url)) {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(event.request, copy));
        }
        return res;
      })
      .catch(() =>
        caches
          .match(event.request)
          .then((page) => page || caches.match(OFFLINE_URL))
          .then((page) => page || Response.error()),
      ),
  );
});
