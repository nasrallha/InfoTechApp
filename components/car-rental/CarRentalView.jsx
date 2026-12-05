"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Button,
  Card,
  Col,
  Drawer,
  Form,
  Input,
  InputNumber,
  Modal,
  Popconfirm,
  Row,
  Select,
  Space,
  Table,
  Tabs,
  Tag,
} from "antd";
import {
  CarOutlined,
  CheckCircleOutlined,
  HistoryOutlined,
  ToolOutlined,
} from "@ant-design/icons";
import { useLocale, useTranslations } from "next-intl";
import PageHeader from "@/components/common/PageHeader";
import StatusFilters from "@/components/common/StatusFilters";
import DayPicker from "@/components/common/DayPicker";
import { message } from "@/components/common/feedback";
import { showActionError } from "@/components/common/actionError";
import { useCan } from "@/components/auth/AuthProvider";
import { useCurrency } from "@/components/common/CurrencyProvider";
import { Link } from "@/i18n/routing";
import { formatDateTime } from "@/lib/dates";
import { qtyText } from "@/lib/unit-qty";
import { C } from "@/lib/theme";
import {
  carMaintenanceAction,
  listCarsAction,
  listRentalsAction,
  receiveCarAction,
} from "@/actions/car-rental.actions";
import "@/components/common/status-colors.css";

// حالة السيارة للعرض: متأخرة = مؤجرة وعدّت نهاية مدتها
const stateOf = (c) => (c.carStatus === "rented" && c.late ? "late" : c.carStatus);
const STATE_COLORS = {
  all: C.info,
  available: C.success,
  rented: C.warning,
  late: C.danger,
  maintenance: C.muted,
};
const TAG_COLORS = {
  available: "green",
  rented: "orange",
  late: "red",
  maintenance: "default",
};

// ============================================================
// تأجير السيارات (وحدة carRental)
// - حالة السيارات: متاحة / مؤجرة (لمين ولحد إمتى) / متأخرة / صيانة
// - «تم الاستلام» يرجّع السيارة متاحة (لازم يدوي)
// - التأجير نفسه: فاتورة بيع عادية أو الكاشير على صنف السيارة بوحدة المدة
// ============================================================
export default function CarRentalView({ initialCars }) {
  const t = useTranslations("CarRental");
  const tAlerts = useTranslations("Alerts");
  const locale = useLocale();
  const can = useCan();
  const nm = (x) => (x ? (locale === "ar" ? x.arName : x.enName) : "");
  const { format } = useCurrency();
  const [cars, setCars] = useState(initialCars);
  const [filter, setFilter] = useState("all");
  const [text, setText] = useState("");
  const [q, setQ] = useState("");
  const [receiving, setReceiving] = useState(null); // السيارة اللي بتتسلم
  const [historyCar, setHistoryCar] = useState(null);

  const refresh = async () => {
    const res = await listCarsAction({});
    if (!res.success) return showActionError(res, tAlerts, locale);
    setCars(res.data);
  };

  const counts = useMemo(() => {
    const c = { all: cars.length, available: 0, rented: 0, late: 0, maintenance: 0 };
    for (const car of cars) {
      const s = stateOf(car);
      c[s] += 1;
      // المتأخرة مؤجرة برضه
      if (s === "late") c.rented += 1;
    }
    return c;
  }, [cars]);

  const rows = useMemo(() => {
    const s = q.trim().toLowerCase();
    return cars.filter((c) => {
      const st = stateOf(c);
      if (filter === "rented" && st !== "rented" && st !== "late") return false;
      if (filter !== "all" && filter !== "rented" && st !== filter) return false;
      if (!s) return true;
      return [
        c.code,
        c.arName,
        c.enName,
        c.plateNo,
        c.make,
        c.modelName,
        c.color,
        c.rental?.customer?.arName,
        c.rental?.customer?.enName,
      ].some((v) => String(v ?? "").toLowerCase().includes(s));
    });
  }, [cars, filter, q]);

  const maintenance = async (car, on) => {
    const res = await carMaintenanceAction({ carId: car.id, on });
    if (!res.success) return showActionError(res, tAlerts, locale);
    message.success(t(on ? "MaintenanceOn" : "MaintenanceOff"));
    refresh();
  };

  const carsTab = (
    <>
      <Card size="small" className="mb-3">
        <StatusFilters
          className="mb-3"
          value={filter}
          onChange={setFilter}
          options={["all", "available", "rented", "late", "maintenance"].map(
            (f) => ({
              value: f,
              label: t(`State_${f}`),
              color: STATE_COLORS[f],
              count: counts[f],
            }),
          )}
        />
        {/* البحث بـ Enter أو الزرار */}
        <Input.Search
          enterButton
          allowClear
          autoComplete="off"
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            if (!e.target.value) setQ("");
          }}
          onSearch={(v) => {
            setText(v);
            setQ(v);
          }}
          placeholder={t("SearchPlaceholder")}
          style={{ maxWidth: 420 }}
        />
      </Card>

      <Table
        className="sc-table"
        size="small"
        rowKey="id"
        rowClassName={() => "sc-row"}
        onRow={(r) => ({ style: { "--c": STATE_COLORS[stateOf(r)] } })}
        dataSource={rows}
        pagination={{ pageSize: 50, showSizeChanger: false, hideOnSinglePage: true }}
        scroll={{ x: 1100 }}
        locale={{ emptyText: t("NoCars") }}
        columns={[
          {
            title: t("Car"),
            width: 220,
            render: (_, r) => (
              <>
                <b>{nm(r)}</b>
                <div style={{ color: C.muted, fontSize: 12 }}>
                  {[r.make, r.modelName, r.modelYear, r.color]
                    .filter(Boolean)
                    .join(" · ") || <bdi>{r.code}</bdi>}
                </div>
              </>
            ),
          },
          {
            title: t("PlateNo"),
            width: 120,
            render: (_, r) =>
              r.plateNo ? (
                <b style={{ letterSpacing: 1 }}>
                  <bdi>{r.plateNo}</bdi>
                </b>
              ) : (
                "—"
              ),
          },
          {
            title: t("Prices"),
            width: 230,
            render: (_, r) =>
              r.prices.map((p) => (
                <Tag key={p.unit.id}>
                  {nm(p.unit)}: {format(p.price)}
                </Tag>
              )),
          },
          {
            title: t("Status"),
            width: 110,
            render: (_, r) => {
              const s = stateOf(r);
              return <Tag color={TAG_COLORS[s]}>{t(`State_${s}`)}</Tag>;
            },
          },
          {
            title: t("CurrentRental"),
            render: (_, r) =>
              r.rental ? (
                <>
                  <div>{nm(r.rental.customer) || t("CashCustomer")}</div>
                  <div style={{ color: C.muted, fontSize: 12 }}>
                    <bdi>{formatDateTime(r.rental.startAt)}</bdi> ←{" "}
                    <bdi
                      style={r.late ? { color: C.danger, fontWeight: 600 } : undefined}
                    >
                      {formatDateTime(r.rental.endAt)}
                    </bdi>
                    {" · "}
                    {qtyText(r.rental.qty)} {nm(r.rental.unit)}
                    {" · "}
                    <Link href={`/invoices/sales/${r.rental.saleId}`}>
                      <bdi>{r.rental.saleNo}</bdi>
                    </Link>
                  </div>
                </>
              ) : (
                "—"
              ),
          },
          {
            title: "",
            width: 230,
            render: (_, r) => (
              <Space wrap size={6}>
                {/* تأجير: فاتورة بيع جديدة والسيارة فيها (المتاحة بس) */}
                {r.carStatus === "available" &&
                  r.isActive &&
                  can("sales.create") && (
                    <Link href={`/invoices/sales/new?car=${r.productId}`}>
                      <Button size="small" type="primary" icon={<CarOutlined />}>
                        {t("Rent")}
                      </Button>
                    </Link>
                  )}
                {r.rental && can("carRental.receive") && (
                  <Button
                    size="small"
                    type="primary"
                    icon={<CheckCircleOutlined />}
                    onClick={() => setReceiving(r)}
                  >
                    {t("Receive")}
                  </Button>
                )}
                {r.carStatus !== "rented" && can("carRental.manage") && (
                  <Popconfirm
                    title={t(
                      r.carStatus === "maintenance"
                        ? "MaintenanceOffConfirm"
                        : "MaintenanceOnConfirm",
                    )}
                    onConfirm={() =>
                      maintenance(r, r.carStatus !== "maintenance")
                    }
                  >
                    <Button size="small" icon={<ToolOutlined />}>
                      {t(
                        r.carStatus === "maintenance"
                          ? "EndMaintenance"
                          : "ToMaintenance",
                      )}
                    </Button>
                  </Popconfirm>
                )}
                <Button
                  size="small"
                  icon={<HistoryOutlined />}
                  aria-label={t("History")}
                  title={t("History")}
                  onClick={() => setHistoryCar(r)}
                />
              </Space>
            ),
          },
        ]}
      />
    </>
  );

  return (
    <>
      <PageHeader title={t("Title")} subtitle={t("Subtitle")} />
      <Tabs
        items={[
          { key: "cars", label: t("CarsTab"), children: carsTab },
          {
            key: "log",
            label: t("LogTab"),
            children: <RentalsLog />,
          },
        ]}
      />

      {receiving && (
        <ReceiveModal
          car={receiving}
          onClose={() => setReceiving(null)}
          onDone={() => {
            setReceiving(null);
            refresh();
          }}
        />
      )}
      <Drawer
        open={Boolean(historyCar)}
        onClose={() => setHistoryCar(null)}
        title={historyCar ? `${t("History")} — ${nm(historyCar)}` : ""}
        size="large"
        destroyOnHidden
      >
        {historyCar && <RentalsLog carId={historyCar.id} compact />}
      </Drawer>
    </>
  );
}

// ---------- تم الاستلام: العداد والملاحظة اختياريين ----------
function ReceiveModal({ car, onClose, onDone }) {
  const t = useTranslations("CarRental");
  const tAlerts = useTranslations("Alerts");
  const locale = useLocale();
  const nm = (x) => (x ? (locale === "ar" ? x.arName : x.enName) : "");
  const [form] = Form.useForm();
  const [busy, setBusy] = useState(false);

  const run = async () => {
    const v = await form.validateFields();
    setBusy(true);
    const res = await receiveCarAction({
      rentalId: car.rental.id,
      odometerIn: v.odometerIn ?? null,
      note: v.note || null,
    });
    setBusy(false);
    if (!res.success) return showActionError(res, tAlerts, locale);
    message.success(t("Received"));
    onDone();
  };

  return (
    <Modal
      open
      title={`${t("Receive")} — ${nm(car)}`}
      okText={t("Receive")}
      confirmLoading={busy}
      onCancel={onClose}
      onOk={run}
      mask={{ closable: false }}
    >
      <p style={{ color: C.muted }}>
        {nm(car.rental.customer) || t("CashCustomer")} ·{" "}
        <bdi>{formatDateTime(car.rental.endAt)}</bdi>
      </p>
      <Form form={form} layout="vertical" autoComplete="off">
        <Row gutter={12}>
          <Col xs={24} sm={10}>
            <Form.Item
              name="odometerIn"
              label={t("OdometerIn")}
              tooltip={t("OdometerInHint")}
            >
              <InputNumber
                min={car.odometer ?? 0}
                precision={0}
                style={{ width: "100%" }}
                placeholder={car.odometer != null ? String(car.odometer) : ""}
              />
            </Form.Item>
          </Col>
          <Col xs={24} sm={14}>
            <Form.Item name="note" label={t("ReturnNote")}>
              <Input maxLength={500} autoComplete="off" />
            </Form.Item>
          </Col>
        </Row>
      </Form>
    </Modal>
  );
}

// ---------- سجل التأجير (كل السيارات أو سيارة واحدة) ----------
function RentalsLog({ carId = null, compact = false }) {
  const t = useTranslations("CarRental");
  const tAlerts = useTranslations("Alerts");
  const locale = useLocale();
  const nm = (x) => (x ? (locale === "ar" ? x.arName : x.enName) : "");
  const { format } = useCurrency();
  const [status, setStatus] = useState(null);
  const [from, setFrom] = useState(null);
  const [to, setTo] = useState(null);
  const [text, setText] = useState("");
  const [q, setQ] = useState("");
  const [result, setResult] = useState({ key: null, rows: [] });
  const key = JSON.stringify({ carId, status, from, to, q });

  const load = useCallback(() => listRentalsAction(JSON.parse(key)), [key]);
  useEffect(() => {
    let alive = true;
    load().then((res) => {
      if (!alive) return;
      if (!res.success) showActionError(res, tAlerts, locale);
      setResult((prev) =>
        res.success ? { key, rows: res.data } : { ...prev, key },
      );
    });
    return () => {
      alive = false;
    };
  }, [load, key, tAlerts, locale]);

  return (
    <>
      <div className="flex flex-wrap gap-2" style={{ marginBottom: 12 }}>
        <Select
          allowClear
          placeholder={t("Status")}
          value={status}
          onChange={(v) => setStatus(v ?? null)}
          style={{ width: 160 }}
          options={["active", "returned"].map((v) => ({
            value: v,
            label: t(`Rental_${v}`),
          }))}
        />
        <DayPicker
          allowClear
          value={from}
          onChange={(v) => setFrom(v ?? null)}
          max={to ?? undefined}
          placeholder={t("From")}
          style={{ width: 150 }}
        />
        <DayPicker
          allowClear
          value={to}
          onChange={(v) => setTo(v ?? null)}
          min={from ?? undefined}
          placeholder={t("To")}
          style={{ width: 150 }}
        />
        {!compact && (
          <Input.Search
            enterButton
            allowClear
            autoComplete="off"
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              if (!e.target.value) setQ("");
            }}
            onSearch={(v) => {
              setText(v);
              setQ(v);
            }}
            placeholder={t("LogSearchPlaceholder")}
            style={{ maxWidth: 360 }}
          />
        )}
      </div>
      <Table
        size="small"
        rowKey="id"
        loading={result.key !== key}
        dataSource={result.rows}
        pagination={{ pageSize: 50, showSizeChanger: false, hideOnSinglePage: true }}
        scroll={{ x: compact ? 760 : 1000 }}
        columns={[
          !compact && {
            title: t("Car"),
            render: (_, r) => (
              <>
                {nm(r.car)}
                {r.car.plateNo && (
                  <div style={{ color: C.muted, fontSize: 12 }}>
                    <bdi>{r.car.plateNo}</bdi>
                  </div>
                )}
              </>
            ),
          },
          {
            title: t("Customer"),
            render: (_, r) => nm(r.customer) || t("CashCustomer"),
          },
          {
            title: t("Period"),
            render: (_, r) => (
              <>
                {qtyText(r.qty)} {nm(r.unit)}
                <div style={{ color: C.muted, fontSize: 12 }}>
                  <bdi>{formatDateTime(r.startAt)}</bdi> ←{" "}
                  <bdi>{formatDateTime(r.endAt)}</bdi>
                </div>
              </>
            ),
          },
          {
            title: t("Invoice"),
            width: 150,
            render: (_, r) => (
              <>
                <Link href={`/invoices/sales/${r.saleId}`}>
                  <bdi>{r.saleNo}</bdi>
                </Link>
                <div style={{ color: C.muted, fontSize: 12 }}>
                  {format(r.total)}
                </div>
              </>
            ),
          },
          {
            title: t("Status"),
            width: 190,
            render: (_, r) =>
              r.rentalStatus === "returned" ? (
                <>
                  <Tag color="green">{t("Rental_returned")}</Tag>
                  <div style={{ color: C.muted, fontSize: 12 }}>
                    <bdi>{formatDateTime(r.returnedAt)}</bdi>
                    {r.odometerIn != null &&
                      ` · ${Number(r.odometerIn).toLocaleString("en")} ${t("Km")}`}
                    {r.returnNote && <div>{r.returnNote}</div>}
                  </div>
                </>
              ) : (
                <Tag color={new Date(r.endAt) < new Date() ? "red" : "orange"}>
                  {t(new Date(r.endAt) < new Date() ? "State_late" : "Rental_active")}
                </Tag>
              ),
          },
        ].filter(Boolean)}
      />
    </>
  );
}
