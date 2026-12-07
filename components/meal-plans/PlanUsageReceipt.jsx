"use client";

import { imageUrl } from "@/lib/image";
import { formatDateTime, formatDay } from "@/lib/dates";
import { formatDocNo } from "@/lib/doc-number";
import { useCompany } from "@/components/common/CompanyProvider";
import { BASE_FONT } from "@/components/printing/invoice/InvoiceView";
import "@/components/laundry/laundry-receipt.css";
import "./meal-plans.css";

// ============================================================
// إيصال الاستهلاك من الباقة (مش فاتورة ضريبية)
// - السطور المصروفة وبند كل سطر + السعرات
// - الرصيد الباقي في كل باقة بعد الصرف
// - attached: مطبوع تحت فاتورة الإضافات في نفس الورقة (من غير هيدر الشركة)
// u: نتيجة usageForPrint
// settings: إعدادات طباعة الفاتورة (الشعار وحجمه، حجم الخط، اللغة) ← نفس شكل الفاتورة
// ============================================================
// ارتفاع الشعار في الكاشير (نفس الفاتورة)
const LOGO_THERMAL = { small: 12, medium: 18, large: 24 };

export default function PlanUsageReceipt({
  usage: u,
  paperSize = "80mm",
  settings = null,
  lang: langProp,
  attached = false,
}) {
  const company = useCompany();
  const lang = langProp ?? settings?.language ?? "both";
  const showLogo = settings?.showLogo ?? true;
  const logo = u.branch?.logo || company?.logo;
  // الخط: نفس حجم خط الفاتورة (58mm أصغر)
  const fontPt =
    (BASE_FONT[paperSize === "A4" ? "A4" : "thermal"][settings?.fontSize] ?? 9) *
    (paperSize === "58mm" ? 0.82 : 1);
  const dir = lang === "en" ? "ltr" : "rtl";
  const L = (ar, en) => (lang === "ar" ? ar : lang === "en" ? en : `${ar} / ${en}`);
  const nm = (x) => (lang === "en" ? x.enName || x.arName : x.arName || x.enName);
  const thermal = paperSize !== "A4";
  const row = (label, value) => (
    <div>
      <span>{label}</span>
      <b>
        <bdi>{value}</bdi>
      </b>
    </div>
  );
  const companyName = company ? (lang === "en" ? company.enName : company.arName) : "";

  return (
    <div
      className={`lrc mp-receipt ${thermal ? "lrc--thermal" : "lrc--a4"}${attached ? " mp-attached" : ""}`}
      dir={dir}
      style={{
        width: thermal ? (paperSize === "58mm" ? "48mm" : "72mm") : undefined,
        fontSize: `${fontPt}pt`,
      }}
    >
      {!attached && (
        <header className="lrc__header">
          {showLogo && logo && (
            // مستند مطبوع: <img> عادية (next/image مش بتشتغل في الطباعة)
            // eslint-disable-next-line @next/next/no-img-element
            <img
              className="lrc__logo"
              src={imageUrl(logo)}
              alt=""
              style={thermal ? { height: `${LOGO_THERMAL[settings?.logoSize] ?? 18}mm` } : undefined}
            />
          )}
          <div className="lrc__company">
            <div className="lrc__company-name">{companyName}</div>
          </div>
        </header>
      )}

      {/* العنوان سطر واحد (بلغة واحدة) */}
      <div className="lrc__title mp-receipt__title">
        {lang === "en" ? "Plan consumption receipt" : "إيصال استهلاك من الباقة"}
      </div>

      <div className="lrc__meta">
        {row(L("رقم الإيصال", "Receipt No"), formatDocNo("planUsage", u.number, u.docCode))}
        {row(L("العميل", "Customer"), nm(u.customer))}
        {u.customer.phone && row(L("الجوال", "Phone"), u.customer.phone)}
        {row(L("التاريخ", "Date"), formatDateTime(u.date))}
        {u.isCancelled && row(L("الحالة", "Status"), L("ملغي", "Cancelled"))}
      </div>

      <table className="lrc__items">
        <thead>
          <tr>
            <th>{L("الكمية", "Qty")}</th>
            <th>{L("الصنف", "Item")}</th>
            <th>{L("السعرات", "kcal")}</th>
          </tr>
        </thead>
        <tbody>
          {u.lines.map((l, i) => (
            <tr key={i}>
              <td className="lrc__qty">{l.qty}</td>
              <td>
                {nm(l)}
                <div className="lrc__addons">
                  {nm({ arName: l.bucketAr, enName: l.bucketEn })}
                  {l.note ? ` · ${l.note}` : ""}
                </div>
              </td>
              <td>{l.calories ?? "-"}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <div className="lrc__totals">
        {u.calories ? row(L("إجمالي السعرات", "Total calories"), u.calories) : null}
        {u.plans.map((p) => (
          <div key={p.id} style={{ display: "block" }}>
            <div className="lrc__grand mp-receipt__plan">
              <span>{lang === "en" ? "Remaining" : "الرصيد المتبقي"}</span>
              <b>{nm(p)}</b>
            </div>
            {p.balances.map((b, i) => (
              <div key={i} style={{ display: "flex", justifyContent: "space-between" }}>
                <span>{nm(b)}</span>
                <b>
                  <bdi>
                    {b.remaining} / {b.qty}
                  </bdi>
                </b>
              </div>
            ))}
            <div style={{ display: "flex", justifyContent: "space-between" }}>
              <span>{L("صالحة حتى", "Valid until")}</span>
              <b>
                <bdi>{formatDay(p.endDate)}</bdi>
              </b>
            </div>
          </div>
        ))}
      </div>

      {!attached && (
        <div className="lrc__footer">{L("بالصحة والعافية", "Enjoy your meal")}</div>
      )}
    </div>
  );
}
