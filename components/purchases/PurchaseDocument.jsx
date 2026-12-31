"use client";

import { imageUrl } from "@/lib/image";
import { qtyText } from "@/lib/unit-qty";
import { formatDateTime, formatDay } from "@/lib/dates";
import { useCurrency } from "@/components/common/CurrencyProvider";
import { BASE_FONT, PRINT_AREA, SMALL_PAPER_SCALE } from "@/components/printing/invoice/InvoiceView";
import "@/components/printing/invoice/invoice.css";
import { purchaseDocNo } from "@/lib/doc-number";
import { addressLine, documentInfo } from "@/lib/branch-info";
import SerialPrintLines from "@/components/serials/SerialPrintLines";

const LOGO_HEIGHT = { small: 12, medium: 18, large: 26 };
// عرض الشعار في الكاشير كنسبة من عرض الورقة القابل للطباعة (80mm=72mm)
const LOGO_THERMAL_WIDTH = { small: 55, medium: 75, large: 92 };

const TAX_MODE_TEXT = {
  exclusive: ["الأسعار غير شاملة الضريبة", "Prices exclude VAT"],
  inclusive: ["الأسعار شاملة الضريبة", "Prices include VAT"],
  none: ["بدون ضريبة", "No VAT"],
};

// ============================================================
// فاتورة شراء / مرتجع مشتريات كما تُطبع
// تستخدم نفس إعدادات طباعة الفواتير (الورق، الهوامش، اللغة، الشعار)
// purchase: الفاتورة كاملة من getPurchase
// ============================================================
export default function PurchaseDocument({ settings, company, purchase }) {
  const { amount: money, symbolNode: symbol } = useCurrency();
  const isA4 = settings.paperSize === "A4";
  const lang = settings.language;
  const dir = lang === "en" ? "ltr" : "rtl";
  const width = PRINT_AREA[settings.paperSize] ?? 72;
  // 58mm: الورقة أضيق (48mm) فالخط كله أصغر عشان الفاتورة ماتطولش
  const fontPt =
    (BASE_FONT[isA4 ? "A4" : "thermal"][settings.fontSize] ?? 9.5) *
    (settings.paperSize === "58mm" ? SMALL_PAPER_SCALE : 1);
  const isReturn = purchase.type === "return";
  // إشعار دائن / مدين من المورد
  const isNote = purchase.type === "credit" || purchase.type === "debit";

  const L = (ar, en) =>
    lang === "ar" ? ar : lang === "en" ? en : `${ar} / ${en}`;
  const N = (ar, en) =>
    lang === "ar" ? (
      ar
    ) : lang === "en" ? (
      en
    ) : (
      <>
        {ar}
        {en && en !== ar && (
          <div className="inv__sub">
            <bdi>{en}</bdi>
          </div>
        )}
      </>
    );
  const H = (ar, en) =>
    lang === "ar" ? (
      ar
    ) : lang === "en" ? (
      en
    ) : (
      <>
        {ar}
        <div className="inv__sub">{en}</div>
      </>
    );
  // عربي وإنجليزي جنب بعض في نفس السطر، وبيلف لوحده لو السطر ماكفاش
  const InlineN = (ar, en) =>
    lang === "ar" ? (
      ar
    ) : lang === "en" ? (
      en || ar
    ) : (
      <span className="inv__inline-name">
        {ar}
        {en && en !== ar && (
          <>
            {" "}
            <bdi className="inv__sub">{en}</bdi>
          </>
        )}
      </span>
    );

  // عنوان وتليفون وسجل الفرع (أو الشركة لو الفرع بدون بيانات)
  const info = documentInfo(company, purchase.branch);
  const address = addressLine(info.address, L("رقم فرعي", "Add. No"));

  const title = isReturn
    ? L("مرتجع مشتريات", "Purchase Return")
    : purchase.type === "credit"
      ? L("إشعار دائن من المورد", "Supplier Credit Note")
      : purchase.type === "debit"
        ? L("إشعار مدين من المورد", "Supplier Debit Note")
        : L("فاتورة مشتريات", "Purchase Invoice");

  // A4: كل الأعمدة، الكاشير: حسب الإعدادات
  const showCode = isA4 && settings.showItemCode;
  const showUnitCol = isA4;
  const showDiscount = isA4 || settings.showDiscount;
  const showTax = (isA4 || settings.showItemTax) && purchase.taxMode !== "none";
  const user = purchase.createdBy
    ? lang === "en"
      ? purchase.createdBy.enFullname
      : purchase.createdBy.arFullname
    : null;

  return (
    <div
      className={`inv ${isA4 ? "inv--a4" : "inv--thermal"} ${settings.paperSize === "58mm" ? "inv--58" : ""}`}
      dir={dir}
      style={{
        width: `${width}mm`,
        paddingTop: `${settings.marginTop}mm`,
        paddingBottom: `${settings.marginBottom}mm`,
        paddingRight: `${settings.marginRight}mm`,
        paddingLeft: `${settings.marginLeft}mm`,
        fontSize: `${fontPt}pt`,
      }}
    >
      {/* ============ الرأس ============ */}
      <header className="inv__header">
        {settings.showLogo && info.logo && (
          <img
            className="inv__logo"
            src={imageUrl(info.logo)}
            alt=""
            style={
              isA4
                ? { height: `${LOGO_HEIGHT[settings.logoSize] * 1.3}mm` }
                : {
                    width: `${LOGO_THERMAL_WIDTH[settings.logoSize] ?? 75}%`,
                    height: "auto",
                    maxHeight: `${LOGO_HEIGHT[settings.logoSize]}mm`,
                  }
            }
          />
        )}
        <div className="inv__company">
          <div className="inv__company-name">
            {company ? InlineN(info.arName, info.enName) : ""}
          </div>
          {purchase.branch && (
            <div className="inv__branch">{InlineN(purchase.branch.arName, purchase.branch.enName)}</div>
          )}
          {info.taxNo && (
            <div>
              {L("الرقم الضريبي", "VAT No")}: <bdi>{info.taxNo}</bdi>
            </div>
          )}
          {info.registrationNo && (
            <div>
              {L("السجل التجاري", "CR No")}: <bdi>{info.registrationNo}</bdi>
            </div>
          )}
          {address && <div>{address}</div>}
          {settings.showPhone !== false && info.phone && (
            <div>
              {L("الجوال", "Phone")}: <bdi>{info.phone}</bdi>
            </div>
          )}
          {settings.showEmail && info.email && (
            <div>
              {L("البريد الإلكتروني", "Email")}: <bdi>{info.email}</bdi>
            </div>
          )}
        </div>
      </header>

      <div className="inv__title">{title}</div>

      <div className="inv__meta">
        <div>
          <span>
            {isReturn
              ? L("رقم المرتجع", "Return No")
              : isNote
                ? L("رقم الإشعار", "Note No")
                : L("رقم الفاتورة", "Invoice No")}
          </span>
          <bdi>{purchaseDocNo(purchase.type, purchase.number, purchase.docCode)}</bdi>
        </div>
        <div>
          <span>{L("التاريخ", "Date")}</span>
          <bdi>{formatDateTime(purchase.date)}</bdi>
        </div>
        {(isReturn || isNote) && (purchase.returnOf || purchase.billingRef) && (
          <div>
            <span>{L("فاتورة الشراء", "Purchase Invoice")}</span>
            <bdi>
              {purchase.returnOf
                ? purchaseDocNo("purchase", purchase.returnOf.number, purchase.returnOf.docCode)
                : purchase.billingRef}
            </bdi>
          </div>
        )}
        {isNote && purchase.noteReason && (
          <div className="inv__meta-wide">
            <span>{L("سبب الإشعار", "Reason")}</span>
            <span>
              {InlineN(purchase.noteReason, purchase.noteReasonEn || purchase.noteReason)}
            </span>
          </div>
        )}
        <div>
          <span>{L("المورد", "Supplier")}</span>
          <span>{InlineN(purchase.supplierArName, purchase.supplierEnName)}</span>
        </div>
        {purchase.supplierTaxNo && (
          <div>
            <span>{L("الرقم الضريبي للمورد", "Supplier VAT")}</span>
            <bdi>{purchase.supplierTaxNo}</bdi>
          </div>
        )}
        {purchase.supplierInvoiceNo && (
          <div>
            <span>
              {isReturn || isNote
                ? L("رقم إشعار المورد", "Supplier Note No")
                : L("رقم فاتورة المورد", "Supplier Invoice No")}
            </span>
            <bdi>{purchase.supplierInvoiceNo}</bdi>
          </div>
        )}
        {purchase.supplierInvoiceDate && (
          <div>
            <span>{L("تاريخ فاتورة المورد", "Supplier Invoice Date")}</span>
            <bdi>{formatDay(purchase.supplierInvoiceDate)}</bdi>
          </div>
        )}
        {settings.showCashier && user && (
          <div>
            <span>{L("المستخدم", "User")}</span>
            <span>{user}</span>
          </div>
        )}
      </div>

      {/* ============ الأصناف ============ */}
      <table className="inv__items">
        <thead>
          <tr>
            {showCode && <th>{H("الكود", "Code")}</th>}
            <th className="inv__col-name">{H("الصنف", "Item")}</th>
            <th>{H("الكمية", "Qty")}</th>
            {showUnitCol && <th>{H("الوحدة", "Unit")}</th>}
            <th>{H("السعر", "Price")}</th>
            {showDiscount && <th>{H("الخصم", "Disc.")}</th>}
            {showTax && <th>{H("الضريبة", "VAT")}</th>}
            <th>{H("الإجمالي", "Total")}</th>
          </tr>
        </thead>
        <tbody>
          {purchase.items.map((l) => {
            const unitAr = l.unit?.arName;
            const unitEn = l.unit?.enName;
            const arName =
              !isA4 && unitAr ? `${l.arName} - ${unitAr}` : l.arName;
            const enName =
              !isA4 && unitEn ? `${l.enName} - ${unitEn}` : l.enName;
            return (
              <tr key={l.id}>
                {showCode && (
                  <td>
                    <bdi>{l.code}</bdi>
                  </td>
                )}
                <td className="inv__col-name">
                  {InlineN(arName, enName)}
                  {l.note && <div className="inv__note">{l.note}</div>}
                  <SerialPrintLines line={l} date={purchase.date} L={L} showWarranty={false} showSerial={settings.showSerial !== false} className="inv__note" />
                </td>
                <td>{qtyText(l.qty)}</td>
                {showUnitCol && <td>{N(unitAr, unitEn)}</td>}
                <td>{money(l.price)}</td>
                {showDiscount && <td>{money(l.itemDiscount)}</td>}
                {showTax && <td>{money(l.taxAmount)}</td>}
                <td>{money(l.totalAmount)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>

      {/* ============ الإجماليات ============ */}
      <div className="inv__totals">
        <div>
          <span>{L("الإجمالي", "Subtotal")}</span>
          <bdi>{money(purchase.subtotal)}</bdi>
        </div>
        {purchase.itemsDiscount > 0 && (
          <div>
            <span>{L("خصم الأصناف", "Items discount")}</span>
            <bdi>-{money(purchase.itemsDiscount)}</bdi>
          </div>
        )}
        {purchase.invoiceDiscount > 0 && (
          <div>
            <span>{L("خصم الفاتورة", "Invoice discount")}</span>
            <bdi>-{money(purchase.invoiceDiscount)}</bdi>
          </div>
        )}
        {purchase.taxMode !== "none" && (
          <>
            <div>
              <span>{L("الصافي قبل الضريبة", "Net (excl. VAT)")}</span>
              <bdi>{money(purchase.netAmount)}</bdi>
            </div>
            <div>
              <span>{L("ضريبة القيمة المضافة", "VAT")}</span>
              <bdi>{money(purchase.taxAmount)}</bdi>
            </div>
          </>
        )}
        <div className="inv__grand">
          <span>{L("الإجمالي النهائي", "Total")}</span>
          <bdi>
            {money(purchase.totalAmount)} {symbol}
          </bdi>
        </div>

        {purchase.payments.map((p) => (
          <div key={p.id}>
            <span>{InlineN(p.paymentMethod.arName, p.paymentMethod.enName)}</span>
            <bdi>{money(p.amount)}</bdi>
          </div>
        ))}
        {purchase.remainingAmount > 0 && (
          <div>
            <span>{L("آجل", "Credit")}</span>
            <bdi>{money(purchase.remainingAmount)}</bdi>
          </div>
        )}
      </div>

      <footer className="inv__footer">
        <p className="inv__note">{L(...TAX_MODE_TEXT[purchase.taxMode])}</p>
        {purchase.notes && <p className="inv__note">{purchase.notes}</p>}
      </footer>
    </div>
  );
}
