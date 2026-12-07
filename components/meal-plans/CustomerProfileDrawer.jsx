"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Button,
  Col,
  Drawer,
  Empty,
  Form,
  Input,
  InputNumber,
  Popconfirm,
  Row,
  Select,
  Space,
  Spin,
  Table,
  Tabs,
  Tag,
} from "antd";
import {
  DeleteOutlined,
  PlusOutlined,
  PrinterOutlined,
  SaveOutlined,
  StopOutlined,
} from "@ant-design/icons";
import { useLocale, useTranslations } from "next-intl";
import DayPicker from "@/components/common/DayPicker";
import { message } from "@/components/common/feedback";
import { showActionError } from "@/components/common/actionError";
import { useCan } from "@/components/auth/AuthProvider";
import PrintDocument from "@/components/printing/PrintDocument";
import { Link } from "@/i18n/routing";
import { formatDateTime, formatDay, today } from "@/lib/dates";
import { formatDocNo, saleDocNo } from "@/lib/doc-number";
import { ACTIVITY_LEVELS, GENDERS, GOALS } from "@/lib/meal-plans";
import { C } from "@/lib/theme";
import {
  addWeightAction,
  cancelUsageAction,
  customerProfileAction,
  deleteWeightAction,
  planPickDataAction,
  saveHealthAction,
  searchPlanProductsAction,
} from "@/actions/meal-plan.actions";
import { STATE_TAGS } from "./SubscriptionsTab";
import "./meal-plans.css";

// ============================================================
// ملف العميل (وحدة mealPlans)
// - الملف الصحي: النوع والميلاد والطول والهدف والنشاط ← السعرات المقترحة (تتعدل)
//   + الأصناف / الأقسام الممنوعة (تنبيه في الكاشير) والحساسية
// - متابعة الوزن (سجل + رسم بسيط)
// - الاشتراكات وأرصدتها وسجل التجميد والتمديد
// - كشف الاستهلاك (الإيصالات وسطورها) + طباعة
// ============================================================
export default function CustomerProfileDrawer({ customerId, onClose }) {
  const t = useTranslations("MealPlans");
  const tAlerts = useTranslations("Alerts");
  const locale = useLocale();
  const nm = (x) => (x ? (locale === "ar" ? x.arName : x.enName) : "");
  const [data, setData] = useState(null);
  const [range, setRange] = useState({ from: null, to: null });
  const [printing, setPrinting] = useState(false);

  const load = useCallback(async () => {
    const res = await customerProfileAction({ customerId, ...range });
    if (!res.success) return showActionError(res, tAlerts, locale);
    setData(res.data);
  }, [customerId, range, tAlerts, locale]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
  }, [load]);

  return (
    <Drawer
      open
      onClose={onClose}
      size="min(980px, 100vw)"
      destroyOnHidden
      title={
        data ? (
          <span>
            {t("CustomerProfile")} — <bdi>{data.customer.code}</bdi> {nm(data.customer)}
            {data.customer.phone && (
              <small style={{ color: C.muted }}>
                {" "}
                <bdi>{data.customer.phone}</bdi>
              </small>
            )}
          </span>
        ) : (
          t("CustomerProfile")
        )
      }
    >
      {!data ? (
        <Spin />
      ) : (
        <>
          <Stats data={data} />
          <Tabs
            items={[
              {
                key: "health",
                label: t("HealthProfile"),
                children: <HealthForm data={data} onSaved={load} />,
              },
              {
                key: "weights",
                label: t("WeightFollowUp"),
                children: <Weights data={data} onChanged={load} />,
              },
              {
                key: "subs",
                label: t("Subscriptions"),
                children: <Subs data={data} />,
              },
              {
                key: "statement",
                label: t("Statement"),
                children: (
                  <Statement
                    data={data}
                    range={range}
                    setRange={setRange}
                    onChanged={load}
                    onPrint={() => setPrinting(true)}
                  />
                ),
              },
            ]}
          />
          {printing && (
            <PrintDocument paperSize="A4" margin={10} onDone={() => setPrinting(false)} title={t("Statement")}>
              <StatementPrint data={data} range={range} />
            </PrintDocument>
          )}
        </>
      )}
    </Drawer>
  );
}

// ---------- الأرقام السريعة ----------
function Stats({ data }) {
  const t = useTranslations("MealPlans");
  const s = data.stats;
  const diff =
    s.latestWeight != null && s.firstWeight != null
      ? Math.round((s.latestWeight - s.firstWeight) * 10) / 10
      : null;
  const item = (label, value) => (
    <div className="mp-stat">
      <span>{label}</span>
      <b>
        <bdi>{value ?? "—"}</bdi>
      </b>
    </div>
  );
  return (
    <div className="mp-stats">
      {item(t("Age"), s.age)}
      {item(t("LatestWeight"), s.latestWeight)}
      {item(t("WeightChange"), diff == null ? null : diff > 0 ? `+${diff}` : diff)}
      {item(t("Bmi"), s.bmi)}
      {item(t("SuggestedCalories"), s.suggestedCalories)}
      {item(t("TargetCalories"), s.targetCalories)}
    </div>
  );
}

// ---------- الملف الصحي ----------
function HealthForm({ data, onSaved }) {
  const t = useTranslations("MealPlans");
  const tAlerts = useTranslations("Alerts");
  const locale = useLocale();
  const can = useCan();
  const nm = (x) => (x ? (locale === "ar" ? x.arName : x.enName) : "");
  const [form] = Form.useForm();
  const [busy, setBusy] = useState(false);
  const [cats, setCats] = useState([]);
  const [found, setFound] = useState(data.excludedProducts);
  const timer = useRef(null);
  const canEdit = can("mealPlans.health");
  const h = data.health ?? {};

  useEffect(() => {
    planPickDataAction().then((res) => res.success && setCats(res.data.categories));
  }, []);
  const catOptions = useMemo(() => {
    const byId = new Map(cats.map((c) => [c.id, c]));
    return cats.map((c) => ({
      value: c.id,
      label: c.parentId ? `${nm(byId.get(c.parentId))} / ${nm(c)}` : nm(c),
    }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cats, locale]);

  const search = (q) => {
    clearTimeout(timer.current);
    timer.current = setTimeout(async () => {
      const res = await searchPlanProductsAction(q);
      if (res.success)
        setFound((prev) => {
          const ids = new Set(prev.map((x) => x.id));
          return [...prev, ...res.data.filter((x) => !ids.has(x.id))];
        });
    }, 250);
  };

  const save = async () => {
    const v = await form.validateFields();
    setBusy(true);
    const res = await saveHealthAction({
      customerId: data.customer.id,
      gender: v.gender ?? null,
      birthDate: v.birthDate ?? null,
      heightCm: v.heightCm ?? null,
      goal: v.goal ?? null,
      activityLevel: v.activityLevel ?? null,
      targetCalories: v.targetCalories ?? null,
      excludedProductIds: v.excludedProductIds ?? [],
      excludedCategoryIds: v.excludedCategoryIds ?? [],
      allergies: v.allergies || null,
      notes: v.notes || null,
    });
    setBusy(false);
    if (!res.success) return showActionError(res, tAlerts, locale);
    message.success(t("HealthSaved"));
    onSaved();
  };

  return (
    <Form
      form={form}
      layout="vertical"
      autoComplete="off"
      className="cp-compact-form"
      disabled={!canEdit}
      initialValues={{
        gender: h.gender ?? undefined,
        birthDate: h.birthDate ?? undefined,
        heightCm: h.heightCm ?? undefined,
        goal: h.goal ?? undefined,
        activityLevel: h.activityLevel ?? undefined,
        targetCalories: h.targetCalories ?? undefined,
        excludedProductIds: h.excludedProductIds ?? [],
        excludedCategoryIds: h.excludedCategoryIds ?? [],
        allergies: h.allergies ?? "",
        notes: h.notes ?? "",
      }}
    >
      <Row gutter={12}>
        <Col xs={12} md={6}>
          <Form.Item name="gender" label={t("Gender")}>
            <Select allowClear options={GENDERS.map((g) => ({ value: g, label: t(`Gender_${g}`) }))} />
          </Form.Item>
        </Col>
        <Col xs={12} md={6}>
          <Form.Item name="birthDate" label={t("BirthDate")}>
            <DayPicker allowClear max={today()} />
          </Form.Item>
        </Col>
        <Col xs={12} md={6}>
          <Form.Item name="heightCm" label={t("HeightCm")}>
            <InputNumber min={50} max={260} precision={1} style={{ width: "100%" }} />
          </Form.Item>
        </Col>
        <Col xs={12} md={6}>
          <Form.Item name="goal" label={t("Goal")}>
            <Select allowClear options={GOALS.map((g) => ({ value: g, label: t(`Goal_${g}`) }))} />
          </Form.Item>
        </Col>
        <Col xs={24} md={8}>
          <Form.Item name="activityLevel" label={t("ActivityLevel")}>
            <Select
              allowClear
              options={ACTIVITY_LEVELS.map((a) => ({ value: a, label: t(`Activity_${a}`) }))}
            />
          </Form.Item>
        </Col>
        <Col xs={24} md={8}>
          <Form.Item name="targetCalories" label={t("TargetCalories")} tooltip={t("TargetCaloriesHint")}>
            <InputNumber
              min={500}
              max={10000}
              precision={0}
              style={{ width: "100%" }}
              placeholder={data.stats.suggestedCalories ? String(data.stats.suggestedCalories) : undefined}
            />
          </Form.Item>
        </Col>
        <Col xs={24} md={8}>
          <Form.Item name="allergies" label={t("Allergies")}>
            <Input maxLength={500} autoComplete="off" />
          </Form.Item>
        </Col>
        <Col xs={24} md={12}>
          <Form.Item name="excludedCategoryIds" label={t("ExcludedCategories")} tooltip={t("ExcludedHint")}>
            <Select mode="multiple" allowClear optionFilterProp="label" options={catOptions} maxTagCount="responsive" />
          </Form.Item>
        </Col>
        <Col xs={24} md={12}>
          <Form.Item name="excludedProductIds" label={t("ExcludedItems")} tooltip={t("ExcludedHint")}>
            <Select
              mode="multiple"
              allowClear
              showSearch
              filterOption={false}
              onSearch={search}
              placeholder={t("SearchItem")}
              options={found.map((p) => ({ value: p.id, label: `${p.code} - ${nm(p)}` }))}
              maxTagCount="responsive"
            />
          </Form.Item>
        </Col>
        <Col xs={24}>
          <Form.Item name="notes" label={t("Note")}>
            <Input.TextArea rows={2} maxLength={1000} />
          </Form.Item>
        </Col>
      </Row>
      {canEdit && (
        <Button type="primary" icon={<SaveOutlined />} loading={busy} onClick={save}>
          {t("Save")}
        </Button>
      )}
    </Form>
  );
}

// ---------- متابعة الوزن ----------
function Weights({ data, onChanged }) {
  const t = useTranslations("MealPlans");
  const tAlerts = useTranslations("Alerts");
  const locale = useLocale();
  const can = useCan();
  const canEdit = can("mealPlans.health");
  const [form] = Form.useForm();
  const [busy, setBusy] = useState(false);

  const add = async () => {
    const v = await form.validateFields();
    setBusy(true);
    const res = await addWeightAction({
      customerId: data.customer.id,
      weighDate: v.weighDate,
      weightKg: v.weightKg,
      bodyFat: v.bodyFat ?? null,
      waistCm: v.waistCm ?? null,
      note: v.note || null,
    });
    setBusy(false);
    if (!res.success) return showActionError(res, tAlerts, locale);
    form.resetFields(["weightKg", "bodyFat", "waistCm", "note"]);
    onChanged();
  };
  const remove = async (id) => {
    const res = await deleteWeightAction(id);
    if (!res.success) return showActionError(res, tAlerts, locale);
    onChanged();
  };

  return (
    <>
      {canEdit && (
        <Form form={form} layout="vertical" autoComplete="off" initialValues={{ weighDate: today() }} className="cp-compact-form">
          <Row gutter={8} align="bottom">
            <Col xs={12} md={5}>
              <Form.Item name="weighDate" label={t("Date")} rules={[{ required: true, message: t("Required") }]}>
                <DayPicker max={today()} />
              </Form.Item>
            </Col>
            <Col xs={12} md={4}>
              <Form.Item name="weightKg" label={t("WeightKg")} rules={[{ required: true, message: t("Required") }]}>
                <InputNumber min={20} max={400} precision={2} style={{ width: "100%" }} />
              </Form.Item>
            </Col>
            <Col xs={12} md={4}>
              <Form.Item name="bodyFat" label={t("BodyFat")}>
                <InputNumber min={1} max={80} precision={1} style={{ width: "100%" }} />
              </Form.Item>
            </Col>
            <Col xs={12} md={4}>
              <Form.Item name="waistCm" label={t("WaistCm")}>
                <InputNumber min={30} max={300} precision={1} style={{ width: "100%" }} />
              </Form.Item>
            </Col>
            <Col xs={18} md={5}>
              <Form.Item name="note" label={t("Note")}>
                <Input maxLength={500} autoComplete="off" />
              </Form.Item>
            </Col>
            <Col xs={6} md={2}>
              <Form.Item label=" ">
                <Button type="primary" icon={<PlusOutlined />} loading={busy} onClick={add} />
              </Form.Item>
            </Col>
          </Row>
        </Form>
      )}
      <WeightSpark weights={data.weights} />
      <Table
        rowKey="id"
        size="small"
        dataSource={[...data.weights].reverse()}
        pagination={false}
        scroll={{ x: 600 }}
        locale={{ emptyText: <Empty description={t("NoWeights")} /> }}
        columns={[
          { title: t("Date"), width: 120, render: (_, r) => <bdi>{formatDay(r.weighDate)}</bdi> },
          { title: t("WeightKg"), dataIndex: "weightKg", width: 100 },
          { title: t("BodyFat"), dataIndex: "bodyFat", width: 100, render: (v) => v ?? "—" },
          { title: t("WaistCm"), dataIndex: "waistCm", width: 100, render: (v) => v ?? "—" },
          { title: t("Note"), dataIndex: "note", render: (v) => v ?? "" },
          ...(canEdit
            ? [
                {
                  title: "",
                  width: 50,
                  render: (_, r) => (
                    <Popconfirm title={t("DeleteConfirm")} onConfirm={() => remove(r.id)}>
                      <Button size="small" danger icon={<DeleteOutlined />} />
                    </Popconfirm>
                  ),
                },
              ]
            : []),
        ]}
      />
    </>
  );
}

// رسم بسيط لخط الوزن
function WeightSpark({ weights }) {
  if (weights.length < 2) return null;
  const W = 600;
  const H = 120;
  const pad = 10;
  const vals = weights.map((w) => w.weightKg);
  const min = Math.min(...vals);
  const max = Math.max(...vals);
  const span = max - min || 1;
  const pts = weights.map((w, i) => [
    pad + (i * (W - 2 * pad)) / (weights.length - 1),
    H - pad - ((w.weightKg - min) * (H - 2 * pad)) / span,
  ]);
  return (
    <svg className="mp-spark" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none">
      <path d={pts.map((p, i) => `${i ? "L" : "M"}${p[0]},${p[1]}`).join(" ")} />
      {pts.map((p, i) => (
        <circle key={i} cx={p[0]} cy={p[1]} r={3} />
      ))}
    </svg>
  );
}

// ---------- الاشتراكات ----------
function Subs({ data }) {
  const t = useTranslations("MealPlans");
  const locale = useLocale();
  const nm = (x) => (x ? (locale === "ar" ? x.arName : x.enName) : "");
  if (!data.subscriptions.length) return <Empty description={t("NoSubscriptions")} />;
  return (
    <Table
      rowKey="id"
      size="small"
      dataSource={data.subscriptions}
      pagination={false}
      scroll={{ x: 800 }}
      expandable={{
        rowExpandable: (r) => r.logs.length > 0,
        expandedRowRender: (r) => (
          <ul style={{ margin: 0, paddingInlineStart: 18 }}>
            {r.logs.map((l) => (
              <li key={l.id}>
                <bdi>{formatDateTime(l.createdAt)}</bdi> — {t(`Log_${l.logAction}`)}
                {l.days ? ` (${t("DaysN", { n: l.days })})` : ""}
                {l.note ? ` · ${l.note}` : ""}
              </li>
            ))}
          </ul>
        ),
      }}
      columns={[
        { title: t("Plan"), render: (_, r) => nm(r.plan) },
        {
          title: t("Period"),
          width: 190,
          render: (_, r) => (
            <>
              <bdi>{formatDay(r.startDate)}</bdi> ← <bdi>{formatDay(r.endDate)}</bdi>
            </>
          ),
        },
        {
          title: t("Balance"),
          render: (_, r) =>
            r.balances.map((b) => (
              <span key={b.id} className="cp-chip" style={{ marginInlineEnd: 4 }}>
                {nm(b)}: <bdi>{b.qty - b.used}</bdi>/<bdi>{b.qty}</bdi>
              </span>
            )),
        },
        {
          title: t("Status"),
          width: 100,
          render: (_, r) => <Tag color={STATE_TAGS[r.state]}>{t(`State_${r.state}`)}</Tag>,
        },
        {
          title: t("Invoice"),
          width: 130,
          render: (_, r) => (
            <Link href={`/invoices/sales/${r.sale.id}`}>
              <bdi>{saleDocNo("sale", r.sale.number, r.sale.docCode)}</bdi>
            </Link>
          ),
        },
      ]}
    />
  );
}

// ---------- كشف الاستهلاك ----------
function Statement({ data, range, setRange, onChanged, onPrint }) {
  const t = useTranslations("MealPlans");
  const tAlerts = useTranslations("Alerts");
  const locale = useLocale();
  const can = useCan();
  const nm = (x) => (x ? (locale === "ar" ? x.arName : x.enName) : "");
  const cancel = async (id) => {
    const res = await cancelUsageAction(id);
    if (!res.success) return showActionError(res, tAlerts, locale);
    message.success(t("UsageCancelled"));
    onChanged();
  };
  return (
    <>
      <div className="cp-filters" style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: 12 }}>
        <Space.Compact>
          <Button disabled>{t("From")}</Button>
          <DayPicker allowClear value={range.from} onChange={(v) => setRange((r) => ({ ...r, from: v ?? null }))} style={{ width: 150 }} />
        </Space.Compact>
        <Space.Compact>
          <Button disabled>{t("To")}</Button>
          <DayPicker allowClear value={range.to} onChange={(v) => setRange((r) => ({ ...r, to: v ?? null }))} style={{ width: 150 }} />
        </Space.Compact>
        <Button icon={<PrinterOutlined />} onClick={onPrint}>
          {t("Print")}
        </Button>
      </div>
      <Table
        rowKey="id"
        size="small"
        dataSource={data.usages}
        pagination={{ pageSize: 30, showSizeChanger: false }}
        scroll={{ x: 800 }}
        locale={{ emptyText: <Empty description={t("NoUsages")} /> }}
        columns={[
          {
            title: t("ReceiptNo"),
            width: 150,
            render: (_, r) => (
              <>
                <bdi>{formatDocNo("planUsage", r.number, r.docCode)}</bdi>
                {r.isCancelled && (
                  <Tag color="default" className="ms-1">
                    {t("Cancelled")}
                  </Tag>
                )}
              </>
            ),
          },
          { title: t("Date"), width: 150, render: (_, r) => <bdi>{formatDateTime(r.usageDate)}</bdi> },
          {
            title: t("Items"),
            render: (_, r) =>
              r.lines.map((l, i) => (
                <div key={i}>
                  <bdi>{l.qty}</bdi> × {nm(l)}{" "}
                  <small style={{ color: C.muted }}>({nm(l.balance)})</small>
                </div>
              )),
          },
          { title: t("Calories"), width: 90, render: (_, r) => r.calories ?? "—" },
          {
            title: t("Invoice"),
            width: 130,
            render: (_, r) =>
              r.sale ? (
                <Link href={`/invoices/sales/${r.sale.id}`}>
                  <bdi>{saleDocNo("sale", r.sale.number, r.sale.docCode)}</bdi>
                </Link>
              ) : (
                "—"
              ),
          },
          ...(can("mealPlans.subscriptions")
            ? [
                {
                  title: "",
                  width: 50,
                  render: (_, r) =>
                    !r.isCancelled && (
                      <Popconfirm title={t("CancelUsageConfirm")} onConfirm={() => cancel(r.id)}>
                        <Button size="small" danger icon={<StopOutlined />} />
                      </Popconfirm>
                    ),
                },
              ]
            : []),
        ]}
      />
    </>
  );
}

// ---------- كشف العميل للطباعة (A4) ----------
function StatementPrint({ data, range }) {
  const t = useTranslations("MealPlans");
  const locale = useLocale();
  const nm = (x) => (x ? (locale === "ar" ? x.arName : x.enName) : "");
  const cell = { border: "1px solid #999", padding: "4px 6px", textAlign: "start" };
  return (
    <div dir={locale === "ar" ? "rtl" : "ltr"} style={{ fontFamily: "var(--font-main)", fontSize: "10pt" }}>
      <h2 style={{ margin: "0 0 4px" }}>{t("Statement")}</h2>
      <div>
        <bdi>{data.customer.code}</bdi> - {nm(data.customer)} {data.customer.phone ? `· ${data.customer.phone}` : ""}
      </div>
      {(range.from || range.to) && (
        <div>
          {range.from ? formatDay(range.from) : "…"} ← {range.to ? formatDay(range.to) : "…"}
        </div>
      )}
      <h3 style={{ margin: "10px 0 4px" }}>{t("Subscriptions")}</h3>
      <table style={{ width: "100%", borderCollapse: "collapse" }}>
        <thead>
          <tr>
            <th style={cell}>{t("Plan")}</th>
            <th style={cell}>{t("Period")}</th>
            <th style={cell}>{t("Balance")}</th>
            <th style={cell}>{t("Status")}</th>
          </tr>
        </thead>
        <tbody>
          {data.subscriptions.map((s) => (
            <tr key={s.id}>
              <td style={cell}>{nm(s.plan)}</td>
              <td style={cell}>
                {formatDay(s.startDate)} ← {formatDay(s.endDate)}
              </td>
              <td style={cell}>
                {s.balances.map((b) => `${nm(b)}: ${b.qty - b.used}/${b.qty}`).join(" · ")}
              </td>
              <td style={cell}>{t(`State_${s.state}`)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <h3 style={{ margin: "10px 0 4px" }}>{t("Consumption")}</h3>
      <table style={{ width: "100%", borderCollapse: "collapse" }}>
        <thead>
          <tr>
            <th style={cell}>{t("ReceiptNo")}</th>
            <th style={cell}>{t("Date")}</th>
            <th style={cell}>{t("Items")}</th>
            <th style={cell}>{t("Calories")}</th>
          </tr>
        </thead>
        <tbody>
          {data.usages
            .filter((u) => !u.isCancelled)
            .map((u) => (
              <tr key={u.id}>
                <td style={cell}>{formatDocNo("planUsage", u.number, u.docCode)}</td>
                <td style={cell}>{formatDateTime(u.usageDate)}</td>
                <td style={cell}>
                  {u.lines.map((l) => `${l.qty} × ${nm(l)} (${nm(l.balance)})`).join("، ")}
                </td>
                <td style={cell}>{u.calories ?? ""}</td>
              </tr>
            ))}
        </tbody>
      </table>
    </div>
  );
}
