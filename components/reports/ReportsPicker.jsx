"use client";

import { Modal } from "antd";
import {
  FireOutlined,
  AppstoreOutlined,
  BarcodeOutlined,
  CalendarOutlined,
  LineChartOutlined,
  PieChartOutlined,
  PercentageOutlined,
  SafetyCertificateOutlined,
  ShoppingCartOutlined,
  TeamOutlined,
  ShoppingOutlined,
  SolutionOutlined,
} from "@ant-design/icons";
import { useTranslations } from "next-intl";
import { useStaffWords } from "@/components/technicians/useStaffT";
import { useRouter } from "@/i18n/routing";
import {
  useCan,
  useModule,
  useModuleSettings,
} from "@/components/auth/AuthProvider";
import { C } from "@/lib/theme";
import { isRestaurantOnly, RESTAURANT_REPORT_KEYS } from "@/lib/restaurant-mode";
import { useCurrentUser } from "@/components/auth/AuthProvider";
import "@/components/invoices/invoices.css";

// التقارير: الرابط + الأيقونة + اللون + الصلاحية
export const REPORTS = [
  {
    key: "profit",
    href: "/reports/profit",
    Icon: LineChartOutlined,
    color: C.successText,
    permission: "reports.profit",
  },
  // أرباح الفواتير التفصيلي: كل فاتورة وربحها (نفس صلاحية تقرير الأرباح)
  {
    key: "invoiceProfit",
    href: "/reports/invoice-profit",
    Icon: LineChartOutlined,
    color: C.successText,
    permission: "reports.profit",
  },
  {
    key: "daily",
    href: "/reports/daily",
    Icon: CalendarOutlined,
    color: C.warningText,
    permission: "reports.daily",
  },
  {
    key: "sales",
    href: "/reports/sales",
    Icon: ShoppingCartOutlined,
    color: C.primary,
    permission: "reports.sales",
  },
  {
    key: "purchases",
    href: "/reports/purchases",
    Icon: ShoppingOutlined,
    color: C.infoText,
    permission: "reports.purchases",
  },
  {
    key: "vat",
    href: "/reports/vat",
    Icon: PercentageOutlined,
    color: C.purple,
    permission: "reports.vat",
  },
  // الأرقام التسلسلية (وحدة serials)
  {
    key: "warranties",
    href: "/reports/warranties",
    Icon: SafetyCertificateOutlined,
    color: C.warningText,
    permission: "serials.warranties",
  },
  // المقاسات والألوان (وحدة variants): المبيعات والرصيد بالموديل
  {
    key: "models",
    href: "/reports/models",
    Icon: AppstoreOutlined,
    color: C.accent,
    permission: "reports.sales",
    module: "variants",
  },
  // التبغ (وحدة restaurant): أصناف التبغ ورسوم التبغ (بيظهر لو رسوم التبغ مفعّلة)
  {
    key: "tobacco",
    href: "/reports/tobacco",
    Icon: FireOutlined,
    color: C.warningText,
    permission: "reports.sales",
    module: "restaurant",
    setting: "tobacco",
  },
  // عمولات الفنيين (وحدة technicians)
  {
    key: "commissions",
    href: "/reports/commissions",
    Icon: TeamOutlined,
    color: C.purple,
    permission: "technicians.commissions",
  },
  // مبيعات الأصناف: الكميات المباعة والمرتجعة لكل صنف
  {
    key: "items",
    href: "/reports/items",
    Icon: BarcodeOutlined,
    color: C.accent,
    permission: "reports.itemSales",
  },
  // عمولات المناديب (وحدة salesReps - الصلاحية بتتقفل مع الوحدة)
  {
    key: "salesReps",
    href: "/reports/sales-reps",
    Icon: SolutionOutlined,
    color: C.info,
    permission: "salesReps.commissions",
  },
];

const REAL_ESTATE_HIDDEN = ["profit", "daily", "sales", "purchases", "vat"];

export function useVisibleReports() {
  const can = useCan();
  const variantsOn = useModule("variants");
  const restaurantOn = useModule("restaurant");
  // تأجير العقارات: تقاريره في «تقارير الإيجار»، والربح والضريبة لينكات في مجموعته
  // (فنافذة التقارير بتفضى وزرارها بيختفي)
  const realEstateOn = useModule("realEstate");
  const modules = { variants: variantsOn, restaurant: restaurantOn };
  const settings = useModuleSettings();
  const restaurantOnly = isRestaurantOnly(useCurrentUser()?.modules);
  return REPORTS.filter(
    (r) =>
      can(r.permission) &&
      (!r.module || modules[r.module]) &&
      (!r.setting || settings[r.setting]) &&
      !(realEstateOn && REAL_ESTATE_HIDDEN.includes(r.key)) &&
      !(restaurantOnly && !RESTAURANT_REPORT_KEYS.includes(r.key)),
  );
}

// نافذة اختيار التقرير (نفس شكل نافذة الفواتير)
export default function ReportsPicker({ open, onClose }) {
  const t = useTranslations("Reports");
  // اسم مقدم الخدمة (عمولات الفنيين / العاملات / الحلاقين)
  const staff = useStaffWords();
  const router = useRouter();
  const reports = useVisibleReports();

  const go = (href) => {
    onClose();
    router.push(href);
  };

  return (
    <Modal
      open={open}
      onCancel={onClose}
      footer={null}
      width={760}
      centered
      destroyOnHidden
      title={
        <span>
          <PieChartOutlined style={{ marginInlineEnd: 8 }} />
          {t("ChooseReport")}
        </span>
      }
    >
      <div className="invoice-picker">
        {reports.map(({ key, href, Icon, color }) => (
          <button
            key={key}
            type="button"
            className="invoice-picker__item"
            style={{ "--accent": color }}
            onClick={() => go(href)}
          >
            <span className="invoice-picker__icon">
              <Icon />
            </span>
            <span className="invoice-picker__title">
              {t(`names.${key}`, staff)}
            </span>
            <span className="invoice-picker__hint">
              {t(`hints.${key}`, staff)}
            </span>
          </button>
        ))}
      </div>
    </Modal>
  );
}
