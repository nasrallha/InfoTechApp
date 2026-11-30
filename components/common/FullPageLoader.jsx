"use client";
import { Spin } from "antd";
import { C } from "@/lib/theme";

// شاشة تحميل كاملة (أثناء التأكد من الجلسة / أول ما الموقع يفتح)
// التوسيط مكتوب جوه العنصر نفسه (مش classes): في أول فتحة ملف التنسيق ممكن يتأخر،
// فالعلامة كانت بتطلع فوق على اليمين بدل نص الشاشة
export default function FullPageLoader() {
  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 1000,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        background: C.bg,
      }}
    >
      <Spin size="large" />
    </div>
  );
}
