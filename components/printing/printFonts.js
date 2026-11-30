"use client";

import { getFontEmbedCSS } from "html-to-image";

// ============================================================
// خطوط الطباعة كصورة (وسيط الطباعة / أندرويد): بتتحمّل مرة واحدة وتتحفظ
// من غيرها html-to-image بيحمّل خطوط الصفحة كلها (العربي بأوزانه) مع كل طباعة ← بطء ثواني
// ============================================================
let cached = null;

export function printFontCss(node) {
  if (!cached)
    cached = getFontEmbedCSS(node).catch(() => {
      // فشل: نجرّب تاني المرة الجاية
      cached = null;
      return undefined;
    });
  return cached;
}
