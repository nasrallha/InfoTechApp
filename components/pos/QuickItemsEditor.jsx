"use client";

import { useState } from "react";
import { Button, Empty, Input, Modal, Tag } from "antd";
import {
  ArrowDownOutlined,
  ArrowUpOutlined,
  DeleteOutlined,
  PlusOutlined,
} from "@ant-design/icons";
import { useLocale, useTranslations } from "next-intl";
import { message } from "@/components/common/feedback";
import { showActionError } from "@/components/common/actionError";
import { useCurrency } from "@/components/common/CurrencyProvider";
import { searchSaleProductsAction } from "@/actions/sale.actions";
import { saveQuickItemsAction } from "@/actions/pos-settings.actions";

const MAX_QUICK = 24;

// ============================================================
// تعديل الأصناف السريعة من الكاشير نفسه (من غير الإعدادات)
// بحث (Enter) ← إضافة / ترتيب / حذف ← حفظ (بيظهر على طول في الكاشير)
// onSaved(items): الأصناف بسعر ورصيد الفرع
// ============================================================
export default function QuickItemsEditor({ open, items, onClose, onSaved }) {
  const t = useTranslations("Pos");
  const tS = useTranslations("SystemSettings");
  const tAlerts = useTranslations("Alerts");
  const locale = useLocale();
  const { amount: money } = useCurrency();
  const nameOf = (x) => (locale === "ar" ? x.arName : x.enName) || x.arName;
  const [list, setList] = useState(items);
  const [q, setQ] = useState("");
  const [results, setResults] = useState(null);
  const [searching, setSearching] = useState(false);
  const [saving, setSaving] = useState(false);

  const search = async () => {
    const s = q.trim();
    if (!s) return setResults(null);
    setSearching(true);
    const res = await searchSaleProductsAction(s);
    setSearching(false);
    if (!res.success) return showActionError(res, tAlerts, locale);
    // المقاسات: الموديل نفسه مش صنف (بيفتح شبكة) ← المقاسات بس
    setResults(res.data.filter((p) => !p.sizePick));
  };

  const add = (p) => {
    if (list.some((x) => x.id === p.id)) return;
    if (list.length >= MAX_QUICK)
      return message.warning(tS("QuickItemsMax", { max: MAX_QUICK }));
    setList((prev) => [...prev, p]);
  };
  const move = (i, d) =>
    setList((prev) => {
      const next = [...prev];
      [next[i], next[i + d]] = [next[i + d], next[i]];
      return next;
    });
  const remove = (id) => setList((prev) => prev.filter((x) => x.id !== id));

  const save = async () => {
    setSaving(true);
    const res = await saveQuickItemsAction(list.map((x) => x.id));
    setSaving(false);
    if (!res.success) return showActionError(res, tAlerts, locale);
    message.success(tS("PosSettingsSaved"));
    onSaved(res.data);
  };

  const chosen = new Set(list.map((x) => x.id));

  return (
    <Modal
      open={open}
      title={`${t("QuickItems")} (${list.length}/${MAX_QUICK})`}
      okText={t("SaveQuickItems")}
      onOk={save}
      confirmLoading={saving}
      onCancel={onClose}
      width={620}
      destroyOnHidden
    >
      <Input.Search
        autoFocus
        autoComplete="off"
        allowClear
        size="large"
        enterButton
        placeholder={tS("QuickItemsSearch")}
        loading={searching}
        value={q}
        onChange={(e) => {
          setQ(e.target.value);
          if (!e.target.value) setResults(null);
        }}
        onSearch={search}
        className="mb-2"
      />
      {results && (
        <div className="quick-edit__results">
          {!results.length ? (
            <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} />
          ) : (
            results.map((p) => (
              <div key={p.id} className="quick-edit__row">
                <span>
                  <Tag>{p.code}</Tag> {nameOf(p)}{" "}
                  <b>{money(p.units[0].price)}</b>
                </span>
                <Button
                  icon={<PlusOutlined />}
                  disabled={chosen.has(p.id)}
                  onClick={() => add(p)}
                >
                  {tS("QuickItemsAdd")}
                </Button>
              </div>
            ))
          )}
        </div>
      )}
      {!list.length ? (
        <Empty
          image={Empty.PRESENTED_IMAGE_SIMPLE}
          description={tS("QuickItemsEmpty")}
        />
      ) : (
        list.map((p, i) => (
          <div key={p.id} className="quick-edit__row">
            <span>
              <b>{i + 1}.</b> <Tag>{p.code}</Tag> {nameOf(p)}
            </span>
            <span className="quick-edit__btns">
              <Button
                icon={<ArrowUpOutlined />}
                disabled={i === 0}
                onClick={() => move(i, -1)}
              />
              <Button
                icon={<ArrowDownOutlined />}
                disabled={i === list.length - 1}
                onClick={() => move(i, 1)}
              />
              <Button
                danger
                icon={<DeleteOutlined />}
                onClick={() => remove(p.id)}
              />
            </span>
          </div>
        ))
      )}
    </Modal>
  );
}
