"use client";

import { useEffect, useRef } from "react";
import {
  customerDisplayWrites,
  formatDisplayTotal,
  normalizeCustomerDisplay,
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
    if (this.port === port && this.writer && this.baud === baud) return true;
    await this.close();
    await port.open({ baudRate: baud, dataBits: 8, stopBits: 1, parity: "none" });
    this.port = port;
    this.baud = baud;
    this.writer = port.writable.getWriter();
    this.setStatus("connected");
    return true;
  },
  // request=true: اختيار المنفذ بضغطة المستخدم (الإعدادات)
  // request=false: إعادة اتصال صامتة بمنفذ سبق اختياره (الكاشير)
  async connect(baud, { request = false } = {}) {
    if (!serialSupported()) {
      this.setStatus("unsupported");
      return false;
    }
    try {
      let [port] = await navigator.serial.getPorts();
      if (!port && request) port = await navigator.serial.requestPort();
      if (!port) {
        this.setStatus("disconnected");
        return false;
      }
      return await this.open(port, baud);
    } catch (e) {
      this.setStatus("error", e?.message || String(e));
      return false;
    }
  },
  async close() {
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
  send(settings, total) {
    const writes = customerDisplayWrites(settings, total);
    this.queue = this.queue
      .then(async () => {
        if (!this.writer) return;
        for (const w of writes) {
          await this.writer.write(w);
          await new Promise((r) => setTimeout(r, 40));
        }
      })
      .catch((e) => this.setStatus("error", e?.message || String(e)));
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
