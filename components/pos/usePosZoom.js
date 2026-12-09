"use client";

import { useEffect } from "react";

// ============================================================
// زوم الكاشير للشاشات الصغيرة (لابتوب / شاشة كاشير صغيرة)
// الشاشة مصممة على مقاس حوالي 1300×880. أصغر من كده ← زوم أوتوماتيك
// (زي زوم المتصفح بالظبط: كل حاجة بتصغر بنفس النسبة) عشان كل الأزرار تبان
// - الموبايل والتابلت (عرض أقل من 901): من غير زوم (ليهم تصميمهم)
// - الشاشات الكبيرة: 100%
// - على html (عشان النوافذ والقوائم تصغر معاها) وبيرجع 100% لما تخرج من الكاشير
// ============================================================
const DESIGN_W = 1300;
const DESIGN_H = 880;
const MIN_ZOOM = 0.7;

function zoomFor(w, h) {
  if (w < 901) return 1;
  const z = Math.min(1, w / DESIGN_W, h / DESIGN_H);
  return Math.max(MIN_ZOOM, Math.round(z * 100) / 100);
}

export default function usePosZoom() {
  useEffect(() => {
    const root = document.documentElement;
    const apply = () => {
      const z = zoomFor(window.innerWidth, window.innerHeight);
      if (z === 1) {
        root.style.removeProperty("zoom");
        root.style.removeProperty("--pos-zoom");
      } else {
        root.style.zoom = String(z);
        root.style.setProperty("--pos-zoom", String(z));
      }
    };
    apply();
    window.addEventListener("resize", apply);
    return () => {
      window.removeEventListener("resize", apply);
      root.style.removeProperty("zoom");
      root.style.removeProperty("--pos-zoom");
    };
  }, []);
}
