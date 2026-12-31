"use client";
import { useTranslations } from "next-intl";
import { buildGs1 } from "@/lib/gs1";
import { formatDay } from "@/lib/dates";
import BarcodeSvg from "./BarcodeSvg";

// المساحة القصوى لخطوط الباركود من ارتفاع الملصق حسب الحجم المختار
const BARCODE_MAX = { small: 0.5, normal: 0.6, large: 0.72 };
// ارتفاع سطر نص بالمللي من حجم الخط بالنقطة (line-height 1.15)
const lineMm = (pt) => pt * 0.3528 * 1.15;

// ملصق باركود واحد بمقاسه الحقيقي بالمللي (للمعاينة وللطباعة)
// label: القالب، item: { name, code, price, batch?, gs1?, showMfg?, showExp? }، companyName: اسم الشركة
// batch: ملصق دفعة (تتبع الصلاحية) ← تاريخ الإنتاج و/أو الانتهاء مكتوبين (حسب الاختيار)
//   gs1: الباركود نفسه GS1-128 (الصنف + التواريخ المختارة) بدل باركود الصنف العادي
export default function BarcodeLabelView({ label, item, companyName, currency, onInvalidFormat }) {
  const t = useTranslations("BarcodePrint");
  const pad = Math.min(2, Math.max(0.8, Math.min(label.width, label.height) * 0.04));
  // الخطوط تكبر مع مقاس الملصق بس بسقف معقول: قالب 104×51 بخط اسم 7pt
  // يطلع 10.5pt مش 14+، والملصقات الصغيرة جداً تصغر شوية عشان كله يوسع.
  // الأساس ملصق 50×25 (معامل 1)، والسقف 1.5 والأدنى 0.85
  const scale = Math.min(1.5, Math.max(0.85, Math.min(label.width / 50, label.height / 25)));
  const namePt = Math.min(12, Math.round(label.nameFontSize * scale * 10) / 10);
  const pricePt = Math.min(16, Math.round(label.priceFontSize * scale * 10) / 10);
  // عرض وحدة الباركود له سقف ثابت 0.5mm مهما كبر الملصق: مضاعفته مع
  // مقاس الملصق كانت بتطلع خطوط تخينة جداً (EAN-13 بعرض ~70mm).
  // بالسقف ده عرض EAN-13 الكلي ~52mm وخطوطه بسمك طبيعي مقروء
  const unitMm = Math.min(0.5, 0.33 * scale);
  // التواريخ المختارة للطباعة (الفاضي مش بيظهر)
  const mfg = item.batch && item.showMfg ? item.batch.mfgDate : null;
  const exp = item.batch && item.showExp ? item.batch.expDate : null;
  const gs =
    item.batch && item.gs1
      ? buildGs1({ gtin: item.code, mfgDate: mfg, expDate: exp })
      : null;
  const codePt = Math.max(4.5, Math.round(namePt * 0.9 * 10) / 10);
  const small = `${codePt}pt`;
  const companyPt = Math.max(4.5, namePt - 2);

  // ارتفاع خطوط الباركود محسوب صراحة: نحجز الأول مكان الاسم والكود
  // والسعر والتواريخ، والخطوط تاخد الباقي بسقف حسب الحجم المختار.
  // كده الكود والسعر مستحيل يتزقوا بره الملصق ويتقصوا (overflow hidden)
  // مهما كان مقاس القالب، والمعاينة = الطباعة بالمللي.
  const gap = 0.6;
  const rows = [
    label.showCompany && companyName ? lineMm(companyPt) : 0,
    // الاسم سطر واحد في الملصق العريض، وسطرين في الضيق
    label.showName ? lineMm(namePt) * (label.width >= 70 ? 1 : 2) : 0,
    label.showCode ? lineMm(codePt) : 0,
    mfg || exp ? lineMm(codePt) : 0,
    label.showPrice ? lineMm(pricePt) : 0,
  ].filter(Boolean);
  const reserved =
    pad * 2 + rows.reduce((a, b) => a + b, 0) + gap * rows.length;
  // الطباعة بتطبع الملصق أصغر 0.8mm من مقاس الصفحة (PrintLabels)،
  // فنحسب على الارتفاع الأصغر عشان مايتقصش حاجة في الطباعة
  const barsMm = Math.max(
    4,
    Math.min(
      label.height - 0.8 - reserved,
      label.height * (BARCODE_MAX[label.barcodeSize] ?? 0.55),
    ),
  );

  return (
    <div
      className="barcode-label"
      style={{
        width: `${label.width}mm`,
        height: `${label.height}mm`,
        padding: `${pad}mm`,
      }}
    >
      {label.showCompany && companyName && (
        <div
          className="barcode-label__company"
          style={{ fontSize: `${companyPt}pt` }}
        >
          {companyName}
        </div>
      )}

      {label.showName && (
        <div className="barcode-label__name" style={{ fontSize: `${namePt}pt` }}>
          {item.name}
        </div>
      )}

      <div
        className="barcode-label__bars"
        style={{ height: `${barsMm.toFixed(1)}mm` }}
      >
        {gs ? (
          <BarcodeSvg value={gs.data} gs1 unitMm={unitMm} />
        ) : (
          <BarcodeSvg value={item.code} format={label.barcodeFormat} onInvalid={onInvalidFormat} unitMm={unitMm} />
        )}
      </div>

      {label.showCode && (
        <div
          className="barcode-label__code"
          style={{ fontSize: small }}
        >
          {gs ? gs.text : item.code}
        </div>
      )}

      {/* التواريخ مكتوبة (في النوعين) */}
      {(mfg || exp) && (
        <div className="barcode-label__code" style={{ fontSize: small }}>
          {[
            mfg && `${t("MfgShort")}: ${formatDay(mfg)}`,
            exp && `${t("ExpShort")}: ${formatDay(exp)}`,
          ]
            .filter(Boolean)
            .join("  ")}
        </div>
      )}

      {label.showPrice && (
        <div className="barcode-label__price" style={{ fontSize: `${pricePt}pt` }}>
          {Number(item.price ?? 0).toFixed(2)} {currency}
        </div>
      )}
    </div>
  );
}
