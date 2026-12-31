"use client";
import { useTranslations } from "next-intl";
import { buildGs1 } from "@/lib/gs1";
import { formatDay } from "@/lib/dates";
import BarcodeSvg from "./BarcodeSvg";

// المساحة القصوى لخطوط الباركود من ارتفاع الملصق حسب الحجم المختار
// (لو الملصق فيه عناصر أقل، الخطوط تكبر حتى هذا الحد تلقائياً)
const BARCODE_MAX = { small: "45%", normal: "55%", large: "70%" };

// ملصق باركود واحد بمقاسه الحقيقي بالمللي (للمعاينة وللطباعة)
// label: القالب، item: { name, code, price, batch?, gs1?, showMfg?, showExp? }، companyName: اسم الشركة
// batch: ملصق دفعة (تتبع الصلاحية) ← تاريخ الإنتاج و/أو الانتهاء مكتوبين (حسب الاختيار)
//   gs1: الباركود نفسه GS1-128 (الصنف + التواريخ المختارة) بدل باركود الصنف العادي
export default function BarcodeLabelView({ label, item, companyName, currency, onInvalidFormat }) {
  const t = useTranslations("BarcodePrint");
  const pad = Math.min(2, Math.max(0.8, Math.min(label.width, label.height) * 0.04));
  // المحتوى يكبر مع مقاس الملصق: قالب 104×51 بخط 7pt كان بيطلع صغير في ركن
  // الملصق وفراغ كبير حواليه. الأساس ملصق 50×25 (معامل 1) والسقف 2.2
  const scale = Math.min(2.2, Math.max(1, Math.min(label.width / 50, label.height / 25)));
  const namePt = Math.round(label.nameFontSize * scale * 10) / 10;
  const pricePt = Math.round(label.priceFontSize * scale * 10) / 10;
  const unitMm = Math.min(0.72, 0.33 * scale);
  // التواريخ المختارة للطباعة (الفاضي مش بيظهر)
  const mfg = item.batch && item.showMfg ? item.batch.mfgDate : null;
  const exp = item.batch && item.showExp ? item.batch.expDate : null;
  const gs =
    item.batch && item.gs1
      ? buildGs1({ gtin: item.code, mfgDate: mfg, expDate: exp })
      : null;
  const small = `${Math.max(4, Math.round(namePt * 0.85))}pt`;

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
          style={{ fontSize: `${Math.max(4, namePt - 2)}pt` }}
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
        style={{ maxHeight: BARCODE_MAX[label.barcodeSize] ?? "50%" }}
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
