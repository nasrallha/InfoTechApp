"use client";

import { useState } from "react";
import { Button, Card, Empty, Input, Switch, Tag, Tooltip } from "antd";
import {
  ArrowDownOutlined,
  ArrowUpOutlined,
  DeleteOutlined,
  PlusOutlined,
  QuestionCircleOutlined,
  SaveOutlined,
} from "@ant-design/icons";
import { useLocale, useTranslations } from "next-intl";
import { message } from "@/components/common/feedback";
import { showActionError } from "@/components/common/actionError";
import {
  savePosSettingsAction,
  searchQuickCandidatesAction,
} from "@/actions/pos-settings.actions";

const MAX_QUICK = 24;

// ============================================================
// إعدادات شاشة الكاشير - بتتحفظ لوحدها (مش جوه فورم الإعدادات)
// - عرض الأصناف بالأقسام والصور / وضع الباركود (السلة بالعرض كله)
// - الأصناف السريعة: أزرار ثابتة في الكاشير (أصناف من غير باركود أو بتتباع كتير)
// ============================================================
export default function PosSettingsCard({ initial, title, canEdit }) {
  const t = useTranslations("SystemSettings");
  const tAlerts = useTranslations("Alerts");
  const tButtons = useTranslations("Buttons");
  const locale = useLocale();
  const nameOf = (x) => (locale === "ar" ? x.arName : x.enName) || x.arName;
  const [showCatalog, setShowCatalog] = useState(initial.showCatalog);
  const [items, setItems] = useState(initial.quickItems);
  const [q, setQ] = useState("");
  const [results, setResults] = useState(null);
  const [searching, setSearching] = useState(false);
  const [saving, setSaving] = useState(false);

  const search = async () => {
    const s = q.trim();
    if (!s) return setResults(null);
    setSearching(true);
    const res = await searchQuickCandidatesAction(s);
    setSearching(false);
    if (!res.success) return showActionError(res, tAlerts, locale);
    setResults(res.data);
  };

  const add = (p) => {
    if (items.some((x) => x.id === p.id)) return;
    if (items.length >= MAX_QUICK)
      return message.warning(t("QuickItemsMax", { max: MAX_QUICK }));
    setItems((prev) => [...prev, p]);
  };
  const move = (i, d) =>
    setItems((prev) => {
      const next = [...prev];
      [next[i], next[i + d]] = [next[i + d], next[i]];
      return next;
    });
  const remove = (id) => setItems((prev) => prev.filter((x) => x.id !== id));

  const save = async () => {
    setSaving(true);
    const res = await savePosSettingsAction({
      showCatalog,
      quickIds: items.map((x) => x.id),
    });
    setSaving(false);
    if (!res.success) return showActionError(res, tAlerts, locale);
    setShowCatalog(res.data.showCatalog);
    setItems(res.data.quickItems);
    message.success(t("PosSettingsSaved"));
  };

  const hint = (text) => (
    <Tooltip title={text}>
      <QuestionCircleOutlined />
    </Tooltip>
  );
  const chosen = new Set(items.map((x) => x.id));

  return (
    <Card
      size="small"
      title={title}
      className="mb-4"
      extra={
        canEdit && (
          <Button
            type="primary"
            size="small"
            icon={<SaveOutlined />}
            loading={saving}
            onClick={save}
          >
            {tButtons("Save")}
          </Button>
        )
      }
    >
      <div className="flex items-center justify-between gap-2 mb-3">
        <span>
          {t("PosShowCatalog")} {hint(t("PosShowCatalogHint"))}
        </span>
        <Switch
          checked={showCatalog}
          disabled={!canEdit}
          onChange={setShowCatalog}
        />
      </div>

      <div className="mb-1">
        <b>{t("QuickItems")}</b> {hint(t("QuickItemsHint"))}{" "}
        <Tag>
          {items.length}/{MAX_QUICK}
        </Tag>
      </div>
      {canEdit && (
        <Input.Search
          autoComplete="off"
          allowClear
          placeholder={t("QuickItemsSearch")}
          enterButton
          loading={searching}
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            if (!e.target.value) setResults(null);
          }}
          onSearch={search}
          className="mb-2"
        />
      )}
      {results && (
        <div
          className="mb-2"
          style={{
            maxHeight: 220,
            overflow: "auto",
            border: "1px solid var(--c-border)",
            borderRadius: 8,
            padding: "4px 8px",
          }}
        >
          {!results.length ? (
            <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} />
          ) : (
            results.map((p) => (
              <div key={p.id} className="flex items-center justify-between gap-2 py-1">
                <span>
                  <Tag>{p.code}</Tag> {nameOf(p)}
                </span>
                <Button
                  size="small"
                  icon={<PlusOutlined />}
                  disabled={chosen.has(p.id)}
                  onClick={() => add(p)}
                >
                  {t("QuickItemsAdd")}
                </Button>
              </div>
            ))
          )}
        </div>
      )}
      {!items.length ? (
        <Empty
          image={Empty.PRESENTED_IMAGE_SIMPLE}
          description={t("QuickItemsEmpty")}
        />
      ) : (
        items.map((p, i) => (
          <div
            key={p.id}
            className="flex items-center justify-between gap-2 py-1"
            style={{ borderBottom: "1px dashed var(--c-border)" }}
          >
            <span>
              <b>{i + 1}.</b> <Tag>{p.code}</Tag> {nameOf(p)}
              {!p.isActive && <Tag color="red">{t("QuickItemInactive")}</Tag>}
            </span>
            {canEdit && (
              <span className="flex gap-1">
                <Button
                  size="small"
                  icon={<ArrowUpOutlined />}
                  disabled={i === 0}
                  onClick={() => move(i, -1)}
                />
                <Button
                  size="small"
                  icon={<ArrowDownOutlined />}
                  disabled={i === items.length - 1}
                  onClick={() => move(i, 1)}
                />
                <Button
                  size="small"
                  danger
                  icon={<DeleteOutlined />}
                  onClick={() => remove(p.id)}
                />
              </span>
            )}
          </div>
        ))
      )}
    </Card>
  );
}
