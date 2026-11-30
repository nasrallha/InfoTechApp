"use client";

import { toPng } from "html-to-image";
import { createPrintJobsAction } from "@/actions/print-agent.actions";
import { PRINT_AREA } from "./invoice/InvoiceView";
import { printFontCss } from "./printFonts";

// نقط الطباعة (203dpi) لكل مقاس: 72mm = 576 | 48mm = 384
// A4: ~200dpi (1654 نقطة بعرض الورقة) - ويندوز بيظبطها على الطابعة
const DOTS = { "80mm": 576, "58mm": 384, A4: 1654 };
const PX_PER_MM = 96 / 25.4;

// ============================================================
// إيصال مرسوم في الصفحة ← صورة بدقة الطابعة ← مهمة على وسيط الطباعة
// (طابعة الإيصالات على الجهاز: شبكة / ويندوز) + فتح الدرج لو مطلوب
// بيرجّع أرقام المهام، أو null لو الوسيط مش متصل / فشل (← نافذة الطباعة)
// ============================================================
export async function printViaAgent(node, { paperSize, printerId, title, openDrawer }) {
  const paper = paperSize === "A4" ? "A4" : paperSize === "58mm" ? "58mm" : "80mm";
  const widthPx = node.offsetWidth || PRINT_AREA[paper] * PX_PER_MM;
  const dataUrl = await toPng(node, {
    backgroundColor: "#ffffff",
    pixelRatio: DOTS[paper] / widthPx,
    cacheBust: false,
    // الخطوط من الكاش (مش بتتحمّل مع كل طباعة)
    fontEmbedCSS: await printFontCss(node),
  });
  const res = await createPrintJobsAction([
    {
      printerId,
      image: dataUrl.slice(dataUrl.indexOf(",") + 1),
      title: title ?? null,
      openDrawer: Boolean(openDrawer),
    },
  ]);
  // السبب لو مااتبعتش (عشان الشاشة تقول ليه رجعت للمتصفح)
  if (!res.success) throw new Error(res.reason?.text || res.error || "Error");
  if (!res.data.online) return { ids: null, reason: "offline" };
  if (!res.data.ids.length) return { ids: null, reason: "printer" };
  return { ids: res.data.ids, reason: null };
}
