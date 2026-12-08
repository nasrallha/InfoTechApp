"use client";

import { useEffect, useState } from "react";
import { imageUrl } from "@/lib/image";
import { formatDateTime, formatDay } from "@/lib/dates";
import { qrDataUrl } from "@/lib/qr";
import BarcodeSvg from "@/components/printing/BarcodeSvg";
import { useCurrency } from "@/components/common/CurrencyProvider";
import { useCompany } from "@/components/common/CompanyProvider";
import "@/components/laundry/laundry-receipt.css";

// ============================================================
// كرت الهدية (كاشير 80/58mm): المبلغ والكود (QR + باركود خطي للماسح العادي) والصلاحية
// card: giftCardDetail { code, amount, remaining, expiresAt, branch, voucher }
// ============================================================
export default function GiftCardReceipt({ card: c, paperSize, lang = "both" }) {
  const company = useCompany();
  const { amount: money, symbolNode: symbol } = useCurrency();
  const [qr, setQr] = useState(null);
  const dir = lang === "en" ? "ltr" : "rtl";
  const L = (ar, en) => (lang === "ar" ? ar : lang === "en" ? en : `${ar} / ${en}`);
  const companyName = company ? (lang === "en" ? company.enName : company.arName) : "";
  const logo = c.branch?.logo || company?.logo;

  useEffect(() => {
    let alive = true;
    qrDataUrl(c.code)
      .then((url) => alive && setQr(url))
      .catch(() => alive && setQr(null));
    return () => {
      alive = false;
    };
  }, [c.code]);

  const row = (label, value) => (
    <div>
      <span>{label}</span>
      <b>
        <bdi>{value}</bdi>
      </b>
    </div>
  );

  return (
    <div
      className="lrc lrc--thermal"
      dir={dir}
      style={{ width: paperSize === "58mm" ? "48mm" : "72mm" }}
    >
      <header className="lrc__header">
        {logo && (
          // مستند مطبوع: <img> عادية (next/image مش بتشتغل في الطباعة)
          // eslint-disable-next-line @next/next/no-img-element
          <img className="lrc__logo" src={imageUrl(logo)} alt="" />
        )}
        <div className="lrc__company">
          <div className="lrc__company-name">{companyName}</div>
        </div>
      </header>

      <div className="gift-card-print">
        <div className="gift-card-print__title">{L("كرت هدية", "Gift card")}</div>
        <div className="gift-card-print__amount">
          <bdi>
            {money(c.remaining)} {symbol}
          </bdi>
        </div>
        {qr && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={qr} alt="" style={{ width: "30mm", height: "30mm" }} />
        )}
        {/* باركود خطي (CODE128): الماسح العادي 1D مابيقراش الـ QR */}
        <div
          className="lrc__barcode-svg"
          style={{ width: paperSize === "58mm" ? "40mm" : "48mm", margin: "2mm auto 0" }}
        >
          <BarcodeSvg value={c.code} />
        </div>
        <div className="gift-card-print__code">{c.code}</div>
      </div>

      <div className="lrc__meta">
        {row(L("قيمة الكرت", "Card value"), money(c.amount))}
        {c.expiresAt && row(L("صالح حتى", "Valid until"), formatDay(c.expiresAt))}
        {row(L("التاريخ", "Date"), formatDateTime(new Date()))}
      </div>

      <div className="lrc__footer">
        {L(
          "قدّم الكود عند الدفع، ويُخصم من رصيد الكرت",
          "Show the code at checkout; it is deducted from the card balance",
        )}
      </div>
    </div>
  );
}
