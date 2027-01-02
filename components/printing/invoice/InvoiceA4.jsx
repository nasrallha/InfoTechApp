"use client";

import { useEffect, useState } from "react";
import { amountInWords, wordsCurrency } from "@/lib/tafqeet";
import { qtyText, savedLineConversion } from "@/lib/unit-qty";
import { qrDataUrl } from "@/lib/qr";
import { imageUrl } from "@/lib/image";
import { zatcaAccepted, zatcaQrValue } from "@/lib/zatca";
import { formatDateTime, formatDay, dbDateToDay } from "@/lib/dates";
import { formatDocNo, purchaseDocNo, saleDocNo } from "@/lib/doc-number";
import { addressLine, documentInfo } from "@/lib/branch-info";
import { useCurrency } from "@/components/common/CurrencyProvider";
import "./invoice-a4.css";
import SerialPrintLines from "@/components/serials/SerialPrintLines";
import A4Frame, { BilingualHeader, BilingualParty, useA4 } from "@/components/printing/A4Frame";

const ACCENT = {
  // sale: "#1f4e78",
  // return: "#a93226",
  // quotation: "#6c3483",
  // purchase: "#1d6f5f",
  // purchaseReturn: "#b9770e",

  sale: "#57606f",
  return: "#57606f",
  quotation: "#57606f",
  purchase: "#57606f",
  purchaseReturn: "#57606f",
  // الإشعارات (للعميل / من المورد)
  credit: "#57606f",
  debit: "#57606f",
  purchaseCredit: "#57606f",
  purchaseDebit: "#57606f",
};

// الإشعار: الفاتورة الأصلية أو المرجع، والسبب
const NOTE_KINDS = ["credit", "debit", "purchaseCredit", "purchaseDebit"];

// ============================================================
// فاتورة A4 احترافية (مبيعات / مرتجع / عرض سعر / مشتريات / مرتجع مشتريات)
// - الرأس: الشعار وبيانات الشركة، ومربع العنوان والرقم و QR الزكاة
// - مربعا العميل/المورد وبيانات المستند
// - جدول الأصناف (صفوف ملونة بالتبادل)
// - المبلغ بالحروف، الحساب البنكي، الشروط، الإجماليات، التوقيعات
// kind: "sale" | "return" | "quotation" | "purchase" | "purchaseReturn"
//       | "credit" | "debit" (إشعار للعميل) | "purchaseCredit" | "purchaseDebit"
// settings: إعدادات طباعة الفواتير (اللغة، الشعار، الكود، البنك، النص السفلي)
// ============================================================
export default function InvoiceA4({ kind, doc, company, settings }) {
  const { amount: money, symbolNode: symbol, currency } = useCurrency();
  // نموذج A4: classic الحالي / bilingual ثنائي اللغة / letterhead ورق جاهز
  // النموذج من إعدادات الطباعة الفعلية (جهاز/شركة) مش من بيانات الشركة بس:
  // اختيار الجهاز كان بيضيع ويرجع classic
  const a4Company = company
    ? { ...company, a4: { ...(company.a4 ?? {}), template: settings.a4Template ?? company.a4?.template ?? "classic", top: settings.letterTop ?? company.a4?.top ?? 45, bottom: settings.letterBottom ?? company.a4?.bottom ?? 0 } }
    : company;
  const tpl = useA4(a4Company).template;
  const classic = tpl === "classic";
  const lang = settings.language;
  const dir = lang === "en" ? "ltr" : "rtl";
  const accent = ACCENT[kind];
  const isSale = ["sale", "return", "quotation", "credit", "debit"].includes(
    kind,
  );
  const isQuotation = kind === "quotation";
  const isPurchase = !isSale;
  const isNote = NOTE_KINDS.includes(kind);
  // المرتجع والإشعار الدائن: المبلغ "على الحساب" مش "آجل"
  const isReturn = [
    "return",
    "purchaseReturn",
    "credit",
    "purchaseCredit",
  ].includes(kind);

  const L = (ar, en) =>
    lang === "ar" ? ar : lang === "en" ? en : `${ar} / ${en}`;
  // سطرين (عربي + إنجليزي) في وضع اللغتين
  const N = (ar, en) =>
    lang === "ar" ? (
      ar
    ) : lang === "en" ? (
      en || ar
    ) : (
      <>
        {ar}
        {en && en !== ar && (
          <div className="a4__sub">
            <bdi>{en}</bdi>
          </div>
        )}
      </>
    );

  // طريقة الدفع: عربي وإنجليزي جنب بعض في نفس السطر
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
            <bdi className="a4__sub">{en}</bdi>
          </>
        )}
      </span>
    );

  const info = documentInfo(company, doc.branch);
  const address = addressLine(info.address, L("رقم فرعي", "Add. No"));
  // التصدير: ضريبية أو مبسطة حسب اختيار الفاتورة
  const simplifiedExport = doc.isExport && doc.exportKind === "simplified";
  // ضريبية: عميل له رقم ضريبي / تصدير ضريبي / الهيئة سجلتها ضريبية (عميل بمعرّف)
  const isStandard =
    isSale &&
    Boolean(
      doc.customerTaxNo ||
      (doc.isExport && !simplifiedExport) ||
      doc.zatcaDocument?.kind === "standard",
    );

  const title = {
    sale: doc.isExport
      ? simplifiedExport
        ? ["فاتورة ضريبية مبسطة - تصدير", "Simplified Tax Invoice - Export"]
        : ["فاتورة ضريبية - تصدير", "Tax Invoice - Export"]
      : isStandard
        ? ["فاتورة ضريبية", "Tax Invoice"]
        : ["فاتورة ضريبية مبسطة", "Simplified Tax Invoice"],
    return: ["إشعار دائن", "Credit Note"],
    credit: ["إشعار دائن", "Credit Note"],
    debit: ["إشعار مدين", "Debit Note"],
    quotation: ["عرض سعر", "Quotation"],
    purchase: ["فاتورة مشتريات", "Purchase Invoice"],
    purchaseReturn: ["مرتجع مشتريات", "Purchase Return"],
    purchaseCredit: ["إشعار دائن من المورد", "Supplier Credit Note"],
    purchaseDebit: ["إشعار مدين من المورد", "Supplier Debit Note"],
  }[kind];

  const number = isQuotation
    ? formatDocNo("quotation", doc.number, doc.docCode)
    : isSale
      ? saleDocNo(doc.type, doc.number, doc.docCode)
      : purchaseDocNo(doc.type, doc.number, doc.docCode);

  // QR الزكاة لفواتير البيع والإشعارات
  const [qr, setQr] = useState(null);
  // الفاتورة الإلكترونية: الـ QR الرسمي (الموقّع / المعتمد من الهيئة)
  // المبسطة: QR التوقيع (المرحلة التانية) | الضريبية: بعد الاعتماد بس، وقبلها QR المرحلة الأولى
  const zdoc = doc.zatcaDocument;
  const qrValue =
    // معاينة قبل الحفظ (doc.preview): من غير QR لأنه بيتعمل بعد التوقيع
    isSale && !isQuotation && !doc.preview
      ? (zatcaAccepted(zdoc) && zdoc.qr?.trim()) ||
        zatcaQrValue({
          sellerName: company?.arName || company?.enName || "",
          vatNumber: company?.taxNo || "",
          timestamp: new Date(doc.date).toISOString(),
          total: doc.totalAmount,
          vatTotal: doc.taxAmount,
        })
      : null;
  useEffect(() => {
    if (!qrValue) return;
    let alive = true;
    qrDataUrl(qrValue)
      .then((url) => alive && setQr(url))
      .catch(() => alive && setQr(null));
    return () => {
      alive = false;
    };
  }, [qrValue]);

  const partyAr = isSale ? doc.customerArName : doc.supplierArName;
  const partyEn = isSale ? doc.customerEnName : doc.supplierEnName;
  const partyTax = isSale ? doc.customerTaxNo : doc.supplierTaxNo;
  const user = doc.createdBy
    ? lang === "en"
      ? doc.createdBy.enFullname
      : doc.createdBy.arFullname
    : null;
  // ثنائي اللغة: السجل التجاري والعنوان الوطني للطرف + سطر بيانات الفاتورة
  const party = isSale ? doc.customer : doc.supplier;
  const partyCr = party?.idScheme === "CRN" ? party?.idNumber : null;
  const partyAddress = addressLine(
    party
      ? {
          buildingNo: party.buildingNo,
          street: party.street,
          district: party.district,
          city: party.city,
          postalCode: party.postalCode,
          additionalNo: party.additionalNo,
        }
      : null,
    "رقم فرعي",
  );
  const docDate = new Date(doc.date);
  // فاتورة مقاولات (الدفعة المقدمة / مستخلص)
  const ct = doc.contracting ?? null;
  // حجز الضمان في فاتورة المستخلص (مش «آجل»: بيتحصّل عند الإفراج) + الآجل الفعلي
  const certRetention = isReturn ? 0 : Number(ct?.cert?.retention ?? 0);
  const creditLeft = Number(doc.remainingAmount ?? 0) - certRetention;
  const biMeta = [
    [isNote ? "رقم الإشعار" : "رقم الفاتورة", isNote ? "Note No" : "Invoice No", <bdi key="n">{number}</bdi>],
    ["التاريخ", "Date", <bdi key="d">{formatDay(docDate.toLocaleDateString("en-CA", { timeZone: "Asia/Riyadh" }))}</bdi>],
    ["الوقت", "Time", <bdi key="t">{docDate.toLocaleTimeString("en-GB", { timeZone: "Asia/Riyadh", hour: "2-digit", minute: "2-digit" })}</bdi>],
    doc.branch && ["الفرع", "Branch", lang === "en" ? doc.branch.enName : doc.branch.arName],
    settings.showCashier && user && [isSale ? "البائع" : "المستخدم", isSale ? "Salesperson" : "User", user],
    isQuotation && doc.validUntil && ["صالح حتى", "Valid until", <bdi key="v">{formatDay(doc.validUntil)}</bdi>],
  ].filter(Boolean);
  const wc = wordsCurrency(currency);
  const showTax = !(isPurchase && doc.taxMode === "none");
  const discount = (doc.itemsDiscount ?? 0) + (doc.invoiceDiscount ?? 0);
  const showDiscount = doc.items.some((l) => Number(l.itemDiscount) > 0);

  // تسمية بالعربي والإنجليزي (السطر: العربي يمين - القيمة في النص - الإنجليزي شمال)
  const P = (ar, en) => ({ ar, en });
  const meta = [
    [
      isNote ? P("رقم الإشعار", "Note No") : P("رقم الفاتورة", "Invoice No"),
      <bdi key="n">{number}</bdi>,
    ],
    [P("التاريخ", "Date"), <bdi key="d">{formatDateTime(doc.date)}</bdi>],
    doc.deliveryDate && [
      P("تاريخ التوريد", "Delivery date"),
      <bdi key="dd">{formatDay(dbDateToDay(doc.deliveryDate))}</bdi>,
    ],
    isQuotation &&
      doc.validUntil && [
        P("صالح حتى", "Valid until"),
        <bdi key="v">{formatDay(doc.validUntil)}</bdi>,
      ],
    kind === "return" &&
      doc.returnOf && [
        P("الفاتورة الأصلية", "Original invoice"),
        <bdi key="o">{saleDocNo("sale", doc.returnOf.number, doc.returnOf.docCode)}</bdi>,
      ],
    kind === "purchaseReturn" &&
      doc.returnOf && [
        P("فاتورة الشراء", "Purchase invoice"),
        <bdi key="o">{formatDocNo("purchase", doc.returnOf.number, doc.returnOf.docCode)}</bdi>,
      ],
    // الإشعار: الفاتورة الأصلية (أو المرجع) والسبب
    isNote &&
      (doc.returnOf || doc.billingRef) && [
        P("الفاتورة الأصلية", "Original invoice"),
        <bdi key="ref">
          {doc.returnOf
            ? isSale
              ? saleDocNo("sale", doc.returnOf.number, doc.returnOf.docCode)
              : purchaseDocNo("purchase", doc.returnOf.number, doc.returnOf.docCode)
            : doc.billingRef}
        </bdi>,
      ],
    isNote &&
      doc.noteReason && [
        P("سبب الإشعار", "Reason"),
        N(doc.noteReason, doc.noteReasonEn || doc.noteReason),
      ],
    isPurchase &&
      doc.supplierInvoiceNo && [
        isNote
          ? P("رقم إشعار المورد", "Supplier note No")
          : P("رقم فاتورة المورد", "Supplier invoice"),
        <bdi key="s">{doc.supplierInvoiceNo}</bdi>,
      ],
    isPurchase &&
      doc.supplierInvoiceDate && [
        isNote
          ? P("تاريخ إشعار المورد", "Supplier note date")
          : P("تاريخ فاتورة المورد", "Supplier inv. date"),
        <bdi key="sd">{formatDay(doc.supplierInvoiceDate)}</bdi>,
      ],
    doc.branch && [
      P("الفرع", "Branch"),
      lang === "en" ? doc.branch.enName : doc.branch.arName,
    ],
    settings.showCashier &&
      user && [
        isSale ? P("البائع", "Salesperson") : P("المستخدم", "User"),
        user,
      ],
  ].filter(Boolean);

  // سطور الإجماليات: [عربي، إنجليزي، القيمة، النوع]
  // ثنائي اللغة: العربي يمين والرقم في النص والإنجليزي شمال (مش «عربي / إنجليزي» في سطر)
  const ctPct = (v) => (v ? ` ${v}%` : "");
  const certTotals = Boolean(ct?.cert);
  const totals = [
    certTotals
      ? ["الإجمالي قبل الضريبة", "Total before VAT", money(doc.subtotal)]
      : ["الإجمالي قبل الخصم", "Subtotal", money(doc.subtotal)],
    // المستخلص: الخصم = استرداد الدفعة المقدمة
    discount > 0 &&
      (ct?.certNo
        ? [
            `استرداد الدفعة المقدمة${ctPct(ct.recoveryPct)}`,
            `Advance recovery${ctPct(ct.recoveryPct)}`,
            `-${money(discount)}`,
            "minus",
          ]
        : ["الخصم", "Discount", `-${money(discount)}`, "minus"]),
    showTax && [certTotals ? "الخاضع للضريبة" : "الإجمالي بدون الضريبة", certTotals ? "Taxable amount" : "Total excl. VAT", money(doc.netAmount)],
    showTax && [`ضريبة القيمة المضافة${certTotals ? ctPct(ct.cert.taxRate) : ""}`, `VAT${certTotals ? ctPct(ct.cert.taxRate) : ""}`, money(doc.taxAmount)],
  ].filter(Boolean);
  // المستخلص: بعد إجمالي الفاتورة ← حجز الضمان والغرامة والصافي المستحق (للطباعة بس)
  const certAfter = certTotals
    ? [
        ct.cert.retention > 0 && [
          `حجز الضمان${ctPct(ct.retentionPct)}`,
          `Retention${ctPct(ct.retentionPct)}`,
          `-${money(ct.cert.retention)}`,
          "minus",
        ],
        ct.cert.penalty > 0 && ["غرامة التأخير", "Delay penalty", `-${money(ct.cert.penalty)}`, "minus"],
        // الصافي المستحق (زي شاشة عرض الفاتورة)
        [
          "الصافي المستحق",
          "Net payable",
          <>
            {money(ct.cert.netPayable)} {symbol}
          </>,
          "net",
        ],
      ].filter(Boolean)
    : [];
  // سطر: ثلاث خانات في ثنائي اللغة (العربي - القيمة - الإنجليزي)، واتنين في اللغة الواحدة
  const totalRow = ([ar, en, value, cls], className = "a4__kv") => (
    <div key={ar} className={`${className}${lang === "both" ? " a4__kv3" : ""}${cls ? ` a4__kv--${cls}` : ""}`}>
      {lang === "both" ? (
        <>
          <span>{ar}</span>
          <b>
            <bdi>{value}</bdi>
          </b>
          <span dir="ltr">{en}</span>
        </>
      ) : (
        <>
          <span>{lang === "en" ? en : ar}</span>
          <b>
            <bdi>{value}</bdi>
          </b>
        </>
      )}
    </div>
  );

  const payments = !isQuotation ? (doc.payments ?? []) : [];
  // فاتورة دفعة إيجار: شكل مضغوط، والعقد ومدته في بيانات العميل،
  // وعمود «فترة السداد» بدل الوحدة والكود، والمبلغ بالحروف من غير عنوانه، ومن غير الملاحظات
  const rent = doc.rent ?? null;
  const showCode = settings.showItemCode !== false && !rent;
  const rentPeriod = rent ? (
    <>
      <bdi>
        {formatDay(rent.periodFrom)} - {formatDay(rent.periodTo)}
      </bdi>
      <div className="a4__sub">
        {L("عقد", "Contract")} <bdi>{rent.contractNo}</bdi>
      </div>
    </>
  ) : null;

  return (
    <A4Frame company={a4Company}>
    <div className={`a4${rent ? " a4--rent" : ""}`} dir={dir} style={{ "--accent": accent }}>
      {/* ============ الرأس ============ */}
      {tpl === "bilingual" && <BilingualHeader company={a4Company} branch={doc.branch} />}
      {/* ثنائي اللغة / الورق الجاهز: العنوان والرقم في سطر (من غير رأس الشركة) */}
      {!classic && (
        <div className="bi-title">
          {title[0]} - <bdi>{title[1]}</bdi>
        </div>
      )}
      {classic && (
      <header className="a4__head">
        <div className="a4__company">
          {settings.showLogo !== false && info.logo && (
            <img className="a4__logo" src={imageUrl(info.logo)} alt="" />
          )}
          <div>
            <div className="a4__company-name">
              {company ? InlineN(info.arName, info.enName) : ""}
            </div>
            {info.legalName && (
              <div className="a4__legal">{InlineN(info.legalName, info.legalEnName)}</div>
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
            {settings.showPhone !== false && info.phone && (
              <div>
                {L("الجوال", "Phone")}: <bdi>{info.phone}</bdi>
              </div>
            )}
            {settings.showEmail && company?.email && (
              <div>
                {L("البريد الإلكتروني", "Email")}: <bdi>{company.email}</bdi>
              </div>
            )}

            {address && <div>{address}</div>}
            {/* {info.phone && (
              <div>
                <bdi>{info.phone}</bdi>
                {company?.email ? (
                  <>
                    {" · "}
                    <bdi>{company.email}</bdi>
                  </>
                ) : null}
              </div>
            )} */}
          </div>
        </div>
        <div className="a4__title-box">
          <div className="a4__title">
            {lang === "both" ? title[0] : L(...title)}
          </div>
          {lang === "both" && <div className="a4__title-en">{title[1]}</div>}
          {qrValue &&
            (qr ? (
              <img className="a4__qr" src={qr} alt="QR" />
            ) : (
              <div className="a4__qr a4__qr--empty" />
            ))}
        </div>
      </header>
      )}

      {/* ============ ثنائي اللغة: العميل يمين وشمال + سطر بيانات الفاتورة ============ */}
      {tpl === "bilingual" && (
        <>
          <BilingualParty
            titleAr={isSale ? "بيانات العميل" : "بيانات المورد"}
            titleEn={isSale ? "Customer" : "Supplier"}
            rows={[
              ["الاسم", "Name", partyAr || partyEn || (isSale ? "عميل نقدي" : "")],
              ["رقم الجوال", "Mobile No", <bdi key="p">{doc.customer?.phone ?? doc.supplier?.phone}</bdi>],
              ["الرقم الضريبي", "VAT No", partyTax && <bdi key="t">{partyTax}</bdi>],
              ["السجل التجاري", "CR No", partyCr && <bdi key="c">{partyCr}</bdi>],
              ["العنوان", "Address", partyAddress],
            ].filter(Boolean)}
          />
          <table className="bi-meta">
            <thead>
              <tr>
                {biMeta.map(([ar, en]) => (
                  <th key={ar}>
                    {ar}
                    <small dir="ltr">{en}</small>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              <tr>
                {biMeta.map(([ar, , v]) => (
                  <td key={ar}>{v}</td>
                ))}
              </tr>
            </tbody>
          </table>
        </>
      )}

      {/* ============ الطرف + بيانات المستند ============ */}
      {tpl !== "bilingual" && (
      <section className="a4__boxes">
        <div className="a4__box">
          <div className="a4__box-title text-center">
            {isSale
              ? L("بيانات العميل", "Bill to")
              : L("بيانات المورد", "Supplier")}
          </div>
          {[
            [
              isSale ? "اسم العميل" : "اسم المورد",
              isSale ? "Customer name" : "Supplier name",
              <b key="n">{(lang === "en" ? partyEn || partyAr : partyAr || partyEn) || L("عميل نقدي", "Cash customer")}</b>,
            ],
            // السطر الفاضي بيختفي (عميل نقدي من غير بيانات) عشان ما ياخدش مساحة
            ...((doc.customer?.phone ?? doc.supplier?.phone)
              ? [["الجوال", "Phone", <bdi key="p">{doc.customer?.phone ?? doc.supplier?.phone}</bdi>]]
              : []),
            ...(partyTax ? [["الرقم الضريبي", "VAT No", <bdi key="t">{partyTax}</bdi>]] : []),
            ...(partyCr ? [["السجل التجاري", "CR No", <bdi key="c">{partyCr}</bdi>]] : []),
            ...(partyAddress ? [["العنوان", "Address", partyAddress]] : []),
          ].map((row) => totalRow(row))}
          {/* طلب التفصيل (الخياط) */}
          {doc.tailor && (
            <>
              <div>
                {L("رقم الطلب", "Order No.")}: <bdi>{doc.tailor.orderNo}</bdi>
              </div>
              {doc.tailor.tailorAr && (
                <div>
                  {L("الخياط", "Tailor")}:{" "}
                  {N(doc.tailor.tailorAr, doc.tailor.tailorEn || doc.tailor.tailorAr)}
                </div>
              )}
              <div>
                {L("موعد التسليم", "Delivery date")}: <bdi>{formatDay(doc.tailor.deliveryDate)}</bdi>
              </div>
            </>
          )}
          {rent && (
            <>
              <div>
                {L("عقد الإيجار", "Lease contract")}: <bdi>{rent.contractNo}</bdi>
                {rent.ejarNo ? (
                  <>
                    {" - "}
                    {L("إيجار", "Ejar")}: <bdi>{rent.ejarNo}</bdi>
                  </>
                ) : null}
              </div>
              <div>
                {L("مدة العقد", "Lease term")}:{" "}
                <bdi>
                  {formatDay(rent.startDate)} - {formatDay(rent.endDate)}
                </bdi>
              </div>
            </>
          )}
        </div>
        <div className="a4__box">
          <div className="a4__box-title text-center">
            {L("بيانات الفاتورة", "Invoice details")}
          </div>
          {meta.map(([label, value]) => totalRow([label.ar, label.en, value]))}
        </div>
      </section>
      )}

      {/* ============ الأصناف ============ */}
      <table className="a4__items">
        <thead>
          <tr>
            <th>#</th>
            {showCode && <th>{L("الكود", "Code")}</th>}
            <th className="a4__col-name">{L("الصنف", "Description")}</th>
            {rent ? (
              <th>{L("فترة السداد", "Billing period")}</th>
            ) : (
              <th>{L("الوحدة", "Unit")}</th>
            )}
            <th>{L("الكمية", "Qty")}</th>
            <th>{L("السعر", "Price")}</th>
            {showDiscount && <th>{L("الخصم", "Disc.")}</th>}
            {showTax && <th>{L("الضريبة", "VAT")}</th>}
            <th>{L("الإجمالي", "Amount")}</th>
          </tr>
        </thead>
        <tbody>
          {doc.items.map((l, i) => (
            <tr key={l.id}>
              <td className="a4__c">{i + 1}</td>
              {showCode && (
                <td className="a4__c">
                  <bdi>{l.code}</bdi>
                </td>
              )}
              <td className="a4__col-name">
                {InlineN(l.arName, l.enName)}
                {l.note && <div className="a4__note">{l.note}</div>}
                <SerialPrintLines
                  line={l}
                  date={doc.date}
                  L={L}
                  showWarranty={false}
                  showSerial={settings.showSerial !== false}
                  className="a4__note"
                />
              </td>
              {rent ? (
                <td className="a4__c">{rentPeriod}</td>
              ) : (
                <td className="a4__c">{N(l.unit?.arName, l.unit?.enName)}</td>
              )}
              <td className="a4__c">
                {qtyText(l.qty)}
                {/* السيراميك: الكمية بالوحدة التانية (كراتين / م²) */}
                {(() => {
                  const c = savedLineConversion(l);
                  return c ? (
                    <div className="a4__sub">
                      {qtyText(c.qty)} {N(c.unit?.arName, c.unit?.enName)}
                    </div>
                  ) : null;
                })()}
              </td>
              <td className="a4__n">{money(l.price)}</td>
              {showDiscount && (
                <td className="a4__n">
                  {Number(l.itemDiscount) ? money(l.itemDiscount) : ""}
                </td>
              )}
              {showTax && (
                <td className="a4__n">
                  {money(l.taxAmount)}
                  {Number(l.taxRate) > 0 && (
                    <div className="a4__sub">{Number(l.taxRate)}%</div>
                  )}
                </td>
              )}
              <td className="a4__n">
                <b>{money(l.totalAmount)}</b>
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      {/* ============ الإجماليات + المبلغ بالحروف ============ */}
      <section className="a4__bottom">
        <div className="a4__left">
          {/* المبلغ بالحروف (من غير عنوان المربع) + QR جنبه (ثنائي اللغة / الورق الجاهز) */}
          <div className={`a4__words${!classic && qrValue ? " a4__words--qr" : ""}`}>
            <div>
              {lang !== "en" && <div>{amountInWords(doc.totalAmount, "ar", wc)}</div>}
              {lang !== "ar" && <div dir="ltr">{amountInWords(doc.totalAmount, "en", wc)}</div>}
            </div>
            {!classic &&
              qrValue &&
              (qr ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img className="a4__words-qr" src={qr} alt="QR" />
              ) : (
                <div className="a4__words-qr a4__qr--empty" />
              ))}
          </div>
          {/* طرق الدفع + الآجل (حتى لو الفاتورة آجل بالكامل) + حجز الضمان في فاتورة المستخلص */}
          {!isQuotation && (payments.length > 0 || creditLeft > 0.0001 || certRetention > 0) && (
            <div className="a4__payments">
              {payments.map((p) => (
                <div key={p.id} className="a4__kv">
                  <span>
                    {InlineN(p.paymentMethod.arName, p.paymentMethod.enName)}
                  </span>
                  <b>{money(p.amount)}</b>
                </div>
              ))}
              {/* فاتورة مستخلص: حجز الضمان مش «متبقي» (بيتحصّل عند الإفراج) */}
              {creditLeft > 0.0001 && (
                <div className="a4__kv">
                  <span>
                    {isReturn
                      ? L("على الحساب", "To account")
                      : L("المتبقي (آجل)", "Balance due (credit)")}
                  </span>
                  <b>{money(creditLeft)}</b>
                </div>
              )}
              {certRetention > 0 && (
                <div className="a4__kv">
                  <span>{L("حجز الضمان (يُحصَّل عند الإفراج)", "Retention (due on release)")}</span>
                  <b>{money(certRetention)}</b>
                </div>
              )}
            </div>
          )}
          {settings.showBankAccount &&
            isSale &&
            (company?.iban || company?.bankAccountNumber) && (
              <div className="a4__bank">
                <div className="a4__box-title">
                  {L("الحساب البنكي", "Bank details")}
                </div>
                {company.bankName && (
                  <div className="a4__kv">
                    <span>{L("البنك", "Bank")}</span>
                    <b>{company.bankName}</b>
                  </div>
                )}
                {company.bankAccountName && (
                  <div className="a4__kv">
                    <span>{L("اسم الحساب", "Account name")}</span>
                    <b>{company.bankAccountName}</b>
                  </div>
                )}
                {company.bankAccountNumber && (
                  <div className="a4__kv">
                    <span>{L("رقم الحساب", "Account No")}</span>
                    <b>
                      <bdi>{company.bankAccountNumber}</bdi>
                    </b>
                  </div>
                )}
                {company.iban && (
                  <div className="a4__kv">
                    <span>IBAN</span>
                    <b>
                      <bdi>{company.iban}</bdi>
                    </b>
                  </div>
                )}
              </div>
            )}
          {doc.notes && !rent && !ct && (
            <div className="a4__notes">
              <div className="a4__box-title">{L("ملاحظات", "Notes")}</div>
              <div>{doc.notes}</div>
            </div>
          )}
        </div>
        <div className="a4__totals">
          {totals.map((row) => totalRow(row))}
          {totalRow(
              [
                certTotals ? "إجمالي الفاتورة شامل الضريبة" : "الإجمالي شامل الضريبة",
                "Total incl. VAT",
                <>
                  {money(doc.totalAmount)} {symbol}
                </>,
              ],
              "a4__grand",
            )}
          {certAfter.map((row) => totalRow(row))}
        </div>
      </section>

      {/* ============ التوقيعات (حسب إعدادات الطباعة) ============ */}
      {settings.showSignatures !== false && (
      <section className="a4__signs">
        <div>
          <span>
            {isSale ? L("البائع", "Seller") : L("المستلم", "Received by")}
          </span>
          <div className="a4__sign-line">{user}</div>
        </div>
        <div>
          <span>
            {isSale
              ? L("توقيع العميل", "Customer signature")
              : L("المورد", "Supplier")}
          </span>
          <div className="a4__sign-line" />
        </div>
        <div>
          <span>{L("الختم", "Stamp")}</span>
          <div className="a4__sign-line" />
        </div>
      </section>
      )}

      {(settings.footerTextAr || settings.footerTextEn) && (
        <footer className="a4__footer">
          {lang !== "en" && settings.footerTextAr && (
            <p>{settings.footerTextAr}</p>
          )}
          {lang !== "ar" && settings.footerTextEn && (
            <p dir="ltr">{settings.footerTextEn}</p>
          )}
        </footer>
      )}
    </div>
    </A4Frame>
  );
}
