"use client";
import { Alert, Button, Card, Col, Row, Statistic } from "antd";
import { CoffeeOutlined, DesktopOutlined, MenuOutlined, TableOutlined } from "@ant-design/icons";
import { useLocale, useTranslations } from "next-intl";
import { Link } from "@/i18n/routing";
import { useCan } from "@/components/auth/AuthProvider";
import { useCurrency } from "@/components/common/CurrencyProvider";
import { imageUrl } from "@/lib/image";
import "./restaurant-home.css";

export default function RestaurantHome({ data }) {
  const t = useTranslations("RestaurantHome");
  const locale = useLocale();
  const can = useCan();
  const { amount: money } = useCurrency();
  const nm = (x) => (locale === "ar" ? x?.arName : x?.enName) || x?.arName || "";
  const bg = data.theme?.bgImage;
  const actions = [
    can("sales.pos") && { href: "/pos", label: t("Cashier"), icon: <DesktopOutlined /> },
    can("sales.pos") && { href: "/pos", label: t("OpenTables"), icon: <TableOutlined />, badge: data.alerts.openTables },
    can("restaurant.view") && { href: "/restaurant", label: t("Menu"), icon: <MenuOutlined /> },
  ].filter(Boolean);
  return (
    <div className="rest-home">
      <div className="rest-home__hero" style={bg ? { backgroundImage: `linear-gradient(rgba(15,23,42,.68),rgba(15,23,42,.68)),url(${imageUrl(bg)})` } : undefined}>
        <div>
          <h1><CoffeeOutlined /> {nm(data.company)}</h1>
          <p>{nm(data.branch)} · {data.shift?.open ? t("ShiftOpen", { no: data.shift.docNo }) : t("ShiftClosed")}{data.shift?.expectedCash != null ? ` · ${t("ExpectedCash")}: ${money(data.shift.expectedCash)}` : ""}</p>
        </div>
        {can("sales.pos") && <Link href="/pos"><Button type="primary" size="large">{t("NewOrder")}</Button></Link>}
      </div>
      {(data.alerts.pendingOnline > 0 || data.alerts.longOpen > 0) && (
        <Alert type="warning" showIcon className="mb-3" title={t("Alerts", { pending: data.alerts.pendingOnline, long: data.alerts.longOpen })} />
      )}
      <Row gutter={[10, 10]} className="mb-3">
        {actions.map((a) => (
          <Col key={a.label} xs={12} md={8}>
            <Link href={a.href}><Button block size="large" icon={a.icon} className="rest-home__action">{a.label}{a.badge ? ` (${a.badge})` : ""}</Button></Link>
          </Col>
        ))}
      </Row>
      {data.today && (
        <Row gutter={[10, 10]}>
          <Col xs={12} md={6}><Card size="small"><Statistic title={t("TodaySales")} value={money(data.today.sales)} /></Card></Col>
          <Col xs={12} md={6}><Card size="small"><Statistic title={t("TodayOrders")} value={data.today.orders} /></Card></Col>
          <Col xs={12} md={6}><Card size="small"><Statistic title={t("AverageBill")} value={money(data.today.average)} /></Card></Col>
          <Col xs={12} md={6}><Card size="small"><Statistic title={t("OpenTables")} value={data.alerts.openTables} /></Card></Col>
          <Col xs={12} md={6}><Card size="small"><Statistic title={t("OpenValue")} value={money(data.today.openValue || 0)} /></Card></Col>
          <Col xs={12} md={6}><Card size="small"><Statistic title={t("PendingOnline")} value={data.today.pending || 0} /></Card></Col>
          <Col xs={12} md={6}><Card size="small"><Statistic title={t("Cancelled")} value={data.today.cancelled || 0} /></Card></Col>
          <Col xs={12} md={6}><Card size="small"><Statistic title={t("ExpectedCash")} value={data.shift?.expectedCash != null ? money(data.shift.expectedCash) : "-"} /></Card></Col>
          {["dinein", "takeaway", "delivery", "app", "local"].map((k) => { const x=data.today.byType[k] || {count:0,amount:0}; return (
            <Col key={k} xs={12} md={6}><Card size="small"><Statistic title={`${t(`type.${k}`)} (${x.count})`} value={money(x.amount || 0)} /></Card></Col>); })}
        </Row>
      )}
    </div>
  );
}
