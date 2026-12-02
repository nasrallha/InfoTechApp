import { readFile } from "fs/promises";
import path from "path";

// ============================================================
// تحميل وسيط الطباعة: /api/downloads/print-agent
// - الملف بيتقري من القرص وقت الطلب (public/downloads/InfoTech-Print-Agent.exe)
// - Next في الإنتاج بيعرض ملفات public اللي كانت موجودة وقت الـ build بس،
//   فالملف اللي بيتنسخ بعد الـ build كان بيرجّع 404 ← هنا بيتقري على طول
// - الملف مش في git: بيتنسخ على السيرفر بإيدك
// ============================================================
const FILE_NAME = "InfoTech-Print-Agent.exe";

export async function GET() {
  const filePath = path.join(process.cwd(), "public", "downloads", FILE_NAME);
  try {
    const data = await readFile(filePath);
    return new Response(data, {
      headers: {
        "Content-Type": "application/octet-stream",
        "Content-Disposition": `attachment; filename="${FILE_NAME}"`,
        "Content-Length": String(data.length),
        // نسخة جديدة بنفس الاسم ← المتصفح ما يحتفظش بالقديمة
        "Cache-Control": "no-store",
      },
    });
  } catch {
    return new Response(
      "Print agent file not found on the server (public/downloads/InfoTech-Print-Agent.exe)",
      { status: 404 },
    );
  }
}
