"use client";

import { useState } from "react";
import { Alert, Button, Card, InputNumber, Modal, Select, Space, Tag } from "antd";
import { LockOutlined, UnlockOutlined } from "@ant-design/icons";
import { useLocale, useTranslations } from "next-intl";
import { usePathname, useRouter } from "@/i18n/routing";
import { formatDateTime } from "@/lib/dates";
import { formatDocNo } from "@/lib/doc-number";
import { message } from "@/components/common/feedback";
import { showActionError } from "@/components/common/actionError";
import { reconcileShiftAction } from "@/actions/shift.actions";
import ShiftSettingsCard from "@/components/settings/system/ShiftSettingsCard";
import { CloseShiftModal, OpenShiftModal } from "./ShiftModals";

// رأس شاشة الورديات: اختيار الفرع + فتح/قفل ورديتي + إعدادات الفرع
// + عدّ الورديات اللي اتقفلت تلقائيًا. كل فرع مستقل بجدوله وإعداداته.
export default function ShiftControlPanel({ control, view }) {
  const router = useRouter();
  const pathname = usePathname();
  const locale = useLocale();
  const t = useTranslations("Shifts");
  const tAlerts = useTranslations("Alerts");
  const [opening, setOpening] = useState(false);
  const [closing, setClosing] = useState(false);
  const [reconcile, setReconcile] = useState(null);
  const [counted, setCounted] = useState(null);
  const [deposited, setDeposited] = useState(0);
  const [saving, setSaving] = useState(false);
  const nameOf = (b) => (locale === "ar" ? b.arName : b.enName);
  const bs = control.branchShift;
  const bsName = bs
    ? (locale === "ar" ? bs.periodArName : bs.periodEnName || bs.periodArName)
    : null;

  const goBranch = (branchId) => {
    const q = new URLSearchParams();
    if (view === "drawers") q.set("view", "drawers");
    q.set("branch", String(branchId));
    router.push(`${pathname}?${q.toString()}`);
  };

  const saveReconcile = async () => {
    setSaving(true);
    const res = await reconcileShiftAction({
      id: reconcile.id,
      countedCash: Number(counted) || 0,
      depositedCash: Number(deposited) || 0,
    });
    setSaving(false);
    if (!res.success) return showActionError(res, tAlerts, locale);
    message.success(t("ReconciledMsg"));
    setReconcile(null);
    router.refresh();
  };

  return (
    <div className="mb-3">
      <Card size="small" className="mb-3">
        <Space wrap>
          <span>
            <b>{t("Branch")}:</b>{" "}
            <Select
              value={control.branchId}
              onChange={goBranch}
              style={{ minWidth: 180, maxWidth: "100%" }}
              options={control.branches.map((b) => ({
                value: b.id,
                label: nameOf(b),
              }))}
            />
          </span>
          {bs ? (
            <Tag color="green">
              {t("BranchShiftOpen", { name: bsName ?? `#${bs.dayNo}` })}
              {bs.scheduledEndAt
                ? ` — ${t("ScheduledEnd")}: ${formatDateTime(bs.scheduledEndAt)}`
                : ""}
            </Tag>
          ) : (
            <Tag>{t("NoOpenBranchShift")}</Tag>
          )}
          {control.mine ? (
            <Button danger icon={<LockOutlined />} onClick={() => setClosing(true)}>
              {t("CloseShift")} ({formatDocNo("shift", control.mine.number, control.mine.docCode)})
            </Button>
          ) : (
            control.canOpen && (
              <Button type="primary" icon={<UnlockOutlined />} onClick={() => setOpening(true)}>
                {t("OpenShift")}
              </Button>
            )
          )}
        </Space>
        {control.pending.length > 0 && (
          <Alert
            type="warning"
            showIcon
            className="mt-2"
            title={t("PendingReconciliation", { n: control.pending.length })}
            description={
              <Space wrap>
                {control.pending.map((s) => (
                  <Button key={s.id} size="small" onClick={() => { setReconcile(s); setCounted(null); setDeposited(0); }}>
                    {formatDocNo("shift", s.number, s.docCode)} — {t("CountAndApprove")}
                  </Button>
                ))}
              </Space>
            }
          />
        )}
      </Card>

      {control.canConfigure && (
        <ShiftSettingsCard
          key={control.branchId}
          branchId={control.branchId}
          initial={control.settings}
        />
      )}

      <OpenShiftModal
        open={opening}
        branchId={control.branchId}
        onClose={() => setOpening(false)}
        onOpened={() => { setOpening(false); router.refresh(); }}
      />
      {control.mine && (
        <CloseShiftModal
          shiftId={control.mine.id}
          open={closing}
          onClose={() => setClosing(false)}
          onClosed={() => { setClosing(false); router.refresh(); }}
        />
      )}
      <Modal
        open={!!reconcile}
        onCancel={() => setReconcile(null)}
        onOk={saveReconcile}
        okButtonProps={{ loading: saving }}
        title={t("CountAndApprove")}
        destroyOnHidden
      >
        <div className="mb-2">{t("PendingReconciliationHint")}</div>
        <Space wrap>
          <InputNumber
            min={0}
            style={{ width: 180 }}
            placeholder={t("CountedCash")}
            value={counted}
            onChange={setCounted}
          />
          <InputNumber
            min={0}
            style={{ width: 180 }}
            placeholder={t("DepositedCash")}
            value={deposited}
            onChange={setDeposited}
          />
        </Space>
      </Modal>
    </div>
  );
}
