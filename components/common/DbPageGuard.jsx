import { withDb } from "@/lib/db-guard";
import DbErrorScreen from "@/components/common/DbErrorScreen";

// ============================================================
// حماية تحميل بيانات صفحة (Server Component) من أخطاء قاعدة البيانات
// - نلفّ محتوى الصفحة نفسه (مش الـ layout) عشان خطأ زي عمود ناقص
//   (P2022: قاعدة أقدم من الكود) يظهر هنا في السيرفر بنوعه الحقيقي
//   «قاعدة البيانات تحتاج إلى تحديث» بدل ما يوصل لصفحة الخطأ العامة
//   في الإنتاج برسالة مخفية وتظهر كأنها مشكلة اتصال.
// - redirect / notFound / NoAccess: مش أخطاء قاعدة بيانات، بتكمل
//   طريقها كما هي (withDb يعيد رمي أي خطأ غير معروف).
// الاستخدام: <DbPageGuard content={Content} contentProps={{ params }} />
// ============================================================
export default async function DbPageGuard({ content: Content, contentProps = {}, label = "page" }) {
  const { data, dbError } = await withDb(() => Content(contentProps), label);
  if (dbError) return <DbErrorScreen {...dbError} />;
  return data;
}
