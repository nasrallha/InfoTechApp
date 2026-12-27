"use client";
import { Alert, Button, Col, Row } from "antd";
import {
  AppstoreOutlined, BarChartOutlined, CarOutlined, ClockCircleOutlined,
  CloseCircleOutlined, CoffeeOutlined, DesktopOutlined, DollarOutlined,
  FileTextOutlined, MenuOutlined, ShopOutlined, ShoppingCartOutlined,
  ShoppingOutlined, TableOutlined, WalletOutlined,
} from "@ant-design/icons";
import { useLocale, useTranslations } from "next-intl";
import { Link } from "@/i18n/routing";
import { useCan } from "@/components/auth/AuthProvider";
import { useCurrency } from "@/components/common/CurrencyProvider";
import { C } from "@/lib/theme";
import { imageUrl } from "@/lib/image";
import "./restaurant-home.css";

// Same visual language as the original dashboard (Dashboard.jsx/dashboard.css):
// white cards, an icon in a coloured badge, original blue/navy theme tokens.
function Stat({ icon, title, value, color, soft }) {
  return (
    <div className="rest-home__stat" style={{ "--c": color, "--c-soft": soft }}>
      <span className="rest-home__stat-icon">{icon}</span>
      <span className="rest-home__stat-body">
        <span className="rest-home__stat-title">{title}</span>
        <span className="rest-home__stat-value"><bdi>{value}</bdi></span>
      </span>
    </div>
  );
}

export default function RestaurantHome({ data }) {
  const t = useTranslations("RestaurantHome");
  const locale = useLocale();
  const can = useCan();
  const { amount: money } = useCurrency();
  const nm = (x) => (locale === "ar" ? x?.arName : x?.enName) || x?.arName || "";
  const bg = data.theme?.bgImage;
  const actions = [
    can("sales.pos") && { href: "/pos", label: t("Cashier"), icon: <DesktopOutlined />, color: C.primary },
    can("sales.pos") && { href: "/pos", label: t("OpenTables"), icon: <TableOutlined />, color: C.infoText, badge: data.alerts.openTables },
    can("restaurant.view") && { href: "/restaurant", label: t("Menu"), icon: <MenuOutlined />, color: C.purple },
  ].filter(Boolean);
  const stats = data.today ? [
    { icon: <ShoppingCartOutlined />, title: t("TodaySales"), value: money(data.today.sales), color: C.infoText, soft: C.infoSoft },
    { icon: <FileTextOutlined />, title: t("TodayOrders"), value: data.today.orders, color: C.purple, soft: C.purpleSoft },
    { icon: <BarChartOutlined />, title: t("AverageBill"), value: money(data.today.average), color: C.accent, soft: C.warningSoft },
    { icon: <TableOutlined />, title: t("OpenTables"), value: data.alerts.openTables, color: C.primary, soft: C.primarySoft },
    { icon: <WalletOutlined />, title: t("OpenValue"), value: money(data.today.openValue || 0), color: C.successText, soft: C.successSoft },
    { icon: <ClockCircleOutlined />, title: t("PendingOnline"), value: data.today.pending || 0, color: C.warningText, soft: C.warningSoft },
    { icon: <CloseCircleOutlined />, title: t("Cancelled"), value: data.today.cancelled || 0, color: C.dangerText, soft: C.dangerSoft },
    { icon: <DollarOutlined />, title: t("ExpectedCash"), value: data.shift?.expectedCash != null ? money(data.shift.expectedCash) : "-", color: C.successText, soft: C.successSoft },
  ] : [];
  const typeMeta = {
    dinein: { icon: <TableOutlined />, color: C.primary, soft: C.primarySoft },
    takeaway: { icon: <ShoppingOutlined />, color: C.infoText, soft: C.infoSoft },
    delivery: { icon: <CarOutlined />, color: C.warningText, soft: C.warningSoft },
    app: { icon: <AppstoreOutlined />, color: C.purple, soft: C.purpleSoft },
    local: { icon: <ShopOutlined />, color: C.successText, soft: C.successSoft },
  };
  return (
    <div className="rest-home">
      <div className="rest-home__hero" style={bg ? { backgroundImage: `linear-gradient(rgba(38,41,85,.72),rgba(38,41,85,.72)),url(${imageUrl(bg)})` } : undefined}>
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
            <Link href={a.href} className="rest-home__action" style={{ "--c": a.color }}>
              <span className="rest-home__action-icon">{a.icon}</span>
              <span className="rest-home__action-label">{a.label}{a.badge ? ` (${a.badge})` : ""}</span>
            </Link>
          </Col>
        ))}
      </Row>
      {data.today && (
        <Row gutter={[10, 10]}>
          {stats.map((s) => (
            <Col key={s.title} xs={12} md={6}><Stat {...s} /></Col>
          ))}
          {["dinein", "takeaway", "delivery", "app", "local"].map((k) => { const x = data.today.byType[k] || { count: 0, amount: 0 }; return (
            <Col key={k} xs={12} md={6}><Stat {...typeMeta[k]} title={`${t(`type.${k}`)} (${x.count})`} value={money(x.amount || 0)} /></Col>); })}
        </Row>
      )}
    </div>
  );
}
