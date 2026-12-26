"use client";

import { useState } from "react";
import {
  Button,
  Card,
  Form,
  Input,
  InputNumber,
  Modal,
  Popconfirm,
  Row,
  Col,
  Select,
  Space,
  Switch,
  Table,
  Tag,
} from "antd";
import { DeleteOutlined, EditOutlined, PlusOutlined } from "@ant-design/icons";
import { useLocale, useTranslations } from "next-intl";
import { usePathname, useRouter } from "@/i18n/routing";
import {
  deleteEmployeeAction,
  saveEmployeeAction,
} from "@/actions/employee.actions";
import { message } from "@/components/common/feedback";
import ClientOnly from "@/components/common/ClientOnly";
import "@/components/common/FormModal.css";
import { showActionError } from "@/components/common/actionError";
import { useCan } from "@/components/auth/AuthProvider";
import DayPicker from "@/components/common/DayPicker";
import "@/components/reports/report.css";

const money = (v) =>
  Number(v || 0).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

// الموظفون (الإدارة - وحدة employees)
export default function EmployeesView({ employees, options, filters }) {
  const [form] = Form.useForm();
  const [editing, setEditing] = useState(null);
  const [saving, setSaving] = useState(false);
  const locale = useLocale();
  const t = useTranslations("Employees");
  const tAlerts = useTranslations("Alerts");
  const can = useCan();
  const router = useRouter();
  const pathname = usePathname();
  const nm = (x) => (x ? (locale === "ar" ? x.arName : x.enName) : "-");

  const applyFilters = (patch) => {
    const next = { ...filters, ...patch };
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(next)) if (v) qs.set(k, v);
    router.push(qs.size ? `${pathname}?${qs}` : pathname);
  };

  const open = (row) => {
    setEditing(row ?? {});
    form.setFieldsValue(
      row
        ? { ...row, hireDate: row.hireDate ?? undefined }
        : {
            name: "",
            mobile: "",
            job: "",
            branchId: options.branches[0]?.id,
            hireDate: undefined,
            baseSalary: 0,
            allowances: 0,
            isActive: true,
            notes: "",
          },
    );
  };

  const save = async (values) => {
    setSaving(true);
    const res = await saveEmployeeAction({
      ...values,
      ...(editing?.id ? { id: editing.id } : {}),
    });
    setSaving(false);
    if (!res.success) {
      if (res.fieldErrors) {
        form.setFields(
          Object.entries(res.fieldErrors).map(([name, code]) => ({
            name,
            errors: [tAlerts(code)],
          })),
        );
      }
      return showActionError(res, tAlerts, locale);
    }
    message.success(t("Saved"));
    setEditing(null);
  };

  const remove = async (id) => {
    const res = await deleteEmployeeAction(id);
    if (!res.success) return showActionError(res, tAlerts, locale);
    message.success(t("Deleted"));
  };

  const columns = [
    { title: "#", key: "rowNo", width: 48, align: "center", render: (_, __, i) => i + 1 },
    { title: t("Name"), dataIndex: "name" },
    { title: t("Mobile"), key: "mobile", width: 130, render: (_, r) => r.mobile || "-" },
    { title: t("Job"), key: "job", render: (_, r) => r.job || "-" },
    { title: t("Branch"), key: "branch", render: (_, r) => nm(r.branch) },
    {
      title: t("BaseSalary"),
      key: "base",
      width: 120,
      align: "end",
      render: (_, r) => money(r.baseSalary),
    },
    {
      title: t("Allowances"),
      key: "allow",
      width: 110,
      align: "end",
      render: (_, r) => money(r.allowances),
    },
    {
      title: t("MonthlyTotal"),
      key: "total",
      width: 120,
      align: "end",
      render: (_, r) => <b>{money(r.baseSalary + r.allowances)}</b>,
    },
    {
      title: t("Status"),
      key: "status",
      width: 100,
      render: (_, r) => (
        <Tag color={r.isActive ? "green" : "default"}>
          {r.isActive ? t("Active") : t("Inactive")}
        </Tag>
      ),
    },
    {
      title: "",
      key: "actions",
      width: 90,
      render: (_, r) => (
        <Space size={2}>
          {can("employees.update") && (
            <Button size="small" type="text" icon={<EditOutlined />} onClick={() => open(r)} />
          )}
          {can("employees.delete") && (
            <Popconfirm title={t("DeleteConfirm")} onConfirm={() => remove(r.id)}>
              <Button size="small" type="text" danger icon={<DeleteOutlined />} />
            </Popconfirm>
          )}
        </Space>
      ),
    },
  ];

  return (
    <div>
      <div className="report-head flex flex-wrap justify-between items-center gap-2">
        <h1 className="font-bold">{t("Title")}</h1>
        {can("employees.create") && (
          <Button type="primary" icon={<PlusOutlined />} onClick={() => open(null)}>
            {t("New")}
          </Button>
        )}
      </div>
      <Card size="small" className="mb-2 report-filters">
        <Space wrap size={[8, 8]}>
          <Input.Search
            allowClear
            placeholder={t("SearchHint")}
            style={{ width: 260, maxWidth: "100%" }}
            defaultValue={filters.q ?? ""}
            onSearch={(v) => applyFilters({ q: v })}
          />
          <Select
            allowClear
            placeholder={t("AllBranches")}
            style={{ width: 200, maxWidth: "100%" }}
            value={filters.branchId ? Number(filters.branchId) : undefined}
            onChange={(v) => applyFilters({ branchId: v ? String(v) : "" })}
            options={options.branches.map((b) => ({ value: b.id, label: nm(b) }))}
          />
        </Space>
      </Card>
      <Card size="small">
        <Table
          size="small"
          bordered
          rowKey="id"
          columns={columns}
          dataSource={employees}
          pagination={{ pageSize: 50, showSizeChanger: false }}
          scroll={{ x: 1000 }}
        />
      </Card>

      {/* النافذة في المتصفح بس (forceRender من غير hydration error) */}
      <ClientOnly>
      <Modal
        open={Boolean(editing)}
        onCancel={() => setEditing(null)}
        footer={null}
        forceRender
        width={680}
        className="compact-modal"
        title={editing?.id ? t("Edit") : t("New")}
      >
        <Form form={form} layout="vertical" className="compact-modal-form" onFinish={save}>
          <Row gutter={[12, 0]}>
            <Col xs={24} sm={12}>
              <Form.Item
                name="name"
                label={t("Name")}
                rules={[{ required: true, message: tAlerts("RequiredField") }]}
              >
                <Input maxLength={100} />
              </Form.Item>
            </Col>
            <Col xs={24} sm={12}>
              <Form.Item name="mobile" label={t("Mobile")}>
                <Input maxLength={30} />
              </Form.Item>
            </Col>
            <Col xs={24} sm={12}>
              <Form.Item name="job" label={t("Job")}>
                <Input maxLength={100} />
              </Form.Item>
            </Col>
            <Col xs={24} sm={12}>
              <Form.Item
                name="branchId"
                label={t("Branch")}
                rules={[{ required: true, message: tAlerts("RequiredField") }]}
              >
                <Select options={options.branches.map((b) => ({ value: b.id, label: nm(b) }))} />
              </Form.Item>
            </Col>
            <Col xs={24} sm={12}>
              <Form.Item name="hireDate" label={t("HireDate")}>
                <DayPicker allowClear />
              </Form.Item>
            </Col>
            <Col xs={24} sm={12}>
              <Form.Item name="isActive" label={t("Active")} valuePropName="checked">
                <Switch />
              </Form.Item>
            </Col>
            <Col xs={24} sm={12}>
              <Form.Item name="baseSalary" label={t("BaseSalary")}>
                <InputNumber min={0} style={{ width: "100%" }} />
              </Form.Item>
            </Col>
            <Col xs={24} sm={12}>
              <Form.Item name="allowances" label={t("Allowances")}>
                <InputNumber min={0} style={{ width: "100%" }} />
              </Form.Item>
            </Col>
            <Col xs={24}>
              <Form.Item name="notes" label={t("Notes")}>
                <Input maxLength={500} />
              </Form.Item>
            </Col>
          </Row>
          <Button type="primary" htmlType="submit" loading={saving} block>
            {t("Save")}
          </Button>
        </Form>
      </Modal>
      </ClientOnly>
    </div>
  );
}
