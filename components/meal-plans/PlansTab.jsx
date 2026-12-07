"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  Button,
  Card,
  Col,
  Empty,
  Form,
  Input,
  InputNumber,
  Modal,
  Popconfirm,
  Row,
  Select,
  Space,
  Switch,
  Tag,
} from "antd";
import { DeleteOutlined, EditOutlined, PlusOutlined } from "@ant-design/icons";
import { useLocale, useTranslations } from "next-intl";
import { message } from "@/components/common/feedback";
import { showActionError } from "@/components/common/actionError";
import { useCan } from "@/components/auth/AuthProvider";
import { useCurrency } from "@/components/common/CurrencyProvider";
import { C } from "@/lib/theme";
import {
  deletePlanAction,
  planPickDataAction,
  savePlanAction,
  searchPlanProductsAction,
} from "@/actions/meal-plan.actions";
import "./meal-plans.css";

// ============================================================
// الباقات (وحدة mealPlans): كروت الباقات + إضافة / تعديل / حذف
// - كل باقة صنف خدمة بسعرها وضريبتها، ومدتها، وبنودها (عدد على أقسام / أصناف)
// ============================================================
export default function PlansTab({ plans, onChanged }) {
  const t = useTranslations("MealPlans");
  const tAlerts = useTranslations("Alerts");
  const locale = useLocale();
  const can = useCan();
  const nm = (x) => (x ? (locale === "ar" ? x.arName : x.enName) : "");
  const { format } = useCurrency();
  const canManage = can("mealPlans.manage");
  const [editing, setEditing] = useState(null); // {} = جديدة
  const [pick, setPick] = useState(null);

  useEffect(() => {
    if (!canManage) return;
    planPickDataAction().then((res) => res.success && setPick(res.data));
  }, [canManage]);

  const catName = useMemo(() => {
    const m = new Map((pick?.categories ?? []).map((c) => [c.id, c]));
    return (id) => nm(m.get(id)) || `#${id}`;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pick, locale]);
  const prodName = useMemo(() => {
    const m = new Map((pick?.products ?? []).map((p) => [p.id, p]));
    return (id) => nm(m.get(id)) || `#${id}`;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pick, locale]);

  const remove = async (p) => {
    const res = await deletePlanAction(p.id);
    if (!res.success) return showActionError(res, tAlerts, locale);
    message.success(t("PlanDeleted"));
    onChanged();
  };

  return (
    <>
      {canManage && (
        <Button
          type="primary"
          icon={<PlusOutlined />}
          style={{ marginBottom: 12 }}
          onClick={() => setEditing({})}
        >
          {t("NewPlan")}
        </Button>
      )}
      {!plans.length ? (
        <Empty description={t("NoPlans")} />
      ) : (
        <Row gutter={[12, 12]}>
          {plans.map((p) => (
            <Col key={p.id} xs={24} sm={12} lg={8} xl={6}>
              <Card
                size="small"
                title={nm(p)}
                extra={
                  <Tag color={p.isActive ? "green" : "default"}>
                    {t(p.isActive ? "Active" : "Inactive")}
                  </Tag>
                }
                actions={
                  canManage
                    ? [
                        <Button key="e" type="text" icon={<EditOutlined />} onClick={() => setEditing(p)}>
                          {t("Edit")}
                        </Button>,
                        <Popconfirm key="d" title={t("DeletePlanConfirm")} onConfirm={() => remove(p)}>
                          <Button type="text" danger icon={<DeleteOutlined />}>
                            {t("Delete")}
                          </Button>
                        </Popconfirm>,
                      ]
                    : undefined
                }
              >
                <div style={{ fontSize: 18, fontWeight: 700 }}>
                  <bdi>{format(p.price)}</bdi>
                  <small style={{ color: C.muted, fontWeight: 400 }}>
                    {" "}
                    {t(p.priceIncludesTax ? "InclTax" : "ExclTax")}
                  </small>
                </div>
                <div style={{ color: C.muted }}>
                  {t("ValidDaysN", { n: p.validDays })} · {t("SubscriptionsN", { n: p.subscriptions })}
                </div>
                <div style={{ marginTop: 8 }}>
                  {p.buckets.map((b) => (
                    <div key={b.id} style={{ marginBottom: 4 }}>
                      <b>
                        {nm(b)} × <bdi>{b.qty}</bdi>
                      </b>
                      <div style={{ color: C.muted, fontSize: 12 }}>
                        {!b.categoryIds.length && !b.productIds.length
                          ? t("AnyItem")
                          : [
                              ...b.categoryIds.map(catName),
                              ...b.productIds.map(prodName),
                            ].join("، ")}
                      </div>
                    </div>
                  ))}
                </div>
              </Card>
            </Col>
          ))}
        </Row>
      )}
      {editing && (
        <PlanFormModal
          plan={editing.id ? editing : null}
          pick={pick}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            planPickDataAction().then((res) => res.success && setPick(res.data));
            onChanged();
          }}
        />
      )}
    </>
  );
}

// ---------- نموذج الباقة ----------
function PlanFormModal({ plan, pick, onClose, onSaved }) {
  const t = useTranslations("MealPlans");
  const tAlerts = useTranslations("Alerts");
  const locale = useLocale();
  const nm = (x) => (x ? (locale === "ar" ? x.arName : x.enName) : "");
  const { decimals } = useCurrency();
  const [form] = Form.useForm();
  const [busy, setBusy] = useState(false);
  // الأصناف اللي ظهرت في البحث (عشان أساميها تفضل ظاهرة في الاختيار)
  const [found, setFound] = useState(pick?.products ?? []);
  const timer = useRef(null);

  const required = [{ required: true, message: t("Required") }];
  const categoryOptions = useMemo(() => {
    const cats = pick?.categories ?? [];
    const byId = new Map(cats.map((c) => [c.id, c]));
    return cats.map((c) => ({
      value: c.id,
      label: c.parentId ? `${nm(byId.get(c.parentId))} / ${nm(c)}` : nm(c),
    }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pick, locale]);
  const productOptions = found.map((p) => ({ value: p.id, label: `${p.code} - ${nm(p)}` }));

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
    const res = await savePlanAction({
      id: plan?.id ?? null,
      arName: v.arName,
      enName: v.enName,
      price: v.price ?? 0,
      priceIncludesTax: v.priceIncludesTax,
      validDays: v.validDays,
      isActive: v.isActive,
      notes: v.notes || null,
      buckets: (v.buckets ?? []).map((b) => ({
        arName: b.arName,
        enName: b.enName,
        qty: b.qty,
        categoryIds: b.categoryIds ?? [],
        productIds: b.productIds ?? [],
      })),
    });
    setBusy(false);
    if (!res.success) return showActionError(res, tAlerts, locale);
    message.success(t("PlanSaved"));
    onSaved();
  };

  return (
    <Modal
      open
      width={860}
      title={plan ? `${t("EditPlan")} — ${nm(plan)}` : t("NewPlan")}
      okText={t("Save")}
      confirmLoading={busy}
      onCancel={onClose}
      onOk={save}
      mask={{ closable: false }}
    >
      <Form
        form={form}
        layout="vertical"
        autoComplete="off"
        className="cp-compact-form"
        initialValues={
          plan
            ? {
                arName: plan.arName,
                enName: plan.enName,
                price: plan.price,
                priceIncludesTax: plan.priceIncludesTax,
                validDays: plan.validDays,
                isActive: plan.isActive,
                notes: plan.notes,
                buckets: plan.buckets,
              }
            : {
                priceIncludesTax: true,
                validDays: 30,
                isActive: true,
                buckets: [{ arName: "وجبة رئيسية", enName: "Main meal", qty: 20, categoryIds: [], productIds: [] }],
              }
        }
      >
        <Row gutter={12}>
          <Col xs={24} sm={12} md={8}>
            <Form.Item name="arName" label={t("ArName")} rules={required}>
              <Input maxLength={150} autoComplete="off" />
            </Form.Item>
          </Col>
          <Col xs={24} sm={12} md={8}>
            <Form.Item name="enName" label={t("EnName")} rules={required}>
              <Input maxLength={150} autoComplete="off" dir="ltr" />
            </Form.Item>
          </Col>
          <Col xs={12} sm={8} md={4}>
            <Form.Item name="price" label={t("Price")} rules={required}>
              <InputNumber min={0} precision={decimals} style={{ width: "100%" }} />
            </Form.Item>
          </Col>
          <Col xs={12} sm={8} md={4}>
            <Form.Item name="validDays" label={t("ValidDays")} rules={required} tooltip={t("ValidDaysHint")}>
              <InputNumber min={1} max={3650} precision={0} style={{ width: "100%" }} />
            </Form.Item>
          </Col>
          <Col xs={12} sm={8} md={4}>
            <Form.Item name="priceIncludesTax" label={t("PriceIncludesTax")} valuePropName="checked">
              <Switch />
            </Form.Item>
          </Col>
          <Col xs={12} sm={8} md={4}>
            <Form.Item name="isActive" label={t("Active")} valuePropName="checked">
              <Switch />
            </Form.Item>
          </Col>
          <Col xs={24} md={16}>
            <Form.Item name="notes" label={t("Note")}>
              <Input maxLength={500} autoComplete="off" />
            </Form.Item>
          </Col>
        </Row>

        <b style={{ display: "block", margin: "4px 0 8px" }}>
          {t("Buckets")}{" "}
          <small style={{ color: C.muted, fontWeight: 400 }}>{t("BucketsHint")}</small>
        </b>
        <Form.List name="buckets">
          {(fields, { add, remove }) => (
            <>
              {fields.map((f) => (
                <div key={f.key} className="mp-bucket">
                  <Row gutter={8} align="bottom">
                    <Col xs={24} sm={8} md={5}>
                      <Form.Item name={[f.name, "arName"]} label={t("ArName")} rules={required}>
                        <Input maxLength={150} autoComplete="off" />
                      </Form.Item>
                    </Col>
                    <Col xs={24} sm={8} md={5}>
                      <Form.Item name={[f.name, "enName"]} label={t("EnName")} rules={required}>
                        <Input maxLength={150} autoComplete="off" dir="ltr" />
                      </Form.Item>
                    </Col>
                    <Col xs={12} sm={8} md={3}>
                      <Form.Item name={[f.name, "qty"]} label={t("Count")} rules={required}>
                        <InputNumber min={1} max={100000} precision={0} style={{ width: "100%" }} />
                      </Form.Item>
                    </Col>
                    <Col xs={24} md={5}>
                      <Form.Item name={[f.name, "categoryIds"]} label={t("Categories")}>
                        <Select
                          mode="multiple"
                          allowClear
                          optionFilterProp="label"
                          options={categoryOptions}
                          maxTagCount="responsive"
                        />
                      </Form.Item>
                    </Col>
                    <Col xs={20} md={5}>
                      <Form.Item name={[f.name, "productIds"]} label={t("Items")}>
                        <Select
                          mode="multiple"
                          allowClear
                          showSearch
                          filterOption={false}
                          onSearch={search}
                          options={productOptions}
                          maxTagCount="responsive"
                          placeholder={t("SearchItem")}
                        />
                      </Form.Item>
                    </Col>
                    <Col xs={4} md={1}>
                      <Form.Item label=" ">
                        <Button
                          danger
                          icon={<DeleteOutlined />}
                          disabled={fields.length <= 1}
                          onClick={() => remove(f.name)}
                        />
                      </Form.Item>
                    </Col>
                  </Row>
                </div>
              ))}
              <Space>
                <Button
                  icon={<PlusOutlined />}
                  onClick={() => add({ qty: 10, categoryIds: [], productIds: [] })}
                >
                  {t("AddBucket")}
                </Button>
              </Space>
            </>
          )}
        </Form.List>
      </Form>
    </Modal>
  );
}
