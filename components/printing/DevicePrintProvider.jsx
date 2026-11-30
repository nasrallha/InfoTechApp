"use client";

import { createContext, useContext } from "react";

// ============================================================
// إعداد الطباعة على الجهاز ده (من السيرفر في الـ layout):
// { drawerMode, printer: { id, name, connection, paperSize, copies } | null }
// printer شبكة / ويندوز ← الإيصال بيروح لوسيط الطباعة (ومعاه فتح الدرج)
// printer null / المتصفح ← نافذة الطباعة زي الأول
// ============================================================
const Ctx = createContext({ drawerMode: "cash", printer: null });

export function DevicePrintProvider({ config, children }) {
  return <Ctx value={config ?? { drawerMode: "cash", printer: null }}>{children}</Ctx>;
}

export const useDevicePrint = () => useContext(Ctx);

// الطابعة بتطبع عن طريق الوسيط؟ (شبكة / ويندوز - مش المتصفح)
const viaAgent = (p) => (p && p.connection && p.connection !== "browser" ? p : null);

// الإيصال (الكاشير 80 / 58) بيروح للوسيط؟
export const agentPrinter = (config) => viaAgent(config?.printer);

// الفاتورة A4 بتروح للوسيط؟ (طابعة A4 متعرّفة على ويندوز)
export const agentA4Printer = (config) => viaAgent(config?.a4Printer);
