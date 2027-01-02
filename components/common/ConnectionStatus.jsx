"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Button, Result } from "antd";
import {
  CloudServerOutlined,
  DatabaseOutlined,
  DisconnectOutlined,
  ReloadOutlined,
} from "@ant-design/icons";
import { useTranslations } from "next-intl";
import { message } from "@/components/common/feedback";
import { C } from "@/lib/theme";

// ============================================================
// شاشة واضحة لما الاتصال يقع (في كل صفحات البرنامج)
// - مفيش إنترنت عند المستخدم        ← "مفيش اتصال بالإنترنت"
// - إنترنت شغال بس السيرفر مش بيرد   ← "مشكلة في السيرفر"
// - السيرفر شغال وقاعدة البيانات واقفة ← "مشكلة في قاعدة البيانات"
// الشاشة بتغطي البرنامج من غير ما تمسح اللي على الشاشة (الفاتورة اللي بتتعمل
// بتفضل زي ما هي)، وبتختفي لوحدها أول ما الاتصال يرجع
// الفحص: /api/health كل دقيقة، وبسرعة أكبر وقت المشكلة، ولما الشاشة ترجع للواجهة
// + تسجيل Service Worker بيعرض صفحة offline.html لو حد فتح الموقع والنت فاصل
// ============================================================
const CHECK_OK_MS = 60_000;
const CHECK_BAD_MS = 8_000;
const TIMEOUT_MS = 6_000;

async function probe() {
  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    return "offline";
  }
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(`/api/health?t=${Date.now()}`, {
      cache: "no-store",
      signal: ctrl.signal,
    });
    if (res.ok) return "ok";
    if (res.status === 503) {
      const body = await res.json().catch(() => null);
      if (body && body.db === false) return "db";
    }
    return "server";
  } catch {
    return navigator.onLine === false ? "offline" : "server";
  } finally {
    clearTimeout(timer);
  }
}

const ICONS = {
  offline: <DisconnectOutlined style={{ color: C.warningText }} />,
  server: <CloudServerOutlined style={{ color: C.dangerText }} />,
  db: <DatabaseOutlined style={{ color: C.dangerText }} />,
};

export default function ConnectionStatus() {
  const t = useTranslations("Connection");
  const [state, setState] = useState("ok");
  const [checking, setChecking] = useState(false);
  const stateRef = useRef("ok");
  const lastCheck = useRef(0);

  const check = useCallback(
    async (manual = false) => {
      lastCheck.current = Date.now();
      if (manual) setChecking(true);
      const next = await probe();
      if (manual) setChecking(false);
      if (next === "ok" && stateRef.current !== "ok") {
        message.success(t("Back"));
      }
      stateRef.current = next;
      setState(next);
    },
    [t],
  );

  // أحداث المتصفح: النت فصل / رجع، والشاشة رجعت للواجهة
  useEffect(() => {
    const onOffline = () => {
      stateRef.current = "offline";
      setState("offline");
    };
    const onOnline = () => check();
    const onVisible = () => {
      if (document.visibilityState === "visible") {
        if (Date.now() - lastCheck.current > 15_000) check();
      }
    };
    // طلب للسيرفر فشل في أي حتة (حفظ مثلاً): نفحص على طول
    const onRejection = (e) => {
      const msg = String(e?.reason?.message ?? e?.reason ?? "");
      if (/fetch|network|load failed/i.test(msg)) check();
    };
    if (navigator.onLine === false) onOffline();
    window.addEventListener("offline", onOffline);
    window.addEventListener("online", onOnline);
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("unhandledrejection", onRejection);
    return () => {
      window.removeEventListener("offline", onOffline);
      window.removeEventListener("online", onOnline);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("unhandledrejection", onRejection);
    };
  }, [check]);

  // فحص دوري (أسرع وقت المشكلة عشان الشاشة تختفي أول ما الاتصال يرجع)
  useEffect(() => {
    const timer = setInterval(
      () => {
        if (document.visibilityState === "visible") check();
      },
      state === "ok" ? CHECK_OK_MS : CHECK_BAD_MS,
    );
    return () => clearInterval(timer);
  }, [state, check]);

  // مزامنة تلقائية من أي صفحة: أول ما البرنامج يفتح أونلاين، ولما النت
  // يرجع، ودورياً والشاشة مفتوحة - من غير ما يدخل شاشة المزامنة يدوياً.
  // (قبل كده المزامنة كانت بتشتغل بس لو شاشة الكاشير/الأوفلاين مفتوحة)
  useEffect(() => {
    if (/\/(ar|en)\/login(\/|$)/.test(window.location.pathname)) return;
    let busy = false;
    const trySync = async () => {
      if (busy || navigator.onLine === false) return;
      busy = true;
      try {
        const [
          { outboxAll, outboxRemove, outboxAdd, kvSet, runOfflineSyncExclusive, pruneAfterSync, saveSnapshot },
          { syncOfflineAction, offlineSnapshotAction },
        ] = await Promise.all([
          import("@/components/offline/offline-store"),
          import("@/actions/offline.actions"),
        ]);
        await runOfflineSyncExclusive(async () => {
          const entries = await outboxAll().catch(() => []);
          if (!entries.length) return;
          // من غير مهلة تتخلى عن الطلب: لو المزامنة بطيئة، الطلب الأول
          // لسه شغال على السيرفر وإعادة الإرسال جنبه تعمل تكرار.
          // busy والقفل بيمنعوا أي محاولة تانية لحد ما دي تخلص فعلاً.
          const res = await syncOfflineAction({ entries });
          if (!res?.success) return;
          const results = res.data?.results ?? [];
          for (const r of results) {
            if (r.ok) await outboxRemove(r.uuid).catch(() => {});
            else if (r.error !== "OfflineOtherUser") {
              const entry = entries.find((e) => e.uuid === r.uuid);
              if (entry) await outboxAdd({ ...entry, lastError: r.error }).catch(() => {});
            }
          }
          const ok = results.filter((r) => r.ok).length;
          if (ok) {
            await kvSet("lastSync", new Date().toISOString()).catch(() => {});
            message.success(t("OfflineSynced", { n: ok }));
            // لقطة طازة وبعدها تفريغ القديم والمؤقت تلقائياً عشان
            // المساحة تفضل فاضية (اللي فشل يفضل في الطابور)
            try {
              const snap = await offlineSnapshotAction();
              if (snap?.success && snap.data) {
                await saveSnapshot(snap.data.userId, snap.data.branch.id, snap.data);
                await pruneAfterSync(snap.data.userId, snap.data.branch.id);
                localStorage.setItem("offline-snapshot-at", String(Date.now()));
              }
            } catch {}
          }
        });
      } catch {
        // النت قطع في النص: المحاولة الجاية تكمل
      } finally {
        busy = false;
      }
    };
    trySync();
    const onOnline = () => trySync();
    const onVisible = () => {
      if (document.visibilityState === "visible") trySync();
    };
    window.addEventListener("online", onOnline);
    document.addEventListener("visibilitychange", onVisible);
    const timer = setInterval(trySync, 30_000);
    return () => {
      window.removeEventListener("online", onOnline);
      document.removeEventListener("visibilitychange", onVisible);
      clearInterval(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // تجهيز الأوفلاين من أي صفحة بعد تسجيل الدخول (مش لازم يفتح الكاشير الأول):
  // 1) Service Worker يخزن شاشة الكاشير وملفاتها في الخلفية
  // 2) لقطة البيانات (أصناف/أسعار/مخزون) تتخزن IndexedDB، بتتجدد
  //    كل ربع ساعة بالكتير عشان ما تتقلش على السيرفر
  useEffect(() => {
    if (navigator.onLine === false) return;
    if (/\/(ar|en)\/login(\/|$)/.test(window.location.pathname)) return;
    if (
      process.env.NODE_ENV === "production" &&
      "serviceWorker" in navigator &&
      window.isSecureContext
    ) {
      navigator.serviceWorker
        .register("/sw.js", { updateViaCache: "none" })
        .then((reg) => reg.update().catch(() => {}).then(() => reg))
        .then((reg) => {
          const sw = reg.active || reg.waiting || reg.installing;
          if (sw) sw.postMessage({ type: "PRECACHE_OFFLINE" });
          navigator.serviceWorker.ready.then((r) => {
            if (r.active) r.active.postMessage({ type: "PRECACHE_OFFLINE" });
          });
        })
        .catch(() => {});
    }
    const KEY = "offline-snapshot-at";
    const last = Number(localStorage.getItem(KEY) || 0);
    if (Date.now() - last < 15 * 60 * 1000) return;
    localStorage.setItem(KEY, String(Date.now()));
    (async () => {
      try {
        const [{ offlineSnapshotAction }, { saveSnapshot }] = await Promise.all([
          import("@/actions/offline.actions"),
          import("@/components/offline/offline-store"),
        ]);
        const res = await offlineSnapshotAction();
        if (res?.success && res.data) {
          await saveSnapshot(res.data.userId, res.data.branch.id, res.data);
        }
      } catch {
        // مفيش صلاحية كاشير أو النت قطع: الكاشير نفسه هيجرب لما يفتح
        localStorage.removeItem(KEY);
      }
    })();
  }, []);

  if (state === "ok") return null;
  // الكاشير والبرنامج الأوفلاين بيشتغلوا من لقطة الجهاز: الشاشة دي ما تغطيهمش
  // (شريط حالة الأوفلاين جوه الكاشير بيبين الحالة وعدد المعلّق)
  if (typeof window !== "undefined" && /\/(pos|offline)(\/|$|\?)/.test(window.location.pathname)) {
    return null;
  }

  return (
    <div className="conn-overlay" role="alertdialog" aria-live="assertive">
      <div className="conn-overlay__card">
        <Result
          icon={ICONS[state]}
          title={t(`${state}.title`)}
          subTitle={t(`${state}.text`)}
          extra={[
            <Button
              key="pos"
              type="primary"
              size="large"
              onClick={() => {
                const locale = window.location.pathname.startsWith("/en") ? "en" : "ar";
                window.location.href = `/${locale}/offline`;
              }}
            >
              {t("OpenOfflineApp")}
            </Button>,
            <Button
              key="retry"
              size="large"
              icon={<ReloadOutlined />}
              loading={checking}
              onClick={() => check(true)}
            >
              {checking ? t("Checking") : t("Retry")}
            </Button>,
          ]}
        >
          <ul className="conn-overlay__tips">
            {t.raw(`${state}.tips`).map((tip, i) => (
              <li key={i}>{tip}</li>
            ))}
          </ul>
          <div className="conn-overlay__note">{t("KeepData")}</div>
        </Result>
      </div>
    </div>
  );
}
