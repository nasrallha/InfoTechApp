// شاشة العميل الخلفية: الإجمالي فقط، بكل أنواع الشاشات اللي تقدر تعرضه
// - led8: شاشة أرقام صغيرة (LED 8 أرقام) على منفذ Serial/USB-COM
// - vfd: شاشة سطرين × 20 حرف (VFD/LCD) على منفذ Serial/USB-COM
// الملف ده نقي (من غير متصفح) عشان يتختبر: تطبيع الإعدادات + بايتات كل بروتوكول.

export const CUSTOMER_DISPLAY_TYPES = ["led8", "vfd"];
export const CUSTOMER_DISPLAY_BAUDS = [2400, 9600, 19200];
// بروتوكولات كل نوع (الأول هو الافتراضي)
export const CUSTOMER_DISPLAY_PROTOCOLS = {
  led8: ["led8", "led8-plain"],
  vfd: ["epson", "cd5220", "plain"],
};

export const DEFAULT_CUSTOMER_DISPLAY = {
  enabled: false,
  type: "led8",
  protocol: "led8",
  baud: 2400,
};

export function normalizeCustomerDisplay(v) {
  const type = CUSTOMER_DISPLAY_TYPES.includes(v?.type)
    ? v.type
    : DEFAULT_CUSTOMER_DISPLAY.type;
  const protocols = CUSTOMER_DISPLAY_PROTOCOLS[type];
  return {
    enabled: v?.enabled === true,
    type,
    protocol: protocols.includes(v?.protocol) ? v.protocol : protocols[0],
    baud: CUSTOMER_DISPLAY_BAUDS.includes(Number(v?.baud))
      ? Number(v.baud)
      : type === "vfd"
        ? 9600
        : 2400,
  };
}

// الإجمالي بصيغة ثابتة خانتين عشريتين (الشاشات الصغيرة مابتعرفش غير أرقام ونقطة)
export function formatDisplayTotal(total) {
  const n = Number(total);
  const safe = Number.isFinite(n) ? Math.max(0, n) : 0;
  return (Math.round(safe * 100) / 100).toFixed(2);
}

const bytes = (...parts) => {
  const out = [];
  for (const p of parts) {
    if (typeof p === "number") out.push(p & 0xff);
    else for (const ch of String(p)) out.push(ch.charCodeAt(0) & 0x7f);
  }
  return new Uint8Array(out);
};
const pad20 = (s) => String(s).slice(0, 20).padEnd(20, " ");
const right20 = (s) => String(s).slice(0, 20).padStart(20, " ");

// تسلسل كتابات منفصلة (بعض شاشات LED8 بتاخد أمر واحد في كل كتابة)
export function customerDisplayWrites(settings, total) {
  const s = normalizeCustomerDisplay(settings);
  const amount = formatDisplayTotal(total);
  if (s.type === "led8") {
    if (s.protocol === "led8-plain") return [bytes(amount, 0x0d)];
    // LED8 الشائعة: مسح (FF) ثم الأرقام ثم مؤشر «الإجمالي» ESC s 2
    // (1 سعر الوحدة / 2 الإجمالي / 3 المدفوع / 4 الباقي)
    return [bytes(0x0c), bytes(amount), bytes(0x1b, "s2")];
  }
  if (s.type === "vfd") {
    const line1 = pad20("TOTAL");
    const line2 = right20(amount);
    if (s.protocol === "cd5220")
      // CD5220/Posiflex: تهيئة ESC @ ثم ESC Q A سطر علوي CR / ESC Q B سفلي CR
      // (من غير التهيئة بعض الشاشات بتفضل على رسالة الترحيب ومتستجيبش)
      return [
        bytes(0x1b, "@", 0x1b, "QA", line1, 0x0d),
        bytes(0x1b, "QB", line2, 0x0d),
      ];
    if (s.protocol === "plain")
      // نص عادي: تهيئة ESC @ ثم السطرين (المؤشر بيكمل للسطر التاني)
      return [bytes(0x1b, "@", line1, line2)];
    // Epson ESC/POS (DM-D): تهيئة ESC @ + مسح FF + السطر الأول
    // + نقل المؤشر US $ 1 2 + السطر التاني
    return [bytes(0x1b, "@", 0x0c, line1), bytes(0x1f, "$", 1, 2, line2)];
  }
  return [];
}

// إعادة اختيار المنفذ: بعد ما المستخدم يختار منفذ جديد من نافذة المتصفح
// ويتفتح بنجاح، المنافذ الممنوحة القديمة تتنسي (forget) عشان إعادة
// الاتصال الصامتة في الكاشير/البيع ترجع للمنفذ المختار أخيرًا بس —
// منافذ PCI (COM1..COM6) مالهاش usbVendorId يميّزها، فمفيش طريقة
// تانية نعرف بيها أنهي منفذ هو المختار بعد إعادة تحميل الصفحة.
export const portsToForget = (granted, chosen) =>
  (granted ?? []).filter((port) => port && port !== chosen);

// إلغاء نافذة اختيار المنفذ (قفلها من غير اختيار) مش خطأ اتصال:
// الاتصال الحالي وإذن المنفذ القديم يفضلوا زي ما هما
export const isSerialPickerCancel = (error) =>
  error?.name === "NotFoundError" ||
  /no port selected/i.test(error?.message || "");
