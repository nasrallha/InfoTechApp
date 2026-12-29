"use client";

import { useCallback, useRef } from "react";
import { lineScrollTop } from "@/lib/scroll-to-line";

// تمرير حاوية الأصناف الداخلية لآخر صنف اتضاف (أو لصنف كميته زادت)
// من غير ما الصفحة تتحرك ومن غير ما التركيز يسيب خانة البحث/الباركود.
// الاستعمال: const { ref, scrollToLine } = useScrollToLine();
// - ref على الكارت/الحاوية اللي فيها الجدول أو سطور السلة
// - scrollToLine(key) بعد الإضافة: key هو مفتاح السطر (rowKey في antd
//   أو data-line-key في سلة الكاشير)، ولو مفيش key بينزل لآخر الحاوية.
export function useScrollToLine() {
  const ref = useRef(null);
  const scrollToLine = useCallback((key) => {
    // فريمَين: الأول عشان React يرسم السطر الجديد، والتاني عشان
    // المتصفح يحسب ارتفاعه قبل ما نقيس موضعه
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        const root = ref.current?.nativeElement ?? ref.current;
        if (!root) return;
        const container =
          root.querySelector(".ant-table-body, .ant-table-content") ??
          (root.classList?.contains("pos-cart__lines") ? root : null) ??
          root.querySelector(".pos-cart__lines");
        if (!container || container.scrollHeight <= container.clientHeight)
          return;
        const esc =
          typeof CSS !== "undefined" && CSS.escape
            ? CSS.escape(String(key))
            : String(key).replace(/["\\]/g, "\\$&");
        const row =
          key != null
            ? root.querySelector(
                `[data-row-key="${esc}"], [data-line-key="${esc}"]`,
              )
            : null;
        if (!row) {
          container.scrollTo({
            top: container.scrollHeight,
            behavior: "smooth",
          });
          return;
        }
        const cRect = container.getBoundingClientRect();
        const rRect = row.getBoundingClientRect();
        const head = container.querySelector(".ant-table-thead");
        const top = lineScrollTop({
          scrollTop: container.scrollTop,
          containerHeight: container.clientHeight,
          rowTop: container.scrollTop + (rRect.top - cRect.top),
          rowHeight: rRect.height,
          topOffset: head ? head.getBoundingClientRect().height : 0,
        });
        if (top != null) container.scrollTo({ top, behavior: "smooth" });
      }),
    );
  }, []);
  return { ref, scrollToLine };
}
