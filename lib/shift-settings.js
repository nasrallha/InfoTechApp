// ============================================================
// إعدادات الورديات (المالك) - من غير قاعدة بيانات (السيرفر والمتصفح)
// - multiDrawer: أكتر من درج في وردية الفرع (كل كاشير بدرجه) - مقفول افتراضيًا
//   false (الافتراضي) ← درج واحد للفرع: الباقيين ينضموا له (بصلاحية الانضمام)
// - autoClose: وردية الفرع بتتقفل لوحدها مع آخر درج
//   false ← المدير / المشرف بيقفلها يدوي (بعد قفل كل الأدراج)
// - periods: أوقات الورديات [{ arName, enName, start: "08:00", end: "16:00" }]
//   وردية الفرع بتاخد اسم الفترة اللي فيها وقت الفتح (اختياري)
// ============================================================

export const DEFAULT_SHIFT_SETTINGS = { multiDrawer: false, autoClose: true, autoTransition: false, periods: [] };

const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
export const isTime = (v) => typeof v === "string" && TIME_RE.test(v);

// القيمة المحفوظة (JSON) ← إعدادات سليمة
export function normalizeShiftSettings(raw) {
  const s = raw && typeof raw === "object" ? raw : {};
  const periods = Array.isArray(s.periods)
    ? s.periods
        .filter((p) => p && isTime(p.start) && isTime(p.end) && String(p.arName ?? "").trim())
        .map((p) => ({
          arName: String(p.arName).trim().slice(0, 50),
          enName: String(p.enName ?? "").trim().slice(0, 50),
          start: p.start,
          end: p.end,
        }))
    : [];
  return {
    multiDrawer: s.multiDrawer === true,
    autoClose: s.autoClose !== false,
    // الانتقال التلقائي بمواعيد الفترات: مقفول افتراضيًا (مفيش تغيير سلوك للعملاء الحاليين)
    autoTransition: s.autoTransition === true,
    periods,
  };
}

// الدقايق من أول اليوم (08:30 ← 510)
const minutes = (hhmm) => {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
};

// الساعة دلوقتي بتوقيت السعودية (HH:mm)
export const riyadhTime = (date = new Date()) =>
  new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Riyadh",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(date);

// الفترة اللي فيها الوقت ده (الفترة اللي بتعدّي نص الليل: 22:00 ← 06:00 مدعومة)
export function periodAt(periods, time = riyadhTime()) {
  const now = minutes(time);
  return (
    (periods ?? []).find((p) => {
      const a = minutes(p.start);
      const b = minutes(p.end);
      return a <= b ? now >= a && now < b : now >= a || now < b;
    }) ?? null
  );
}

// ============================================================
// جداول الورديات لكل فرع + الانتقال التلقائي
// الفترة ممكن تعدّي نص الليل، والبداية = النهاية معناها ٢٤ ساعة.
// التداخل ممنوع (ورديتين في نفس الوقت على نفس الفرع)، والفجوات مسموحة
// (الفرع مقفول بين الورديات) لكن مفيش انتقال تلقائي جواها.
// ============================================================
export const periodDuration = (p) => {
  const d = (minutes(p.end) - minutes(p.start) + 1440) % 1440;
  return d === 0 ? 1440 : d;
};

export function validateShiftPeriods(periods = []) {
  const covered = new Array(1440).fill(false);
  for (const p of periods) {
    const start = minutes(p.start);
    for (let i = 0; i < periodDuration(p); i++) {
      const m = (start + i) % 1440;
      if (covered[m]) return { ok: false, error: "overlap" };
      covered[m] = true;
    }
  }
  return { ok: true, gapMinutes: covered.filter((x) => !x).length };
}

// أجزاء التاريخ/الوقت بتوقيت السعودية لأي لحظة
export function riyadhParts(date = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Riyadh", year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
  }).formatToParts(date);
  const v = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  return { day: `${v.year}-${v.month}-${v.day}`, time: `${v.hour}:${v.minute}`, seconds: Number(v.second) };
}
const shiftDay = (day, delta) => {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + delta);
  return d.toISOString().slice(0, 10);
};
// لحظة (Date) ليوم + ساعة بتوقيت السعودية (ثابت +03:00، مفيش توقيت صيفي)
export const riyadhDateTime = (day, time) => new Date(`${day}T${time}:00+03:00`);

// نسخة الفترة اللي شغالة في لحظة معينة: { period, startAt, endAt, businessDay }
// businessDay = يوم بداية الفترة بتوقيت السعودية (12:00←03:00 يومها يوم البداية)
export function periodInstanceAt(periods, date = new Date()) {
  const { day, time } = riyadhParts(date);
  const now = minutes(time);
  for (const p of periods ?? []) {
    const start = minutes(p.start);
    const dur = periodDuration(p);
    const elapsed = (now - start + 1440) % 1440;
    if (dur < 1440 && elapsed >= dur) continue;
    // الفترة بدأت امبارح لو الوقت الحالي قبل ساعة البداية ولسه جواها
    const startDay = now < start ? shiftDay(day, -1) : day;
    const startAt = riyadhDateTime(startDay, p.start);
    if (date < startAt) continue;
    const endAt = new Date(startAt.getTime() + dur * 60000);
    if (date >= endAt) continue;
    return { period: p, startAt, endAt, businessDay: startDay };
  }
  return null;
}
