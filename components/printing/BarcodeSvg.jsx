"use client";
import { useEffect, useRef, useState } from "react";
import JsBarcode from "jsbarcode";

// رسم الباركود (الخطوط فقط) كـ SVG يملأ المساحة المتاحة له بالكامل
// value: الكود، format: CODE128 أو EAN13
// لو الكود لا يصلح لـ EAN13 (ليس 12/13 رقم) نرسمه CODE128 بدلاً منه
// gs1: باركود GS1-128 (FNC1 في الأول) لملصقات الدفعات
export default function BarcodeSvg({
  value,
  format = "CODE128",
  onInvalid,
  gs1 = false,
  unitMm = 0.33, // عرض وحدة الباركود بالمللي (بسقف 0.5 مهما كبر الملصق)
}) {
  const ref = useRef(null);
  const [failed, setFailed] = useState(false);

  // نحفظ onInvalid في ref حتى لا يعاد الرسم مع كل render للأب
  const onInvalidRef = useRef(onInvalid);
  useEffect(() => {
    onInvalidRef.current = onInvalid;
  });

  useEffect(() => {
    const svg = ref.current;
    if (!svg || !value) return;

    const draw = (fmt) => {
      let ok = true;
      JsBarcode(svg, String(value), {
        format: fmt,
        width: 2,
        height: 100,
        margin: 0,
        displayValue: false, // الرقم نكتبه نحن تحت الخطوط (بحجم يناسب الملصق)
        background: "transparent",
        ...(gs1 ? { ean128: true } : {}),
        valid: (v) => (ok = v),
      });
      return ok;
    };

    let ok = draw(gs1 ? "CODE128" : format);
    if (!ok && format !== "CODE128") {
      onInvalidRef.current?.();
      ok = draw("CODE128");
    }
    setFailed(!ok);
    if (!ok) return;

    // الرسم يملأ الارتفاع، لكن العرض له حد أقصى حسب عدد وحدات الباركود:
    // وحدة الباركود بسقف 0.5mm والعرض الكلي بسقف 62mm، فالكود مايتمددش
    // على عرض ملصق كبير (104mm) بخطوط تخينة، ويتوسط مع منطقة هادية
    // (quiet zone) 5 وحدات على كل جانب.
    const w = parseFloat(svg.getAttribute("width"));
    const h = parseFloat(svg.getAttribute("height"));
    if (w && h) {
      const quiet = 10; // 5 وحدات × عرض الوحدة (2)
      svg.setAttribute("viewBox", `${-quiet} 0 ${w + quiet * 2} ${h}`);
      const unit = Math.min(0.5, unitMm);
      svg.style.maxWidth = `${Math.min(62, (w / 2 + 10) * unit).toFixed(1)}mm`;
    }
    svg.setAttribute("shape-rendering", "crispEdges");
    svg.removeAttribute("width");
    svg.removeAttribute("height");
    svg.setAttribute("preserveAspectRatio", "none");
  }, [value, format, gs1, unitMm]);

  if (failed) return <div className="barcode-svg barcode-svg--error">{value}</div>;

  return <svg ref={ref} className="barcode-svg" />;
}
