"use client";

import { useEffect, useState } from "react";
import { Alert, Spin } from "antd";
import { useTranslations } from "next-intl";
import { getSavedDocForPrintAction } from "@/actions/invoice-print.actions";
import { purchaseDocNo, saleDocNo, formatDocNo } from "@/lib/doc-number";
import { SAVE_PRINT_A4, SAVE_PRINT_THERMAL } from "@/lib/print-param";
import PrintActions from "./PrintActions";
import PrintDocument from "./PrintDocument";
import InvoiceA4 from "./invoice/InvoiceA4";
import SaleDocument from "@/components/sales/SaleDocument";
import PurchaseDocument from "@/components/purchases/PurchaseDocument";

// ============================================================
// بعد حفظ مستند جديد: الشاشة بتفضل زي ما هي (من غير انتقال ولا تبويب جديد)
// - «حفظ وطباعة»: الطباعة بتشتغل لوحدها على طول (مستقلة عن الشريط)
//   وبتكمّل حتى لو الشريط اتقفل أو اختفى
// - شريط "تم الحفظ" حاجة زيادة (طباعة تاني / A4 / PDF) وبيختفي لوحده بعد 15 ثانية
// job: { kind, id, mode, text, seq, paper? } (seq: رقم فريد لكل حفظ، paper: ورق محدد)
// kind: sale | return | quotation | purchase | purchaseReturn | saleNote | purchaseNote
// mode: print-thermal | print-a4 | default (المقاس الافتراضي) | غير كده = من غير طباعة
// ============================================================
export default function SavedDocPrint({ job }) {
  if (!job) return null;
  return <SavedJob key={job.seq} job={job} />;
}

const PURCHASE_KINDS = ["purchase", "purchaseReturn", "purchaseNote"];
// الشريط بيختفي لوحده بعد 15 ثانية
const AUTO_HIDE_MS = 15_000;

function SavedJob({ job }) {
  const [data, setData] = useState(null);
  // الشريط ظاهر؟ (اختفاؤه مش بيلغي الطباعة التلقائية)
  const [barOpen, setBarOpen] = useState(true);
  // الطباعة التلقائية خلصت
  const [autoDone, setAutoDone] = useState(false);
  const tAlerts = useTranslations("Alerts");

  useEffect(() => {
    const timer = setTimeout(() => setBarOpen(false), AUTO_HIDE_MS);
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    let alive = true;
    getSavedDocForPrintAction({ kind: job.kind, id: job.id }).then((res) => {
      if (alive) setData(res.success ? res.data : { error: res.error });
    });
    return () => {
      alive = false;
    };
  }, [job.kind, job.id]);

  const isPurchase = PURCHASE_KINDS.includes(job.kind);
  const doc = data?.doc;
  // نوع الطباعة حسب المستند
  const printKind =
    job.kind === "saleNote"
      ? doc?.type
      : job.kind === "purchaseNote"
        ? doc?.type === "credit"
          ? "purchaseCredit"
          : "purchaseDebit"
        : job.kind;
  const docNo = !doc
    ? ""
    : job.kind === "quotation"
      ? formatDocNo("quotation", doc.number, doc.docCode)
      : isPurchase
        ? purchaseDocNo(doc.type, doc.number, doc.docCode)
        : saleDocNo(doc.type, doc.number, doc.docCode);

  // المقاس الافتراضي: المشتريات وعروض الأسعار A4، والبيع من الإعدادات
  // job.paper: ورق محدد (فواتير الإيجار A4)
  const defaultPaper =
    job.paper ??
    (isPurchase || job.kind === "quotation" ? "A4" : (data?.settings?.paperSize ?? "80mm"));
  const thermalPaper = defaultPaper === "A4" ? "80mm" : defaultPaper;

  // الضريبية قبل اعتماد الهيئة: متطبعش تلقائياً (زي صفحة الفاتورة)
  const zdoc = doc?.zatcaDocument;
  const notCleared = zdoc?.kind === "standard" && zdoc.status !== "cleared";
  // مقاس الطباعة التلقائية (null = من غير طباعة)
  const autoPaper =
    !doc || notCleared
      ? null
      : job.mode === SAVE_PRINT_THERMAL
        ? thermalPaper
        : job.mode === SAVE_PRINT_A4
          ? "A4"
          : job.mode === "default"
            ? defaultPaper
            : null;

  // بيع / مرتجع جديد: فتح الدرج حسب إعداد الجهاز (مع الطباعة التلقائية بس)
  const drawerPayments =
    job.mode !== "default" && (job.kind === "sale" || job.kind === "return")
      ? (doc?.payments ?? []).map((p) => ({
          type: p.paymentMethod?.type,
          amount: Number(p.amount),
        }))
      : null;

  const renderDoc = (paper) => {
    const settings = { ...data.settings, paperSize: paper };
    if (paper === "A4")
      return (
        <InvoiceA4
          kind={printKind}
          doc={doc}
          company={data.company}
          settings={data.settings}
        />
      );
    return isPurchase ? (
      <PurchaseDocument
        settings={settings}
        company={data.company}
        purchase={doc}
      />
    ) : (
      <SaleDocument
        settings={settings}
        company={data.company}
        doc={doc}
        kind={printKind}
      />
    );
  };

  return (
    <>
      {/* الطباعة التلقائية: مستقلة عن الشريط (بتكمّل حتى لو اتقفل) */}
      {autoPaper && !autoDone && (
        <PrintDocument
          paperSize={autoPaper}
          drawerPayments={drawerPayments}
          title={docNo || null}
          onDone={() => setAutoDone(true)}
        >
          {renderDoc(autoPaper)}
        </PrintDocument>
      )}
      {barOpen && (
        <Alert
          className="mb-3 saved-doc-print"
          type="success"
          showIcon
          closable
          onClose={() => setBarOpen(false)}
          title={job.text}
          action={
            !data ? (
              <Spin size="small" />
            ) : data.error ? (
              <span>{tAlerts(data.error)}</span>
            ) : (
              // أزرار إضافية: طباعة تاني / A4 / PDF (من غير طباعة تلقائية هنا)
              <PrintActions
                keepUrl
                size="small"
                defaultPaper={defaultPaper}
                fileName={docNo}
                renderDoc={renderDoc}
              />
            )
          }
        />
      )}
    </>
  );
}
