// ============================================================
// أخطاء قاعدة البيانات: نحوّل الخطأ التقني لنوع مفهوم + خطوات الحل
// (يُستخدم في السيرفر وفي صفحة الخطأ في المتصفح)
//
// الأنواع:
//   unreachable = سيرفر MySQL متوقف أو العنوان غلط (لا يوجد اتصال)
//   auth        = اسم المستخدم أو كلمة المرور في .env غلط
//   notFound    = اسم قاعدة البيانات غير موجود
//   schema      = جداول/أعمدة ناقصة (لم يتم تشغيل npm run db:deploy)
//   null        = ليس خطأ قاعدة بيانات
// ============================================================

// كل النصوص المرتبطة بالخطأ (الرسالة + سبب الـ driver) في نص واحد للبحث فيه
function errorText(error) {
  if (!error) return "";
  const parts = [
    error.message,
    error.code,
    error.cause?.message,
    error.cause?.code,
  ];
  const driver = error.meta?.driverAdapterError;
  if (driver) {
    parts.push(driver.message, driver.cause?.message, driver.cause?.code);
    try {
      parts.push(JSON.stringify(driver.cause));
    } catch {
      // تجاهل
    }
  }
  return parts.filter(Boolean).join(" ");
}

// كل أكواد الخطأ المحتملة: Prisma بيحط الكود أحياناً في cause أو
// في meta.driverAdapterError مش في error.code مباشرة
function errorCodes(error) {
  if (!error || typeof error === "string") return [];
  const driver = error.meta?.driverAdapterError;
  return [
    error.code,
    error.cause?.code,
    error.meta?.code,
    driver?.cause?.code,
    driver?.cause?.originalCode,
  ].filter(Boolean);
}

export function dbErrorKind(error) {
  if (!error) return null;
  // redirect / notFound من Next: مش أخطاء قاعدة بيانات أبداً،
  // لازم تكمل طريقها (وإلا الصفحة تتكسر بدل ما تتحول)
  const digest = typeof error === "string" ? "" : (error.digest ?? "");
  if (/^NEXT_(REDIRECT|NOT_FOUND|HTTP_ERROR_FALLBACK)/.test(digest))
    return null;
  const codes = errorCodes(error);
  const text = typeof error === "string" ? error : errorText(error);
  const has = (...list) => list.some((c) => codes.includes(c) || text.includes(c));

  // جداول أو أعمدة ناقصة: قاعدة البيانات أقدم من الكود
  if (
    has("P2021", "P2022") ||
    /does not exist in the current database|(column|table|field)[^\n]*does not exist|ER_NO_SUCH_TABLE|ER_BAD_FIELD_ERROR|Unknown column|Unknown table|Unknown field|Unknown argument|Invalid `prisma\.[^`]+` invocation/i.test(
      text,
    )
  )
    return "schema";

  // بيانات الدخول لقاعدة البيانات غلط
  if (
    has("P1000") ||
    /ER_ACCESS_DENIED|Access denied for user|RSA public key|ER_AUTHENTICATION_PLUGIN/i.test(
      text,
    )
  )
    return "auth";

  // اسم القاعدة غير موجود
  if (has("P1003") || /ER_BAD_DB_ERROR|Unknown database/i.test(text))
    return "notFound";

  // لا يوجد اتصال أصلاً (السيرفر متوقف / العنوان أو المنفذ غلط / مهلة)
  if (
    has("P1001", "P1002", "P1008", "P1017", "P2024", "TenantDbUnavailable") ||
    /TenantDbUnavailable|NoCompany|CompanyNotFound|CompanyNotReady/.test(text) ||
    /pool timeout|ECONNREFUSED|ETIMEDOUT|EHOSTUNREACH|ENOTFOUND|Can't reach database|Connection refused|connection closed|socket has unexpectedly been closed|Server has closed the connection|Connection lost|ER_CON_COUNT_ERROR|Too many connections/i.test(
      text,
    )
  )
    return "unreachable";

  return null;
}

// مفتاح رسالة قصيرة (قسم Alerts) لكل نوع، للـ actions
export const DB_ALERT = {
  unreachable: "DatabaseUnavailable",
  auth: "DatabaseAuthFailed",
  notFound: "DatabaseNotFound",
  schema: "DatabaseNeedsMigration",
};
