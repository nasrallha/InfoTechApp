"use client";

import { useCallback, useEffect, useRef } from "react";

// ============================================================
// قارئ الباركود من غير Enter
// القارئ بيكتب الحروف ورا بعض بسرعة جداً (أقل من 60 مللي ثانية بين كل حرف)،
// وده مستحيل لإيد إنسان. لو اتكتبت 4 حروف أو أكتر بالسرعة دي ووقف الكتابة
// (150 مللي ثانية) ← نعتبره مسح ونشغّل onScan(القيمة) من غير ما يضغط Enter
// - القارئ اللي بيبعت Enter: الـ Enter بيشتغل عادي، و cancel() بتلغي التشغيل التاني
// الاستخدام:
//   const scan = useScanDetect((code) => ...);
//   <Input onChange={(e) => { setText(e.target.value); scan.track(e.target.value); }}
//          onPressEnter={() => { scan.cancel(); ... }} />
// ============================================================
const FAST_MS = 60; // أقصى وقت بين حرفين من القارئ (بعض القارئات أبطأ من 40)
const MIN_CHARS = 4; // أقل عدد حروف سريعة نعتبره مسح
const IDLE_MS = 150; // وقف الكتابة = المسح خلص

export default function useScanDetect(onScan) {
  const st = useRef({ last: 0, fast: 0, timer: null });
  const cb = useRef(onScan);
  useEffect(() => {
    cb.current = onScan;
  });
  useEffect(() => () => clearTimeout(st.current.timer), []);

  const cancel = useCallback(() => {
    clearTimeout(st.current.timer);
    st.current.fast = 0;
  }, []);

  const track = useCallback((value) => {
    const s = st.current;
    const now = performance.now();
    const gap = now - s.last;
    s.last = now;
    // أول حرف في المسح فاصله كبير (1)، والباقي ورا بعض بسرعة
    s.fast = gap < FAST_MS ? s.fast + 1 : 1;
    clearTimeout(s.timer);
    const v = String(value ?? "").trim();
    if (!v) {
      s.fast = 0;
      return;
    }
    s.timer = setTimeout(() => {
      if (s.fast >= MIN_CHARS) {
        s.fast = 0;
        cb.current(v);
      }
    }, IDLE_MS);
  }, []);

  return { track, cancel };
}
