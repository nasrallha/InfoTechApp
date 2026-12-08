"use client";

import { useCallback } from "react";
import { useTranslations } from "next-intl";
import { message } from "@/components/common/feedback";
import { useCurrency } from "@/components/common/CurrencyProvider";
import { giftCardLookupAction } from "@/actions/rewards.actions";

// أكواد كروت الهدايا: 12 رقم (newGiftCode)
const GIFT_CODE = /^\d{12}$/;

// ============================================================
// كود اتمسح في بحث الأصناف ومالوش صنف: كرت هدية؟
// ← ما يتضافش صنف، ورسالة إن ده كود كرت هدية بيتدفع بيه
// on: وحدة كروت الهدايا شغالة في الشاشة دي
// بترجع دالة لـ ProductPicker.onUnknownCode (أو undefined لو الوحدة مقفولة)
// ============================================================
export default function useGiftCodeCheck(on) {
  const t = useTranslations("Rewards");
  const tAlerts = useTranslations("Alerts");
  const { amount: money } = useCurrency();
  const check = useCallback(
    async (code) => {
      if (!GIFT_CODE.test(code)) return false;
      const res = await giftCardLookupAction(code);
      // كرت منتهي / رصيده خلص: برضه كرت (بنقول السبب)
      // غير كده (مش كرت، ملغى، خطأ): رسالة "الصنف مش موجود" العادية
      const known = ["GiftCardExpired", "GiftCardInsufficient"];
      if (!res.success && !known.includes(res.error)) return false;
      const status = res.success
        ? `${t("Balance")}: ${money(res.data.remaining)}`
        : tAlerts(res.error);
      message.warning({ duration: 6, content: `${t("GiftCodeScanned")} (${status})` });
      return true;
    },
    [t, tAlerts, money],
  );
  return on ? check : undefined;
}
