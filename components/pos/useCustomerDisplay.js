"use client";

import { useEffect, useRef } from "react";
import {
  customerDisplayWrites,
  formatDisplayTotal,
  isSerialPickerCancel,
  normalizeCustomerDisplay,
  portsToForget,
} from "@/lib/customer-display";

// شاشة العميل الخلفية الصغيرة (LED8 أرقام / VFD سطرين) على منفذ Serial
// - Web Serial (Chrome/Edge على HTTPS أو localhost): اختيار المنفذ بضغطة
//   المستخدم أول مرة من الإعدادات، وبعدها المتصفح بيفتكر الإذن وبيتوصل لوحده
// - أي خطأ في الشاشة مايوقفش الكاشير أبداً (بيتسجل في الحالة بس)
// - الإعداد الفعّال على الجهاز ده: اختيار الجهاز (localStorage) لو موجود،
//   وإلا إعداد الشركة من الإعدادات العامة

const DEVICE_KEY = "infotech-customer-display-device";

export function readDeviceCustomerDisplay() {
  try {
    const raw = localStorage.getItem(DEVICE_KEY);
    return raw ? normalizeCustomerDisplay(JSON.parse(raw)) : null;
  } catch {
    return null;
  }
}
export function saveDeviceCustomerDisplay(settings) {
  try {
    localStorage.setItem(
      DEVICE_KEY,
      JSON.stringify(normalizeCustomerDisplay(settings)),
    );
  } catch {
    /* التخزين مقفول: الإعداد يفضل على إعداد الشركة */
  }
}
export const effectiveCustomerDisplay = (companySettings) =>
  readDeviceCustomerDisplay() ?? normalizeCustomerDisplay(companySettings);

export const serialSupported = () =>
  typeof navigator !== "undefined" && "serial" in navigator;

// مدير منفذ واحد للصفحة كلها (الإعدادات والكاشير بيشاركوه)
const manager = {
  port: null,
  writer: null,
  baud: null,
  queue: Promise.resolve(),
  status: "disconnected", // disconnected | connected | unsupported | error
  error: "",
  listeners: new Set(),
  setStatus(status, error = "") {
    this.status = status;
    this.error = error;
    for (const fn of this.listeners) fn(status, error);
  },
  onStatus(fn) {
    this.listeners.add(fn);
    fn(this.status, this.error);
    return () => this.listeners.delete(fn);
  },
  async open(port, baud) {
    // نفس المنفذ ونفس السرعة واتصال سليم: مفيش إعادة فتح
    // تغيير السرعة وانت متصل بيقفل ويعيد الفتح بالسرعة الجديدة على نفس
    // المنفذ الممنوح (من غير نافذة اختيار تاني)
    if (
      this.port === port &&
      this.writer &&
      this.baud === baud &&
      this.status === "connected"
    )
      return true;
    await this.close();
    await port.open({
      baudRate: baud,
      dataBits: 8,
      stopBits: 1,
      parity: "none",
      flowControl: "none",
    });
    this.port = port;
    this.baud = baud;
    this.writer = port.writable.getWriter();
    // بعض شاشات VFD الداخلية مابتستجيبش غير وخطوط DTR/RTS مفعّلة
    try {
      await port.setSignals({ dataTerminalReady: true, requestToSend: true });
    } catch {
      /* منفذ ما بيدعمش الإشارات: الكتابة تكمل عادي */
    }
    this.setStatus("connected");
    return true;
  },
  // picker=true (زرار «اتصال واختيار المنفذ» في الإعدادات): نافذة
  //   اختيار المنفذ تفتح في كل ضغطة، حتى لو في منفذ ممنوح/متصل،
  //   عشان المستخدم يقدر يجرّب منفذ تاني (COM1..COM6). النافذة بتفتح
  //   قبل قفل الاتصال الحالي: إلغاؤها مايخسرش الاتصال ولا الإذن.
  // request=true (اختبار/تصفير في الإعدادات): المنفذ الحالي/الممنوح،
  //   والنافذة بس لو مفيش منفذ ممنوح أصلًا.
  // من غير حاجة (الكاشير/البيع): إعادة اتصال صامتة بالمنفذ الممنوح،
  //   وهو المختار أخيرًا لأن القديم بيتنسي بعد كل اختيار ناجح.
  async connect(baud, { request = false, picker = false } = {}) {
    if (!serialSupported()) {
      this.setStatus("unsupported");
      return false;
    }
    try {
      let port;
      if (picker) {
        port = await navigator.serial.requestPort();
      } else {
        [port] = await navigator.serial.getPorts();
        if (!port && request) port = await navigator.serial.requestPort();
      }
      if (!port) {
        this.setStatus("disconnected");
        return false;
      }
      const ok = await this.open(port, baud);
      if (ok && picker) {
        // الاختيار نجح واتفتح: انسى أي منفذ ممنوح قديم عشان الاتصال
        // الصامت بعد كده مايرجعش لمنفذ غلط. فشل النسيان مايوقفش حاجة.
        try {
          const granted = await navigator.serial.getPorts();
          for (const old of portsToForget(granted, port)) {
            try {
              await old.forget?.();
            } catch {}
          }
        } catch {}
      }
      return ok;
    } catch (e) {
      // إلغاء النافذة وانت متصل: الاتصال الحالي يفضل شغال زي ما هو
      if (picker && isSerialPickerCancel(e) && this.writer) {
        this.setStatus("connected");
        return false;
      }
      this.setStatus("error", e?.message || String(e));
      return false;
    }
  },
  async close() {
    // استنى الكتابات المعلّقة تخلص قبل القفل (تغيير السرعة/قطع الاتصال)
    try {
      await this.queue;
    } catch {}
    try {
      this.writer?.releaseLock();
    } catch {}
    this.writer = null;
    try {
      await this.port?.close();
    } catch {}
    this.port = null;
    this.baud = null;
    if (this.status === "connected") this.setStatus("disconnected");
  },
  // كتابة متسلسلة بمهلة صغيرة بين الأوامر (LED8 بتاخد أمر في كل كتابة)
  // بترجع true لو الكتابة وصلت، وfalse لو فشلت (الخطأ بيظهر في الحالة)
  send(settings, total) {
    const writes = customerDisplayWrites(settings, total);
    const run = this.queue.then(async () => {
      if (!this.writer) return false;
      for (const w of writes) {
        await this.writer.write(w);
        await new Promise((r) => setTimeout(r, 40));
      }
      return true;
    });
    this.queue = run.catch(async (e) => {
      this.setStatus("error", e?.message || String(e));
      // كاتب بايظ مايفضلش ماسك المنفذ: صفّر عشان الاتصال الجاي يعيد الفتح
      try {
        this.writer?.releaseLock();
      } catch {}
      this.writer = null;
      try {
        await this.port?.close();
      } catch {}
      this.port = null;
      this.baud = null;
      return false;
    });
    return this.queue;
  },
};

export const customerDisplayManager = manager;

// الكاشير وشاشة البيع: يبعت الإجمالي الحالي بس (فاضي/بعد الحفظ = 0.00)،
// من غير ما يعطّل البيع. المنفذ نفسه حصري: لو تبويب تاني (كاشير/بيع)
// ماسكه، الاتصال هنا بيفشل بهدوء والشاشة تفضل مع التبويب الأول.
let activeHooks = 0;
let zeroTimer = null;
let lastSettings = null;

export function useCustomerDisplay(companySettings, total) {
  const lastSent = useRef(null);
  // الخروج من الشاشة (تنقّل/قفل) ← تصفير، إلا لو شاشة بيع تانية لسه
  // مفتوحة في نفس الصفحة أو التنقّل رايح لشاشة بيع على طول
  useEffect(() => {
    activeHooks += 1;
    if (zeroTimer) clearTimeout(zeroTimer);
    return () => {
      activeHooks -= 1;
      if (activeHooks > 0 || !lastSettings?.enabled) return;
      zeroTimer = setTimeout(() => {
        if (activeHooks === 0 && manager.writer)
          manager.send(lastSettings, 0);
      }, 400);
    };
  }, []);
  useEffect(() => {
    // null = الشاشة دي مش بيع (عرض سعر): ما تبعتش حتى لو الجهاز مفعّل
    if (companySettings == null) return;
    const settings = effectiveCustomerDisplay(companySettings);
    lastSettings = settings;
    if (!settings.enabled) return;
    const amount = formatDisplayTotal(total);
    const timer = setTimeout(async () => {
      if (lastSent.current === amount) return;
      lastSent.current = amount;
      if (await manager.connect(settings.baud)) manager.send(settings, amount);
    }, 120);
    return () => clearTimeout(timer);
  }, [companySettings, total]);
}
