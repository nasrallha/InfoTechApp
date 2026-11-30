"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { PRINT_AREA } from "./invoice/InvoiceView";
import { useTranslations } from "next-intl";
import { androidPrintable, printViaRawbt } from "@/lib/android-print";
import { shouldOpenDrawer } from "@/lib/cash-drawer";
import { agentA4Printer, agentPrinter, useDevicePrint } from "./DevicePrintProvider";
import { printViaAgent } from "./agentPrint";
import { watch } from "./AgentPrinter";
import { message } from "@/components/common/feedback";
import "./printing.css";

const PX_PER_MM = 96 / 25.4;

// كل الصور جوه المستند اتحمّلت (أو فشلت) - بحد أقصى 4 ثواني عشان الطباعة ماتقفش
export function imagesReady(node, maxMs = 4000) {
  const imgs = [...(node?.querySelectorAll("img") ?? [])].filter((img) => !img.complete);
  if (!imgs.length) return Promise.resolve();
  const all = Promise.all(
    imgs.map(
      (img) =>
        new Promise((resolve) => {
          img.addEventListener("load", resolve, { once: true });
          img.addEventListener("error", resolve, { once: true });
        }),
    ),
  );
  return Promise.race([all, new Promise((resolve) => setTimeout(resolve, maxMs))]);
}

// ============================================================
// طباعة أي مستند (فاتورة شراء، مرتجع ...)
// نرسمه في عنصر مستقل داخل body ونخفي باقي الصفحة وقت الطباعة
// - A4: صفحة A4 عادية
// - الكاشير (80/58mm): طول الصفحة = طول المستند (بدون ورق زيادة)
// children: المستند نفسه، onDone: بعد إغلاق نافذة الطباعة
// - طباعة أندرويد (مفعّلة على الجهاز): الإيصال الحراري بيروح لتطبيق RawBT
//   على طول من غير نافذة، ولو فشل الرسم: نافذة الطباعة زي الأول
// ============================================================
// margin: هامش صفحة A4 بالمللي (التقارير الطويلة: كل صفحة لها هامش)
// - طابعة الإيصالات على الجهاز (شبكة / ويندوز): الإيصال الحراري بيروح لوسيط الطباعة
//   على طول، ولو الوسيط مش متصل: نافذة الطباعة زي الأول
// drawerPayments: طرق دفع البيع الجديد [{ type, amount }] ← فتح الدرج حسب إعداد الجهاز
//   (فاضي = مستند مش بيع جديد، زي إعادة الطباعة ← الدرج مايفتحش)
export default function PrintDocument({
  paperSize,
  children,
  onDone,
  margin = 0,
  drawerPayments = null,
  title = null,
}) {
  const device = useDevicePrint();
  const tAgent = useTranslations("PrintAgent");
  // آخر قيم (من غير ما الطباعة تتعاد لو اتغيّروا)
  const deviceRef = useRef({ device, drawerPayments, title, tAgent });
  useEffect(() => {
    deviceRef.current = { device, drawerPayments, title, tAgent };
  });
  const [root, setRoot] = useState(null);
  const [pageCss, setPageCss] = useState(null);
  const page = useRef(null);

  const onDoneRef = useRef(onDone);
  useEffect(() => {
    onDoneRef.current = onDone;
  });

  useEffect(() => {
    const el = document.createElement("div");
    el.className = "print-root";
    document.body.appendChild(el);
    setRoot(el);
    return () => el.remove();
  }, []);

  useEffect(() => {
    if (!root) return;

    const finish = () => onDoneRef.current?.();
    window.addEventListener("afterprint", finish, { once: true });

    let timer;
    let printTimer;
    let cancelled = false;
    // ننتظر رسم المستند وتحميل الخط والصور (الشعار بيتحمّل من السيرفر:
    // على جهاز الكاشير ممكن يتأخر، ومن غير الانتظار بيتطبع من غير شعار)، ثم نقيس طوله ونطبع
    const raf = requestAnimationFrame(() => {
      timer = setTimeout(async () => {
        await document.fonts?.ready;
        await imagesReady(page.current);
        if (cancelled) return;
        const thermal = paperSize === "80mm" || paperSize === "58mm";
        const cur = deviceRef.current;
        const openDrawer = shouldOpenDrawer(cur.device?.drawerMode, cur.drawerPayments);
        // طابعة الجهاز ← وسيط الطباعة: الإيصالات على طابعة الكاشير (ومعاها فتح الدرج)،
        // والـ A4 على طابعة الـ A4 (ويندوز بالدرايفر)
        const agent = thermal
          ? agentPrinter(cur.device)
          : paperSize === "A4"
            ? agentA4Printer(cur.device)
            : null;
        // طابعة محفوظة للجهاز بس مش في الفرع الحالي ← تنبيه (والطباعة من المتصفح)
        const missing = thermal
          ? cur.device?.missing?.receipt
          : paperSize === "A4" && cur.device?.missing?.a4;
        if (!agent && missing)
          message.warning({ duration: 8, content: cur.tAgent("FallbackPrinter", { printer: "" }) });
        if (agent && page.current) {
          root.style.visibility = "visible";
          try {
            // مهلة 15 ثانية: الإرسال علّق ← نافذة الطباعة (بدل ما الزرار يفضل يلف)
            const sent = await Promise.race([
              printViaAgent(page.current, {
                paperSize,
                printerId: agent.id,
                title: cur.title,
                // الدرج متوصّل بطابعة الكاشير بس
                openDrawer: thermal && openDrawer,
              }),
              new Promise((_, reject) => setTimeout(() => reject(new Error("Timeout")), 15_000)),
            ]);
            if (sent.ids) {
              watch(sent.ids, cur.tAgent);
              if (!cancelled) setTimeout(finish, 300);
              return;
            }
            // رجعت للمتصفح: السبب في رسالة (الوسيط مش متصل بالفرع / الطابعة مش في الفرع)
            message.warning({
              duration: 8,
              content: cur.tAgent(sent.reason === "offline" ? "FallbackOffline" : "FallbackPrinter", {
                printer: agent.name ?? "",
              }),
            });
          } catch (e) {
            console.error("[agent-print]", e);
            message.warning({
              duration: 8,
              content: cur.tAgent("FallbackError", { error: e?.message ?? "" }),
            });
          } finally {
            root.style.visibility = "";
          }
          if (cancelled) return;
        }
        if (androidPrintable(paperSize) && page.current) {
          // العنصر مخفي (visibility) ← يبان بره الشاشة وقت الرسم بس
          root.style.visibility = "visible";
          try {
            await printViaRawbt(page.current, paperSize, { openDrawer });
            if (!cancelled) setTimeout(finish, 300);
            return;
          } catch (e) {
            console.error("[android-print]", e);
          } finally {
            root.style.visibility = "";
          }
          if (cancelled) return;
        }
        if (paperSize === "A4" || paperSize === "A4L") {
          // A4L = A4 بالعرض (التقارير العريضة)
          const size = paperSize === "A4L" ? "A4 landscape" : "A4";
          setPageCss(`@page { size: ${size}; margin: ${margin}mm; }`);
        } else {
          // صفحة الكاشير بعرض الطباعة الفعلي (72/48mm) وبطول المستند
          // (لو الصفحة أعرض من ورق الطابعة، المستند العربي بيتقص من الشمال)
          // +3mm احتياط، وأقل طول = العرض + 10mm: الصفحة الأقصر من عرضها
          // (تذكرة مطبخ / إيصال قصير) المتصفح بيعتبرها عرضية والطابعة بتطبعها بالعرض
          const widthMm = PRINT_AREA[paperSize] ?? 72;
          const heightMm = Math.max(
            widthMm + 10,
            Math.ceil((page.current?.offsetHeight ?? 0) / PX_PER_MM) + 3,
          );
          setPageCss(
            `@page { size: ${widthMm}mm ${heightMm}mm; margin: 0; }`,
          );
        }
        printTimer = setTimeout(() => window.print(), 150);
      }, 300);
    });

    return () => {
      cancelled = true;
      cancelAnimationFrame(raf);
      clearTimeout(timer);
      clearTimeout(printTimer);
      window.removeEventListener("afterprint", finish);
    };
  }, [root, paperSize, margin]);

  if (!root) return null;

  return createPortal(
    <>
      {pageCss && <style>{pageCss}</style>}
      <div ref={page} className="print-page">
        {children}
      </div>
    </>,
    root,
  );
}
