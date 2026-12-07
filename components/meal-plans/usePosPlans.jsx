"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Button, Tag, Tooltip } from "antd";
import { GiftOutlined, WarningOutlined } from "@ant-design/icons";
import { useLocale, useTranslations } from "next-intl";
import { bucketCovers } from "@/lib/meal-plans";
import { formatDay } from "@/lib/dates";
import { customerPlanSummaryAction } from "@/actions/meal-plan.actions";
import "./meal-plans.css";

// ============================================================
// الأكل الصحي في الكاشير (وحدة mealPlans)
// - رصيد باقات العميل المختار (بيتحدث مع تغيير العميل وبعد كل دفع)
// - زرار «من الباقة» على السطر اللي بند من بنود العميل بيغطيه
// - تنبيه الأصناف الممنوعة للعميل (الملف الصحي)
// ============================================================
// onPickBucket(bucket | null): الضغط على بند في الشريط (المطعم: المنيو يعرض أصنافه) | activeBucketId: البند المختار
export default function usePosPlans({ on, customerId, items, onPickBucket, activeBucketId = null }) {
  const t = useTranslations("MealPlans");
  const locale = useLocale();
  const nm = (x) => (x ? (locale === "ar" ? x.arName : x.enName) : "");
  const [summary, setSummary] = useState(null);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    if (!on || !customerId) return undefined;
    let alive = true;
    customerPlanSummaryAction(customerId).then((res) => {
      if (alive) setSummary(res.success ? { customerId, ...res.data } : null);
    });
    return () => {
      alive = false;
    };
  }, [on, customerId, tick]);
  // ملخص عميل تاني (قبل ما الجديد يوصل) مايتعرضش
  const data = on && customerId && summary?.customerId === customerId ? summary : null;

  const refresh = useCallback(() => setTick((x) => x + 1), []);

  // البنود بالسرعة: Set للأقسام
  const buckets = useMemo(
    () =>
      (data?.plans ?? []).flatMap((p) =>
        p.balances.map((b) => ({ ...b, catSet: new Set(b.categoryIds) })),
      ),
    [data],
  );
  const excluded = useMemo(() => {
    const h = data?.health;
    return h
      ? { pids: new Set(h.excludedProductIds), cids: new Set(h.excludedCategoryIds) }
      : null;
  }, [data]);

  // سطر الكاشير ← رقم الصنف وقسمه (المطعم: rest.productId)
  const keyOf = (l) => ({
    productId: l.rest?.productId ?? l.productId,
    categoryId: l.categoryId ?? null,
  });

  // الباقة تغطي السطر ده؟ (رصيد متاح في بند يشمله)
  const covers = (l) => {
    if (!buckets.length) return false;
    const { productId, categoryId } = keyOf(l);
    return buckets.some(
      (b) => b.remaining > 0 && bucketCovers(b, productId, categoryId),
    );
  };
  const isExcluded = (l) => {
    if (!excluded) return false;
    const { productId, categoryId } = keyOf(l);
    return excluded.pids.has(productId) || (categoryId != null && excluded.cids.has(categoryId));
  };

  const planLines = items.filter((l) => l.plan);
  const excludedLines = items.filter((l) => isExcluded(l));

  // زرار صغير (أيقونة) على السطر اللي الباقة بتغطيه ← يتحوّل «من الباقة»
  // (السطر اللي من الباقة: مكتوب تحت اسمه، وللرجوع يتمسح السطر)
  const lineButton = (l, onToggle) =>
    data && !l.plan && covers(l) ? (
      <Tooltip title={t("FromPlan")}>
        <Button
          type="text"
          className="mp-line-toggle"
          icon={<GiftOutlined />}
          aria-label={t("FromPlan")}
          onClick={() => onToggle(l)}
        />
      </Tooltip>
    ) : null;
  // تحت اسم الصنف: «من الباقة» بخط صغير + تنبيه الممنوع للعميل
  const lineTags = (l) => (
    <>
      {isExcluded(l) && (
        <Tag color="red" className="ms-1" icon={<WarningOutlined />}>
          {t("Excluded")}
        </Tag>
      )}
      {l.plan && (
        <div className="mp-line-note">
          <GiftOutlined /> {t("FromPlan")}
        </div>
      )}
    </>
  );

  // الشريط فوق السلة: الرصيد + التنبيهات
  const bar =
    data && (data.plans.length || data.frozen || data.health) ? (
      <div className="mp-bar">
        {data.plans.map((p) => (
          <div key={p.id} className="mp-bar__plan">
            <b>
              <GiftOutlined /> {nm(p)}
            </b>
            {p.lastDay && (
              <span className="mp-bar__muted">
                {t("UntilDay", { day: formatDay(p.lastDay) })}
              </span>
            )}
            <span className="mp-bar__chips">
              {p.balances.map((b) =>
                onPickBucket && b.remaining > 0 ? (
                  // بند فيه رصيد: زرار ← أصنافه في المنيو
                  <button
                    type="button"
                    key={b.id}
                    className={`cp-chip mp-chip mp-chip--btn${activeBucketId === b.id ? " is-active" : ""}`}
                    onClick={() =>
                      onPickBucket(
                        activeBucketId === b.id
                          ? null
                          : {
                              id: b.id,
                              arName: b.arName,
                              enName: b.enName,
                              productIds: new Set(b.productIds),
                              catSet: new Set(b.categoryIds),
                            },
                      )
                    }
                  >
                    {nm(b)}: <bdi>{b.remaining}</bdi>/<bdi>{b.qty}</bdi>
                  </button>
                ) : (
                  <span
                    key={b.id}
                    className={`cp-chip mp-chip${b.remaining <= 0 ? " is-empty" : ""}`}
                  >
                    {nm(b)}: <bdi>{b.remaining}</bdi>/<bdi>{b.qty}</bdi>
                  </span>
                ),
              )}
            </span>
          </div>
        ))}
        {onPickBucket && data.plans.length > 0 && (
          <div className="mp-bar__muted">{t("PickBucketHint")}</div>
        )}
        {!data.plans.length && (
          <div className="mp-bar__muted">{t("NoActivePlan")}</div>
        )}
        {data.frozen > 0 && (
          <div className="mp-bar__muted">{t("FrozenCount", { n: data.frozen })}</div>
        )}
        {data.health?.targetCalories && (
          <div className="mp-bar__muted">
            {t("TargetCalories")}: <bdi>{data.health.targetCalories}</bdi>
          </div>
        )}
        {data.health?.allergies && (
          <Tooltip title={data.health.allergies}>
            <div className="mp-bar__warn">
              <WarningOutlined /> {t("Allergies")}: {data.health.allergies}
            </div>
          </Tooltip>
        )}
        {excludedLines.length > 0 && (
          <div className="mp-bar__warn">
            <WarningOutlined /> {t("ExcludedInCart")}:{" "}
            {excludedLines.map((l) => nm(l)).join("، ")}
          </div>
        )}
      </div>
    ) : null;

  return {
    on: Boolean(on),
    data,
    refresh,
    planLines,
    hasPlanLines: planLines.length > 0,
    lineButton,
    lineTags,
    bar,
  };
}
