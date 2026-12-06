"use client";

import { useState } from "react";
import { Button, Col, Form, Input, InputNumber, Modal, Row } from "antd";
import { FormOutlined } from "@ant-design/icons";
import { useLocale, useTranslations } from "next-intl";
import { useModuleSettings } from "@/components/auth/AuthProvider";
import { showActionError } from "@/components/common/actionError";
import { useCurrency } from "@/components/common/CurrencyProvider";
import { freeLineProductAction } from "@/actions/free-line.actions";

// ============================================================
// «بند حر» في الكاشير (لو مفعّل للشركة): نافذة صغيرة بالوصف والسعر والكمية
// بيتسجل على صنف البند الحر الداخلي (FREE-LINE) بوحدته الأساسية
// onAdd(product, { name, price, qty })
// ============================================================
export default function PosFreeLine({ onAdd, className, size }) {
  const t = useTranslations("Pos");
  const tInv = useTranslations("Invoices");
  const tAlerts = useTranslations("Alerts");
  const locale = useLocale();
  const { decimals } = useCurrency();
  const { freeLines } = useModuleSettings();
  const [form] = Form.useForm();
  const [product, setProduct] = useState(null);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  if (!freeLines) return null;

  const start = async () => {
    if (!product) {
      setLoading(true);
      const res = await freeLineProductAction("sale");
      setLoading(false);
      if (!res.success) return showActionError(res, tAlerts, locale);
      setProduct(res.data);
    }
    setOpen(true);
  };

  const submit = async () => {
    let v;
    try {
      v = await form.validateFields();
    } catch {
      return;
    }
    onAdd(product, {
      name: (v.name ?? "").trim(),
      price: Number(v.price),
      qty: Number(v.qty) || 1,
    });
    setOpen(false);
  };

  return (
    <>
      <Button
        className={className}
        size={size}
        icon={<FormOutlined />}
        loading={loading}
        onClick={start}
      >
        {tInv("FreeLine")}
      </Button>
      <Modal
        open={open}
        title={tInv("FreeLine")}
        okText={t("AddToCart")}
        onOk={submit}
        onCancel={() => setOpen(false)}
        width={460}
        destroyOnHidden
      >
        <Form
          form={form}
          layout="vertical"
          autoComplete="off"
          initialValues={{ qty: 1 }}
          onFinish={submit}
          className="mt-2"
        >
          <Form.Item name="name" label={tInv("FreeLineName")}>
            <Input autoFocus maxLength={150} autoComplete="off" />
          </Form.Item>
          <Row gutter={12}>
            <Col span={12}>
              <Form.Item
                name="price"
                label={t("Price")}
                rules={[{ required: true, message: tAlerts("RequiredField") }]}
              >
                <InputNumber
                  min={0}
                  precision={decimals}
                  style={{ width: "100%" }}
                  onPressEnter={submit}
                />
              </Form.Item>
            </Col>
            <Col span={12}>
              <Form.Item name="qty" label={t("Qty")}>
                <InputNumber
                  min={0.001}
                  style={{ width: "100%" }}
                  onPressEnter={submit}
                />
              </Form.Item>
            </Col>
          </Row>
        </Form>
      </Modal>
    </>
  );
}
