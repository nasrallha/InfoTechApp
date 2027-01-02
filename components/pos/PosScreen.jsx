"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Badge,
  Button,
  Empty,
  Modal,
  Popconfirm,
  Select,
  Space,
  Spin,
  Tag,
  Tooltip,
} from "antd";
import {
  AppstoreOutlined,
  ArrowRightOutlined,
  InboxOutlined,
  CalendarOutlined,
  AppstoreAddOutlined,
  ClearOutlined,
  DeleteOutlined,
  EditOutlined,
  FullscreenOutlined,
  HistoryOutlined,
  LockOutlined,
  LogoutOutlined,
  SwapOutlined,
  MinusOutlined,
  PauseCircleOutlined,
  PictureOutlined,
  PlayCircleOutlined,
  PlusOutlined,
  ShoppingCartOutlined,
  TagOutlined,
  GiftOutlined,
  RollbackOutlined,
  SaveOutlined,
  SettingOutlined,
  UnorderedListOutlined,
  WalletOutlined,
} from "@ant-design/icons";
import { useLocale, useTranslations } from "next-intl";
import { Link, useRouter } from "@/i18n/routing";
import { calcInvoice, round } from "@/lib/invoice-calc";
import { applyPromotions } from "@/lib/promotions";
import { imageUrl } from "@/lib/image";
import { formatDocNo, saleDocNo } from "@/lib/doc-number";
import { formatDateTime } from "@/lib/dates";
import {
  browseSaleProductsAction,
  createSaleAction,
  getSaleAction,
  searchSaleProductsAction,
} from "@/actions/sale.actions";
import NextDocNo from "@/components/common/NextDocNo";
import { message } from "@/components/common/feedback";
import { addBatchPick, useExpiryWarning } from "@/components/batches/expiryWarning";
import { showActionError, actionErrorText } from "@/components/common/actionError";
import { useSaveKey } from "@/components/common/useSaveKey";
import { useCurrency } from "@/components/common/CurrencyProvider";
import { useCan } from "@/components/auth/AuthProvider";
import ProductPicker from "@/components/purchases/ProductPicker";
import usePosZoom from "./usePosZoom";
import useGiftCodeCheck from "@/components/rewards/useGiftCodeCheck";
import DiscountInput from "@/components/purchases/DiscountInput";
import PrintDocument from "@/components/printing/PrintDocument";
import { agentPrinter, useDevicePrint } from "@/components/printing/DevicePrintProvider";
import { shouldOpenDrawer } from "@/lib/cash-drawer";
import { androidPrintOn, openDrawerViaRawbt } from "@/lib/android-print";
import { openDrawerAction } from "@/actions/print-agent.actions";
import { bookingLines, lineFromProduct } from "@/components/sales/SaleForm";
import { useModule, useModuleSettings, useNoBarcode } from "@/components/auth/AuthProvider";
import InvoiceA4 from "@/components/printing/invoice/InvoiceA4";
import LineSerials, {
  serialInLines,
  serialsShort,
} from "@/components/serials/LineSerials";
import SaleDocument from "@/components/sales/SaleDocument";
import {
  CashMovementModal,
  CloseShiftModal,
  OpenShiftModal,
} from "@/components/sales/ShiftModals";
import PayModal from "./PayModal";
import { useCustomerDisplay } from "./useCustomerDisplay";
import { useScrollToLine } from "@/components/common/useScrollToLine";
import ScanPay from "./ScanPay";
import PosFreeLine from "./PosFreeLine";
import { cashierMethods } from "@/lib/pos-payments";
import QuickItemsEditor from "./QuickItemsEditor";
import { isFreeLine } from "@/lib/free-line";
import {
  editLines,
  isEditableOrder,
  isLaundryLine,
  orderLines,
  useLaundryPos,
} from "@/components/laundry/useLaundryPos";
import { laundryCheckoutAction } from "@/actions/laundry-order.actions";
import {
  isFeeLine,
  isRestaurantLine,
  useRestaurantPos,
} from "@/components/restaurant/useRestaurantPos";
import { restaurantCheckoutAction } from "@/actions/restaurant-pos.actions";
import {
  RewardsButton,
  RewardsModal,
  RewardsSummary,
  useSaleRewards,
} from "@/components/rewards/useSaleRewards";
import { leaveDrawerAction } from "@/actions/shift.actions";
import LaundryReturnModal from "@/components/laundry/LaundryReturnModal";
import "@/components/purchases/purchases.css";
import "./pos.css";
import QuickAddParty from "@/components/parties/QuickAddParty";
import PreviewBeforeSave from "@/components/printing/PreviewBeforeSave";
import { previewItems, previewPayments, previewTotals } from "@/lib/preview-doc";
import { useOffline } from "@/components/offline/useOffline";
import OfflineBar from "@/components/offline/OfflineBar";
import { offlineStockViolations } from "@/lib/offline-queue";
import CustomerB2BAlert from "@/components/zatca/CustomerB2BAlert";
import ScanSafeNumber from "@/components/common/ScanSafeNumber";
import { lineQtyProblem, qtyProblemKey } from "@/lib/unit-qty";
import { LoyaltyHint, useLoyalty } from "@/components/promotions/useLoyalty";
import PosSalesModal from "./PosSalesModal";
import SizePickerModal from "@/components/products/SizePickerModal";
import { ColorDot } from "@/components/products/VariantsFields";
import LineConversion from "@/components/common/LineConversion";
import PosBookingsModal, {
  CustomerBookingHint,
} from "@/components/bookings/PosBookingsModal";
import StaffSelect, {
  useStaffOnPos,
} from "@/components/technicians/StaffSelect";
import { C } from "@/lib/theme";
import { useStockElsewhere } from "@/components/common/useStockElsewhere";
import { planLinePrice } from "@/lib/meal-plans";
import usePosPlans from "@/components/meal-plans/usePosPlans";
import SellPlanModal from "@/components/meal-plans/SellPlanModal";
import PlanUsageReceipt from "@/components/meal-plans/PlanUsageReceipt";
import {
  planCheckoutAction,
  usagePrintAction,
} from "@/actions/meal-plan.actions";

const PAGE_SIZE = 60;

// الفواتير المعلّقة: تُحفظ في المتصفح (لكل مستخدم)
const heldKey = (userId) => `pos-held-${userId}`;
const readHeld = (userId) => {
  try {
    return JSON.parse(localStorage.getItem(heldKey(userId)) || "[]");
  } catch {
    return [];
  }
};
const writeHeld = (userId, list) => {
  try {
    localStorage.setItem(heldKey(userId), JSON.stringify(list));
  } catch {
    /* المتصفح لا يسمح بالتخزين: التعليق يعمل في الجلسة الحالية فقط */
  }
};

// ============================================================
// شاشة الكاشير (POS)
// - بالماسح أو البحث، أو من الأقسام: الرئيسي ← الفرعي ← الأصناف بالصور
// - الصنف بأكثر من وحدة (حبة / شدة / كرتونة): نختار الوحدة بسعرها
// - تعليق الفاتورة واسترجاعها، خصم (بصلاحية)، دفع سريع بالباقي للعميل
// - لازم وردية مفتوحة، والإيصال يُطبع تلقائياً بعد الدفع
// ============================================================
// الكمية المطلوبة من صنف في السطور كلها (بالوحدة الأساسية) + اللي هيتضاف
const neededBase = (lines, product, unitId, addQty) => {
  const f = (units, uid) => units?.find((u) => u.unit.id === uid)?.factor ?? 1;
  return (
    lines
      .filter((l) => l.productId === product.id)
      .reduce((s, l) => s + Number(l.qty || 0) * f(l.units, l.unitId), 0) +
    addQty * f(product.units, unitId)
  );
};

export default function PosScreen({
  user,
  branch,
  shift: initialShift,
  categories = [],
  customers: customersProp = [],
  methods: allMethods = [],
  creditMethod = null,
  perms = {},
  promotions = [],
  company,
  printSettings,
  // فاتورة من حجز (الخدمات بمقدم الخدمة + العميل)
  booking = null,
  // المغسلة (وحدة laundry): القطع والخدمات والإضافات + طلبات محمّلة للفوترة
  laundry = null,
  laundryOrders = [],
  // طلب للتعديل (?editOrder=id من شاشة الطلبات)
  laundryEdit = null,
  // المطعم (وحدة restaurant): المنيو بأحجامه وإضافاته والتطبيقات والسائقين والرسوم
  restaurant = null,
  // عرض الأصناف بالأقسام (false ← وضع الباركود: السلة بالعرض كله) + الأصناف السريعة
  showCatalog = true,
  quickItems = [],
  customerDisplay = null,
}) {
  const router = useRouter();
  const locale = useLocale();
  const t = useTranslations("Pos");
  const tZ = useTranslations("Zatca");
  const tS = useTranslations("Sales");
  const tB = useTranslations("Bookings");
  // رصيد فرعك مش كفاية ← تنبيه بالفروع اللي فيها الصنف
  const stockElsewhere = useStockElsewhere();
  // الشاشات الصغيرة: زوم أوتوماتيك (زي زوم المتصفح) عشان كل الأزرار تبان
  usePosZoom();
  const tAlerts = useTranslations("Alerts");
  const tSerial = useTranslations("Serials");
  const warnExpiry = useExpiryWarning();
  const tButtons = useTranslations("Buttons");
  const tOff = useTranslations("Offline");
  const tL = useTranslations("Laundry");
  const tR = useTranslations("RestaurantPos");
  const tMp = useTranslations("MealPlans");
  const tRw = useTranslations("Rewards");
  const { amount: money, decimals, symbol } = useCurrency();
  // بصمة الحفظ: الضغط على حفظ مرتين (أو بعد ما الرد يضيع) مايكررش المستند
  const saveKey = useSaveKey();
  const nameOf = (x) => (x ? (locale === "ar" ? x.arName : x.enName) : "");

  // الكاشير (كل الأنشطة): التحويل البنكي مش بيظهر خالص، لا أزرار ولا دفع متعدد
  const methods = cashierMethods(allMethods);
  const [shift, setShift] = useState(initialShift);
  // الأوفلاين: لقطة آخر اتصال + طابور عمليات الجهاز (بيع ما يقفش)
  const offline = useOffline({ user, branch, shift });
  const [closingShift, setClosingShift] = useState(false);
  // الخروج من الدرج المنضم له ← نافذة الدرج تظهر تاني
  const leaveDrawer = async () => {
    const res = await leaveDrawerAction();
    if (!res.success) return showActionError(res, tAlerts, locale);
    setShift(null);
  };
  const [drawerOpen, setDrawerOpen] = useState(false);
  const can = useCan();
  const canDrawer = can("shifts.cashMovement");
  // فتح الدرج يدوي (بيتسجل) + فتحه بعد إيصال البيع حسب إعداد الجهاز
  const canOpenDrawer = can("sales.openDrawer");
  const device = useDevicePrint();

  // ---------- السلة ----------
  const [items, setItems] = useState(() =>
    booking
      ? bookingLines(booking)
      : laundryOrders.length
        ? orderLines(laundryOrders, laundry)
        : isEditableOrder(laundryEdit)
          ? editLines(laundryEdit, laundry)
          : [],
  );
  const [lastKey, setLastKey] = useState(null);
  // نزول سلة الكاشير لآخر صنف اتضاف (أو اللي كميته زادت) في كل الأنشطة
  const cartScroll = useScrollToLine();
  const markLastKey = useCallback(
    (key) => {
      setLastKey(key);
      if (key) cartScroll.scrollToLine(key);
    },
    [cartScroll],
  );
  const [customerId, setCustomerId] = useState(
    booking?.customerId ??
      laundryOrders[0]?.customerId ??
      (isEditableOrder(laundryEdit) ? laundryEdit.customerId : null),
  );
  // الحجز اللي الفاتورة دي بتاعته (بيتمسح بعد الحفظ أو تفريغ السلة)
  const [bookingId, setBookingId] = useState(booking?.id ?? null);
  const [bookingNo, setBookingNo] = useState(booking?.number ?? null);
  // البحث عن حجز وتحويله لفاتورة من الكاشير نفسه (F6)
  const bookingsOn = useModule("bookings");
  const [bookingsOpen, setBookingsOpen] = useState(false);
  // فواتير سابقة: عرض وإعادة طباعة (في كل الأنشطة) - F7
  const [salesOpen, setSalesOpen] = useState(false);
  // مقدم الخدمة (العاملة / الحلاق): الافتراضي للأصناف الجديدة، ويتغير لكل سطر
  const staffOn = useStaffOnPos();
  const [staffId, setStaffId] = useState(booking?.technicianId ?? null);
  // الإضافة السريعة: الجديد بيظهر في القائمة على طول (قبل ما الصفحة تتحدث)
  const [addedParties, setAddedParties] = useState([]);
  const customers = useMemo(() => {
    const ids = new Set(customersProp.map((x) => x.id));
    const temp = offline.customers.filter((x) => x.offlineTemp && !ids.has(x.id));
    return [...customersProp, ...addedParties.filter((x) => !ids.has(x.id)), ...temp];
  }, [customersProp, addedParties, offline.customers]);
  const [discount, setDiscount] = useState({ type: "amount", value: 0 });
  const [discountOpen, setDiscountOpen] = useState(false);
  const [payOpen, setPayOpen] = useState(false);
  const [paying, setPaying] = useState(false);
  // الأصناف السريعة: الكاشير بيعدّلها من الشاشة نفسها (زرار ✎ جنب العنوان)
  const [quick, setQuick] = useState(quickItems);
  const [quickEdit, setQuickEdit] = useState(false);
  const [unitPick, setUnitPick] = useState(null);
  // المقاسات (وحدة variants): رقم الموديل اللي شبكة مقاساته مفتوحة
  const [sizePick, setSizePick] = useState(null);
  // السطر اللي نافذة أرقامه التسلسلية مفتوحة (بتتفتح أول ما الصنف المتتبع يتضاف)
  const [serialKey, setSerialKey] = useState(null);
  const serialsOn = useModule("serials");
  const { serialRequired = false } = useModuleSettings();
  const [held, setHeld] = useState([]);
  const [heldOpen, setHeldOpen] = useState(false);
  const [receipt, setReceipt] = useState(null);
  // مقاس طباعة الفاتورة: الافتراضي من إعدادات الطباعة، ويتغير لفاتورة واحدة من نافذة الدفع
  // (الكاشير 80mm / 58mm أو A4 للشركات)
  const defaultPaper = printSettings?.paperSize ?? "80mm";
  const thermalPaper = defaultPaper === "A4" ? "80mm" : defaultPaper;
  const [payPaper, setPayPaper] = useState(defaultPaper);
  const [receiptPaper, setReceiptPaper] = useState(defaultPaper);
  // طرق دفع البيع الجديد (فتح الدرج) - إعادة الطباعة: null
  const [receiptDrawer, setReceiptDrawer] = useState(null);
  // الأنشطة اللي من غير باركود: نص السلة الفاضية من غير «امسح الباركود»
  const noBarcode = useNoBarcode();
  const [lastSale, setLastSale] = useState(null);
  // المغسلة: مرتجع فاتورة من نفس الشاشة
  const [returnOpen, setReturnOpen] = useState(false);
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => setHeld(readHeld(user.id)), [user.id]);

  // وضع المغسلة: الكاشير بيبقى شاشة المغسلة (القطع، الطلبات، الجوال)
  const lp = useLaundryPos({
    hiddenIds: quick.map((x) => x.id),
    laundry,
    initialOrders: laundryOrders,
    editOrder: laundryEdit,
    items,
    setItems,
    setCustomerId,
    setLastKey: markLastKey,
    printSettings,
    methods,
    customers,
  });

  // وضع المطعم: نوع الطلب والمنيو والرسوم (كله على وردية الكاشير)
  const rp = useRestaurantPos({
    hiddenIds: quick.map((x) => x.id),
    restaurant,
    items,
    setItems,
    setLastKey: markLastKey,
    customerId,
    setCustomerId,
    customers,
    shift,
    printSettings,
    categories,
    // عميل جديد من رأس سلة المطعم
    onCustomerCreated: (c) => setAddedParties((prev) => [...prev, c]),
    canChangePrice: Boolean(perms.changePrice),
    // طلب مدفوع: إعادة طباعة فاتورته من نافذة الطلبات
    reprintSale: async (saleId) => {
      const full = await getSaleAction(saleId);
      if (!full.success || !full.data)
        return showActionError(full, tAlerts, locale);
      if (!printSettings) return message.warning(tR("NoPrintSettings"));
      printSale(full.data);
    },
  });

  // الأكل الصحي (وحدة mealPlans): رصيد باقات العميل + «من الباقة» على السطور
  const plansOn = useModule("mealPlans");
  const pp = usePosPlans({
    on: plansOn && !lp.on,
    customerId,
    items,
    // المطعم: الضغط على بند الباقة ← المنيو يعرض أصنافه، واللي يتضاف منه «من الباقة»
    onPickBucket: rp.on ? rp.setPlanPick : undefined,
    activeBucketId: rp.planPick?.id ?? null,
  });
  const [sellPlanOpen, setSellPlanOpen] = useState(false);
  // السطر من الباقة ↔ عادي (من الباقة: الوجبة على الباقة والفرق بس يتدفع)
  const togglePlan = (l) => updateLine(l.key, { plan: !l.plan });

  // الفاتورة: المطعم على طابعة الكاشير عن طريق وسيط الطباعة (من غير نافذة)،
  // ولو مفيش وسيط / طابعة: نافذة الطباعة زي الأول
  // newSale: بيع لسه متسجل ← الدرج بيفتح حسب إعداد الجهاز (إعادة الطباعة: لأ)
  const printSale = (doc, paper = defaultPaper, { newSale = false } = {}) => {
    const pays = newSale
      ? (doc.payments ?? []).map((p) => ({ type: p.paymentMethod?.type, amount: Number(p.amount) }))
      : null;
    setReceiptPaper(paper);
    setReceiptDrawer(pays);
    if (!rp.on || paper === "A4") return setReceipt(doc);
    const viaAgent = rp.printReceipt({
      openDrawer: shouldOpenDrawer(device.drawerMode, pays),
      title: `${tR("Invoice")} ${doc.number ?? ""}`.trim(),
      render: (paper) => (
        <>
          <SaleDocument
            settings={{ ...printSettings, paperSize: paper }}
            company={company}
            doc={doc}
            kind="sale"
          />
          {/* إيصال الاستهلاك من الباقة تحت الفاتورة في نفس الورقة */}
          {doc.planUsage && (
            <PlanUsageReceipt usage={doc.planUsage} paperSize={paper} settings={printSettings} attached />
          )}
        </>
      ),
      fallback: () => setReceipt(doc),
    });
    // الفاتورة راحت للوسيط ← تذاكر المطبخ على طول (من غير ما تستنى نافذة الطباعة)
    if (viaAgent) rp.flushTicket();
  };

  // إيصال الاستهلاك لوحده (الطلب كله من الباقة: مفيش فاتورة)
  const printUsage = (usage, paper = defaultPaper) => {
    const doc = { planOnly: true, planUsage: usage };
    setReceiptPaper(paper);
    setReceiptDrawer(null);
    if (!rp.on || paper === "A4") return setReceipt(doc);
    const viaAgent = rp.printReceipt({
      openDrawer: false,
      title: formatDocNo("planUsage", usage.number, usage.docCode),
      render: (p) => <PlanUsageReceipt usage={usage} paperSize={p} settings={printSettings} />,
      fallback: () => setReceipt(doc),
    });
    if (viaAgent) rp.flushTicket();
  };

  // عروض الولاء للعميل (كل كام مرة ← مرة مجانية)
  const loyalty = useLoyalty(customerId, promotions);
  // الكوبون والكاش باك (وحدات coupons / cashback) - كروت الهدايا في نافذة الدفع
  const rewards = useSaleRewards(customerId);
  // كود كرت هدية اتمسح في بحث الأصناف: رسالة بدل إضافة صنف
  const giftCodeCheck = useGiftCodeCheck(rewards.giftOn);
  const rewardArgs = rewards.calcArgs;

  // العروض الشغالة بتنزل لوحدها (نفس حساب السيرفر)
  // الأكل الصحي: السطر المصروف من الباقة سعره صفر (المطعم: فرق الحجم والإضافات بس)
  const pricedItems = useMemo(
    () =>
      items.map((l) =>
        l.plan
          ? { ...l, price: planLinePrice(l), listPrice: planLinePrice(l), discountValue: 0 }
          : l,
      ),
    [items],
  );
  const {
    lines,
    totals,
    invoicePromo,
    loyaltyInfo,
    cashbackMax,
    rewardBase,
  } = useMemo(() => {
    const applied = applyPromotions({
      // المطعم: سطور الرسوم (الخدمة / التوصيل / التبغ) محسوبة مع السلة
      items: rp.feeLines.length ? [...pricedItems, ...rp.feeLines] : pricedItems,
      promos: promotions,
      discountType: discount.type,
      discountValue: discount.value,
      decimals,
      loyalty,
    });
    const args = {
      items: applied.items,
      taxMode: "exclusive",
      discountType: applied.discountType,
      discountValue: applied.discountValue,
      decimals,
    };
    const plain = calcInvoice(args);
    // الكوبون والكاش باك (نفس حساب السيرفر): الأساس = الفاتورة قبل خصمها
    const base = round(plain.totals.subtotal - plain.totals.itemsDiscount, decimals);
    // أقصى كاش باك ينفع يتصرف في الفاتورة دي (الرصيد والنسبة)
    const max =
      rewards.available > 0
        ? calcInvoice({ ...args, ...rewardArgs(base, rewards.available) }).totals
            .cashbackDiscount
        : 0;
    return {
      ...calcInvoice({ ...args, ...rewardArgs(base) }),
      invoicePromo: applied.invoicePromo,
      loyaltyInfo: applied.loyaltyInfo,
      cashbackMax: max,
      rewardBase: base,
    };
  }, [
    pricedItems,
    rp.feeLines,
    discount,
    decimals,
    promotions,
    loyalty,
    rewards.available,
    rewardArgs,
  ]);
  // شاشة العميل الخلفية الصغيرة: الإجمالي الحالي فقط (0.00 والسلة فاضية/بعد البيع)
  useCustomerDisplay(customerDisplay, totals.total);
  const count = items.reduce((s, l) => s + Number(l.qty || 0), 0);
  // الطلب كله من الباقة (مفيش حاجة تتدفع): زرار «صرف من الباقة» بدل طرق الدفع
  const consumeOnly = pp.hasPlanLines && !(totals.total > 0);

  const focusSearch = () =>
    setTimeout(() => document.querySelector(".pos-search input")?.focus(), 30);

  // serial: الرقم التسلسلي اللي اتمسح (القطعة بتتضاف برقمها من غير نافذة)
  // batch: الدفعة اللي اتمسحت (باركود GS1)
  const addLine = useCallback(
    (product, unitId, qty = 1, serial = null, batch = null) => {
      const tracked = serialsOn && product.serialCount > 0;
      if (serial && serialInLines(items, product.id, serial.serial)) {
        message.warning(tSerial("DuplicateInList"));
        return;
      }
      stockElsewhere.check(product, neededBase(items, product, unitId, qty));
      // تتبع الصلاحية: تنبيه المنتهي / القريب من الانتهاء
      warnExpiry(product, batch);
      setItems((prev) => {
        const found = prev.find(
          (l) => l.productId === product.id && l.unitId === unitId,
        );
        if (found) {
          markLastKey(found.key);
          if (tracked && !serial) setSerialKey(found.key);
          return prev.map((l) =>
            l === found
              ? {
                  ...l,
                  qty: round(l.qty + qty, 3),
                  ...(serial
                    ? { serials: [...(l.serials ?? []), serial] }
                    : {}),
                  ...(batch
                    ? { batchIds: addBatchPick(l.batchIds, batch, qty) }
                    : {}),
                }
              : l,
          );
        }
        const line = lineFromProduct(product, unitId, qty);
        if (serial) line.serials = [serial];
        if (batch) line.batchIds = addBatchPick([], batch, qty);
        if (staffOn && staffId) line.job = { technicianId: staffId };
        markLastKey(line.key);
        if (tracked && !serial) setSerialKey(line.key);
        return [...prev, line];
      });
    },
    [serialsOn, items, tSerial, staffOn, staffId, stockElsewhere, warnExpiry, markLastKey],
  );

  // من الماسح/البحث: الوحدة معروفة (باركودها) أو الأولى
  // باركود الميزان: options.qty = الوزن من الباركود
  const addFromPicker = (product, unitId, options) =>
    product.sizePick
      ? setSizePick(product.sizePick)
      : addLine(
          product,
          unitId ?? product.exactUnitId ?? product.units[0].unit.id,
          options?.qty > 0 ? options.qty : 1,
          options?.serial ?? null,
          options?.batch ?? null,
        );

  // الأصناف السريعة حسب الشاشة: المطعم (من المنيو بأحجامه وإضافاته) / المغسلة (القطعة وخدماتها)
  // اللي مش في المنيو / القطع بيستخبى
  const quickShown = rp.on
    ? quick.filter((p) => rp.hasProduct(p.id))
    : lp.on
      ? quick.filter((p) => lp.hasProduct(p.id))
      : quick;
  const pickQuick = (p) =>
    rp.on
      ? rp.pickProduct(p.id)
      : lp.on
        ? lp.pickProduct(p.id)
        : addFromTile(p);
  const quickPriceOf = rp.on
    ? (p) => rp.quickPrice(p.id)
    : lp.on
      ? (p) => lp.quickPrice(p.id)
      : undefined;

  // البند الحر: سطر جديد دايماً (بوصفه وسعره) على صنف البند الحر الداخلي
  const addFreeLine = (product, { name, price, qty }) => {
    const line = {
      ...lineFromProduct(product, product.units[0].unit.id, qty, price),
      arName: name || product.arName,
      enName: name || product.enName,
    };
    markLastKey(line.key);
    setItems((prev) => [...prev, line]);
    focusSearch();
  };

  // من كارت الصنف: لو له أكثر من وحدة نسأل عن الوحدة
  const addFromTile = (product) => {
    if (product.sizePick) return setSizePick(product.sizePick);
    if (product.units.length > 1) return setUnitPick(product);
    addLine(product, product.units[0].unit.id);
  };

  const factorOfLine = (l) =>
    l.units.find((u) => u.unit.id === l.unitId)?.factor ?? 1;
  // بحث الأصناف: أونلاين من السيرفر، أوفلاين من لقطة الجهاز برصيدها المحلي
  const searchProducts = async (q) => {
    if (!offline.online) return { success: true, data: offline.search(q) };
    try {
      return await searchSaleProductsAction(q);
    } catch {
      return { success: true, data: offline.search(q) };
    }
  };
  const updateLine = (key, patch) =>
    setItems((prev) =>
      prev.map((l) => (l.key === key ? { ...l, ...patch } : l)),
    );
  const removeLine = (key) =>
    setItems((prev) => prev.filter((l) => l.key !== key));
  const changeUnit = (line, unitId) => {
    const unit = line.units.find((u) => u.unit.id === unitId);
    updateLine(line.key, { unitId, price: unit.price, listPrice: unit.price });
  };

  const clearCart = () => {
    setItems([]);
    stockElsewhere.reset();
    setBookingId(null);
    setBookingNo(null);
    setCustomerId(null);
    setDiscount({ type: "amount", value: 0 });
    setLastKey(null);
    lp.reset();
    rp.reset();
    rewards.reset();
    focusSearch();
  };

  // ---------- الحجز ← السلة ----------
  const pickBooking = (b) => {
    setItems(bookingLines(b));
    setCustomerId(b.customerId ?? null);
    setBookingId(b.id);
    setBookingNo(b.number);
    if (b.technicianId) setStaffId(b.technicianId);
    setDiscount({ type: "amount", value: 0 });
    setLastKey(null);
    setBookingsOpen(false);
    message.success(tB("PosLoaded", { number: `BK-${b.number}` }));
    focusSearch();
  };

  // ---------- التعليق ----------
  const hold = () => {
    if (!items.length) return;
    const entry = {
      id: Date.now(),
      at: new Date().toISOString(),
      customerId,
      discount,
      items,
      total: totals.total,
      // الحجز يفضل مربوط بعد الاسترجاع
      bookingId,
      bookingNo,
    };
    const next = [entry, ...held].slice(0, 30);
    setHeld(next);
    writeHeld(user.id, next);
    message.success(t("Held"));
    clearCart();
  };
  const restore = (entry) => {
    if (items.length) return message.warning(t("FinishCurrentFirst"));
    setItems(entry.items);
    setCustomerId(entry.customerId ?? null);
    setDiscount(entry.discount ?? { type: "amount", value: 0 });
    setBookingId(entry.bookingId ?? null);
    setBookingNo(entry.bookingNo ?? null);
    const next = held.filter((h) => h.id !== entry.id);
    setHeld(next);
    writeHeld(user.id, next);
    setHeldOpen(false);
    markLastKey(entry.items[entry.items.length - 1]?.key ?? null);
  };
  const dropHeld = (entry) => {
    const next = held.filter((h) => h.id !== entry.id);
    setHeld(next);
    writeHeld(user.id, next);
  };

  // ---------- الدفع ----------
  // معاينة الفاتورة قبل الدفع والحفظ (من غير مدفوعات لسه)
  const buildPreview = (ctx) => {
    if (!items.length) return null;
    const cust = customers.find((c) => c.id === customerId);
    return {
      preview: true,
      type: "sale",
      number: ctx.number,
      docCode: ctx.docCode,
      date: new Date().toISOString(),
      branch: ctx.branch,
      createdBy: ctx.user,
      customer: cust ? { phone: cust.phone } : null,
      customerArName: cust?.arName ?? null,
      customerEnName: cust?.enName ?? null,
      customerTaxNo: cust?.taxNo ?? null,
      items: previewItems(lines),
      ...previewTotals(totals),
      payments: [],
      remainingAmount: 0,
      changeAmount: 0,
      tenderedAmount: 0,
      zatcaDocument: null,
    };
  };

  // فحوصات قبل الدفع (نافذة الدفع والدفع المباشر): true = جاهز
  const readyToPay = () => {
    if (!items.length) return false;
    if (!shift) {
      message.warning(t("OpenShiftFirst"));
      return false;
    }
    // الأكل الصحي: الصرف من الباقة لازم عميل
    if (pp.hasPlanLines && !customerId) {
      message.warning(tAlerts("MealPlanCustomerRequired"));
      return false;
    }
    // المغسلة: القطع الجديدة لازم لها جوال العميل
    const laundryErr = lp.on ? lp.customerError() : null;
    if (laundryErr) {
      message.warning(laundryErr);
      return false;
    }
    // المطعم: نوع الطلب وبياناته (التطبيق / رقم الطاولة)
    const restErr = rp.on ? rp.validate() : null;
    if (restErr) {
      message.warning(restErr);
      return false;
    }
    if (items.some((l) => !(l.qty > 0))) {
      message.warning(t("QtyRequired"));
      return false;
    }
    // الوحدة متقبلش كسور (حبة) والكمية فيها كسر
    const badQty = items.find((l) => lineQtyProblem(l));
    if (badQty) {
      message.warning(
        `${tAlerts(qtyProblemKey(lineQtyProblem(badQty)))}: ${nameOf(badQty)}`,
      );
      return false;
    }
    // الأرقام التسلسلية ناقصة (الإلزام مفعّل) ← نفتح نافذة أول سطر ناقص
    const short = items.find((l) =>
      serialsShort(l, factorOfLine(l), serialRequired),
    );
    if (short) {
      message.warning(tSerial("MissingForItem", { name: nameOf(short) }));
      setSerialKey(short.key);
      return false;
    }
    return true;
  };

  // الدفع المباشر (أزرار طرق الدفع): عميل المغسلة اللي له رصيد اشتراك ← نافذة الدفع
  const readyDirect = () => {
    if (lp.on && lp.walletBalance > 0) {
      openPay();
      return false;
    }
    return readyToPay();
  };

  // F8: نقدي بالإجمالي كله ← إتمام وطباعة على طول (من غير خانة المستلم)
  const cashNow = () => {
    if (paying || !shift) return;
    // صرف من الباقة أو طلبات المغسلة المحمّلة: نفس مسار F9
    if (consumeOnly || !items.length) return openPay();
    const cash = methods.find((m) => m.type === "cash" && !m.requiresReference);
    if (!cash) return openPay();
    if (!readyDirect()) return;
    pay({ payments: [{ paymentMethodId: cash.id, amount: totals.total }] });
  };

  const openPay = async () => {
    if (!readyToPay()) return;
    // الطلب كله من الباقة: صرف على طول
    if (consumeOnly) return pay({ payments: [], tendered: 0 });
    // المغسلة: العميل عنده رصيد اشتراك ← يتخصم تلقائي (والمكافأة خصم)
    if (lp.on) {
      const plan = await lp.prepareWallet({
        discountType: discount.type,
        discountValue: Number(discount.value) || 0,
      });
      // الرصيد مكفّي: الفاتورة على طول من غير نافذة الدفع
      if (plan && plan.cashDue <= 0)
        return pay({ payments: [], tendered: 0, useWallet: true });
      if (plan)
        message.info(
          tL("WalletCoversN", {
            paid: money(plan.walletPay),
            due: money(plan.cashDue),
          }),
        );
    }
    setPayOpen(true);
  };

  // المغسلة: القطع الجديدة طلب + الطلبات المحمّلة ← فاتورة واحدة
  // (السيرفر بيبني السطور والأسعار من الطلبات، والشاشة بتبعت الدفع)
  // وضع التعديل: التعديل يتحفظ الأول وبعدين الطلب يتفوتر
  const payLaundry = async ({ payments, tendered, useWallet }) => {
    if (lp.editing) {
      const saved = await lp.saveEdit();
      if (!saved.success) return saved;
    }
    return saveKey.send(laundryCheckoutAction, {
      ...lp.checkoutPayload(),
      discountType: discount.type,
      discountValue: Number(discount.value) || 0,
      payments,
      tenderedAmount: tendered || undefined,
      useWallet: useWallet ?? Boolean(lp.walletPlan),
    });
  };

  // بيع أوفلاين (الكاشير العادي): حد صلب على الرصيد المحلي،
  // حفظ في طابور الجهاز برقم مؤقت، وطباعة إيصال بالرقم المؤقت.
  // الرقم الرسمي والزكاة بعد المزامنة.
  const queueOfflineSale = async ({ payments, tendered }) => {
    const saleLines = items.filter((l) => !l.plan).map((l) => ({
      productId: l.productId,
      unitId: l.unitId,
      factor: factorOfLine(l),
      qty: Number(l.qty),
      price: Number(l.price) || 0,
      discountType: l.discountType,
      discountValue: Number(l.discountValue) || 0,
      serials: l.serials ?? [],
    }));
    const violations = offlineStockViolations(offline.products, saleLines);
    if (violations.length) {
      const x = violations[0];
      message.error(tOff("StockCap", { name: x.arName, available: x.available, wanted: x.wanted }));
      return false;
    }
    const tempId = await offline.nextTempId();
    const entry = await offline.queue("sale", {
      source: "pos",
      customerId,
      discountType: discount.type,
      discountValue: Number(discount.value) || 0,
      items: saleLines,
      payments,
      tenderedAmount: tendered || undefined,
    }, { tempId });
    message.success(tOff("Queued", { number: entry.tempNumber }));
    setPayOpen(false);
    if (printSettings) {
      const cust = customers.find((c) => c.id === customerId);
      printSale({
        preview: true,
        type: "sale",
        number: entry.tempNumber,
        docCode: null,
        date: new Date().toISOString(),
        branch,
        createdBy: user,
        customer: cust ? { phone: cust.phone } : null,
        customerArName: cust?.arName ?? null,
        customerEnName: cust?.enName ?? null,
        customerTaxNo: cust?.taxNo ?? null,
        items: previewItems(lines),
        ...previewTotals(totals),
        ...previewPayments(payments, methods, totals.total),
        changeAmount: Math.max(0, (tendered || 0) - payments.reduce((a, x) => a + Number(x.amount || 0), 0)),
        tenderedAmount: tendered || 0,
        zatcaDocument: null,
        notes: `${tOff("OfflineSale")} - ${tOff("TempNumber")}: ${entry.tempNumber} - ${tOff("OfficialAfterSync")}`,
      }, payPaper, { newSale: true });
    }
    clearCart();
    focusSearch();
    return true;
  };

  // giftCards: الدفع بكروت الهدايا من نافذة الدفع [{ code, amount }]
  const pay = async ({ payments, tendered, useWallet, giftCards = [] }) => {
    // النت فاصل والكاشير عادي (مش مطعم/مغسلة/باقة): بيع أوفلاين من اللقطة
    if (!offline.online && !lp.on && !rp.on && items.some((l) => !l.plan)) {
      setPaying(true);
      try { await queueOfflineSale({ payments, tendered }); }
      finally { setPaying(false); }
      return;
    }
    setPaying(true);
    // الكوبون والكاش باك وكروت الهدايا (المطعم والكاشير العادي)
    const rewardPayload = { ...rewards.payload(totals, rewardBase), giftCards };
    const res = lp.on
      ? await payLaundry({ payments, tendered, useWallet })
      : rp.on
        ? await saveKey.send(restaurantCheckoutAction, {
            ...rp.checkoutPayload(),
            discountType: discount.type,
            discountValue: Number(discount.value) || 0,
            ...rewardPayload,
            payments,
            tenderedAmount: tendered || undefined,
          })
        : !items.some((l) => !l.plan)
          ? // الأكل الصحي: كل السطور من الباقة ← إيصال استهلاك من غير فاتورة
            await saveKey
              .send(planCheckoutAction, { customerId, lines: planPayload() })
              .then((r) =>
                r.success ? { ...r, data: { planOnly: true, planUsageId: r.data.id } } : r,
              )
        : await saveKey.send(createSaleAction, {
          source: "pos",
          customerId,
          bookingId: bookingId ?? undefined,
          discountType: discount.type,
          discountValue: Number(discount.value) || 0,
          ...rewardPayload,
          // الأكل الصحي: المصروف من الباقة برّه الفاتورة (إيصال استهلاك معاها)
          planLines: planPayload(),
          items: items.filter((l) => !l.plan).map((l) => ({
            productId: l.productId,
            unitId: l.unitId,
            // البند الحر: الوصف اسم السطر
            ...(isFreeLine(l) ? { name: l.arName?.trim() || null } : {}),
            qty: Number(l.qty),
            price: Number(l.price) || 0,
            discountType: l.discountType,
            discountValue: Number(l.discountValue) || 0,
            serials: l.serials ?? [],
            batchIds: (l.batchIds ?? []).map(({ batchId, qty }) => ({
              batchId,
              qty,
            })),
            warrantyMonths: l.warrantyMonths ?? null,
            // مقدم الخدمة على السطر (عمولته)
            job:
              staffOn && l.job?.technicianId
                ? { technicianId: l.job.technicianId }
                : null,
          })),
          payments,
          tenderedAmount: tendered || undefined,
        });
    setPaying(false);
    if (!res.success) {
      if (res.error === "ShiftRequired" || res.error === "ShiftOtherBranch")
        setShift(null);
      return showActionError(res, tAlerts, locale);
    }
    setPayOpen(false);
    // الطلب كله من الباقة: مفيش فاتورة (إيصال استهلاك بس)
    const planOnly = Boolean(res.data.planOnly);
    if (!planOnly) setLastSale(res.data);
    if (planOnly) message.success(tMp("PlanConsumed"));
    if (pp.on) pp.refresh();
    // مقاس الفاتورة دي، وبعدها يرجع للافتراضي
    const salePaper = payPaper;
    setPayPaper(defaultPaper);
    // المطعم: رقم الطلب + تذكرة المطبخ بعد إيصال الفاتورة
    if (rp.on) {
      if (res.data.order)
        message.success(tR("OrderNoIs", { n: res.data.order.dailyNo }));
      rp.afterPaid(res.data);
      if (!printSettings) setTimeout(rp.flushTicket, 0);
    }
    // الكاش باك اللي العميل كسبه من الفاتورة
    if (Number(res.data.cashbackEarned) > 0)
      message.success(tRw("EarnedN", { amount: money(Number(res.data.cashbackEarned)) }));
    // المغسلة: اتخصم من الاشتراك
    if (res.data.wallet)
      message.success(tL("WalletPaidN", { n: money(res.data.wallet.credit) }));
    // الفاتورة الإلكترونية: التنبيه بس لو متوقعتش (الإرسال في الخلفية)
    if (res.data.zatca?.status === "unsigned")
      message.warning(tZ("result.unsigned"));
    clearCart();
    // الإيصال
    if (printSettings && planOnly) {
      const u = await usagePrintAction(res.data.planUsageId);
      if (u.success && u.data) printUsage(u.data, salePaper);
    } else if (printSettings) {
      const full = await getSaleAction(res.data.id);
      if (full.success && full.data) {
        printSale(full.data, salePaper, { newSale: true });
      }
    }
    // بعد الطباعة: المؤشر يرجع لخانة الباركود للفاتورة اللي بعدها
    focusSearch();
  };

  // سطور الصرف من الباقة (الكاشير العادي)
  const planPayload = () =>
    items
      .filter((l) => l.plan)
      .map((l) => ({
        productId: l.productId,
        unitId: l.unitId,
        qty: Number(l.qty),
        name: isFreeLine(l) ? l.arName?.trim() || null : null,
      }));

  // بعد بيع باقة: العميل يتختار في السلة + طباعة الفاتورة
  const afterPlanSold = async (sale, cid) => {
    setSellPlanOpen(false);
    setCustomerId(cid);
    setLastSale(sale);
    pp.refresh();
    if (!printSettings) return;
    const full = await getSaleAction(sale.id);
    if (full.success && full.data) printSale(full.data, defaultPaper, { newSale: true });
  };

  // فتح الدرج يدوي: طابعة الجهاز (الوسيط) / أندرويد (RawBT) - والفتح بيتسجل
  const [openingDrawer, setOpeningDrawer] = useState(false);
  const openDrawerNow = async () => {
    const agent = agentPrinter(device);
    const android = !agent && androidPrintOn();
    if (!agent && !android) return message.warning(t("OpenDrawerNoPrinter"));
    setOpeningDrawer(true);
    const res = await openDrawerAction({ printerId: agent?.id ?? null });
    setOpeningDrawer(false);
    if (!res.success) return showActionError(res, tAlerts, locale);
    if (android) openDrawerViaRawbt();
    focusSearch();
  };

  // ---------- اختصارات الكيبورد ----------
  useEffect(() => {
    const onKey = (e) => {
      if (
        payOpen ||
        discountOpen ||
        heldOpen ||
        bookingsOpen ||
        salesOpen ||
        unitPick ||
        sizePick ||
        serialKey ||
        closingShift ||
        drawerOpen
      )
        return;
      if (e.key === "F2") {
        e.preventDefault();
        focusSearch();
      } else if (e.key === "F10" && rp.canSaveTable && items.length) {
        e.preventDefault();
        rp.saveTable(clearCart);
      } else if (e.key === "F10" && lp.canSaveOrder) {
        e.preventDefault();
        lp.saveOrder(clearCart);
      } else if (e.key === "F8") {
        e.preventDefault();
        cashNow();
      } else if (e.key === "F9") {
        e.preventDefault();
        openPay();
      } else if (e.key === "F4") {
        e.preventDefault();
        hold();
      } else if (e.key === "F7") {
        e.preventDefault();
        setSalesOpen(true);
      } else if (e.key === "F6" && bookingsOn) {
        e.preventDefault();
        setBookingsOpen(true);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const fullscreen = () => {
    try {
      if (document.fullscreenElement) document.exitFullscreen();
      else document.documentElement.requestFullscreen();
    } catch {
      /* المتصفح لا يدعم */
    }
  };


  // وضع الباركود (الأصناف مخفية من الإعدادات): السلة بالعرض كله، والملخص والدفع والأزرار على الجنب
  const scanMode = !lp.on && !rp.on && !showCatalog;
  // ملخص الفاتورة (تحت السلة، أو فوق العمود الجانبي في وضع الباركود)
  const sumBlock = (
            <div className="pos-sum">
              <div>
                <span>
                  {t("Items")}: {lines.length} · {t("Pieces")}:{" "}
                  {Number(count.toFixed(3))}
                </span>
                <bdi>{money(totals.subtotal)}</bdi>
              </div>
              {invoicePromo && (
                <div style={{ color: C.magenta }}>
                  <span>
                    <GiftOutlined /> {nameOf(invoicePromo)}
                  </span>
                  <bdi>
                    {invoicePromo.discountType === "percent"
                      ? `${invoicePromo.value}%`
                      : money(invoicePromo.value)}
                  </bdi>
                </div>
              )}
              {/* الخصم من غير الكوبون والكاش باك (ليهم سطور لوحدهم) */}
              {round(
                totals.itemsDiscount +
                  totals.invoiceDiscount -
                  (totals.couponDiscount ?? 0) -
                  (totals.cashbackDiscount ?? 0),
                decimals,
              ) > 0 && (
                <div style={{ color: C.dangerText }}>
                  <span>{tS("Discount")}</span>
                  <bdi>
                    -
                    {money(
                      round(
                        totals.itemsDiscount +
                          totals.invoiceDiscount -
                          (totals.couponDiscount ?? 0) -
                          (totals.cashbackDiscount ?? 0),
                        decimals,
                      ),
                    )}
                  </bdi>
                </div>
              )}
              <RewardsSummary rewards={rewards} totals={totals} base={rewardBase} />
              <div>
                <span>{tS("NetBeforeTax")}</span>
                <bdi>{money(totals.net)}</bdi>
              </div>
              <div>
                <span>{tS("VAT")}</span>
                <bdi>{money(totals.tax)}</bdi>
              </div>
              <div className="pos-sum__grand">
                <span>{tS("Total")}</span>
                <bdi>
                  {money(totals.total)} {symbol}
                </bdi>
              </div>
            </div>
  );
  // تعليق / معاينة / خصم / بند حر / مسح
  // المسح: جنب زرار «حفظ الطلب» لو موجود (المطعم / المغسلة) عشان سطر أقل والسلة أكبر
  const saveRow = lp.on || rp.canSaveTable;
  const clearButton = (
    <Button onClick={clearCart} danger icon={<ClearOutlined />} disabled={!items.length}>
      {t("Clear")}
    </Button>
  );
  // إضافة صنف جديد بسرعة (صنف مش موجود): شاشة الإضافة في تاب جديد والسلة فاضلة زي ما هي
  // بعد الحفظ: ارجع للكاشير وامسح الصنف (البحث بيجيب الجديد على طول)
  const addProductButton = !rp.on && can("products.create") && (
    <Button
      icon={<AppstoreAddOutlined />}
      onClick={() => window.open(`/${locale}/products/addproduct`, "_blank")}
    >
      {t("AddProduct")}
    </Button>
  );
  const actionButtons = (
    <>
              <Button
                icon={<PauseCircleOutlined />}
                disabled={!items.length || lp.on}
                onClick={hold}
              >
                {t("Hold")} (F4)
              </Button>
              <PreviewBeforeSave
                kind="sale"
                size="middle"
                buildDoc={buildPreview}
              />
              <Button
                icon={<TagOutlined />}
                disabled={
                  !items.length || !perms.discount || Boolean(invoicePromo)
                }
                onClick={() => setDiscountOpen(true)}
              >
                {tS("Discount")}
              </Button>
              <RewardsButton rewards={rewards} disabled={!items.length || lp.on} />
      {!saveRow && clearButton}
      {addProductButton}
      {!lp.on && !rp.on && <PosFreeLine onAdd={addFreeLine} />}
    </>
  );

  return (
    <div className={`pos${rp.on ? " pos--restaurant" : ""}`}>
      {/* ============ الشريط العلوي ============ */}
      <div className="pos-top">
        <ShoppingCartOutlined style={{ fontSize: 20 }} />
        <span className="pos-top__title">{t("Title")}</span>
        <Tag color="cyan">{nameOf(branch)}</Tag>
        <span>{locale === "ar" ? user.arFullname : user.enFullname}</span>
        {shift ? (
          <Tag color="green">
            {t("ShiftNo")} {formatDocNo("shift", shift.number, shift.docCode)}
            {/* ترتيب وردية الفرع في يوم العمل */}
            {shift.dayNo ? ` (${shift.dayNo})` : ""}
            {/* منضم لدرج كاشير تاني: اسم صاحب الدرج */}
            {shift.joined && ` — ${t("JoinedTo", { cashier: locale === "ar" ? shift.user?.arFullname : shift.user?.enFullname })}`}
          </Tag>
        ) : (
          <Tag color="red">{t("NoShift")}</Tag>
        )}
        <NextDocNo type="sale" dark size="small" refreshKey={lastSale?.id} branch={false} />
        <OfflineBar offline={offline} />
        <span className="pos-top__spacer" />
        {lastSale && (
          <Link href={`/invoices/sales/${lastSale.id}`}>
            <Tag color="gold" style={{ cursor: "pointer" }}>
              {t("LastSale")} {saleDocNo("sale", lastSale.number, lastSale.docCode)}
              {lastSale.changeAmount > 0 &&
                ` — ${t("Change")} ${money(lastSale.changeAmount)}`}
            </Tag>
          </Link>
        )}
        <Tooltip title="F7">
          <Button
            ghost
            icon={<HistoryOutlined />}
            onClick={() => setSalesOpen(true)}
          >
            <span className="pos-top__label">{t("PrevSales")}</span>
          </Button>
        </Tooltip>
        {bookingNo && (
          <Tag color="purple">
            {tB("FromBooking")} <bdi>BK-{bookingNo}</bdi>
          </Tag>
        )}
        {/* المغسلة: كل الشغل من الشاشة دي (الطلبات، الاشتراكات، الإعداد) */}
        {lp.on && can("laundryOrders.view") && (
          <Link href="/laundry/orders">
            <Button ghost icon={<UnorderedListOutlined />}>
              <span className="pos-top__label">{tL("OrdersBoard")}</span>
            </Button>
          </Link>
        )}
        {lp.on && can("laundry.view") && (
          <Link href="/laundry">
            <Button ghost icon={<SettingOutlined />}>
              <span className="pos-top__label">{tL("Setup")}</span>
            </Button>
          </Link>
        )}
        {/* المطعم: طلبات اليوم (الطاولات المفتوحة + البحث برقم الطلب) والمنيو */}
        {rp.on && (
          <Badge count={rp.pending} size="small">
            <Button ghost icon={<UnorderedListOutlined />} onClick={rp.openOrders}>
              <span className="pos-top__label">{tR("Orders")}</span>
            </Button>
          </Badge>
        )}
        {rp.on && can("restaurant.view") && (
          <Link href="/restaurant">
            <Button ghost icon={<SettingOutlined />}>
              <span className="pos-top__label">{tR("Menu")}</span>
            </Button>
          </Link>
        )}
        {/* الأكل الصحي: بيع باقة لعميل + شاشة المشتركين */}
        {pp.on && (
          <Button ghost icon={<GiftOutlined />} onClick={() => setSellPlanOpen(true)}>
            <span className="pos-top__label">{tMp("SellPlan")}</span>
          </Button>
        )}
        {pp.on && can("mealPlans.view") && (
          <Link href="/meal-plans">
            <Button ghost icon={<UnorderedListOutlined />}>
              <span className="pos-top__label">{tMp("Subscribers")}</span>
            </Button>
          </Link>
        )}
        {(lp.on || rp.on) && can("salesReturns.create") && (
          <Button ghost icon={<RollbackOutlined />} onClick={() => setReturnOpen(true)}>
            <span className="pos-top__label">{tL("ReturnTitle")}</span>
          </Button>
        )}
        {lp.on && can("laundrySubscriptions.view") && (
          <Button ghost icon={<WalletOutlined />} onClick={lp.openWallets}>
            <span className="pos-top__label">{tL("Subscriptions")}</span>
          </Button>
        )}
        {bookingsOn && !lp.on && (
          <Tooltip title="F6">
            <Button
              ghost
              icon={<CalendarOutlined />}
              onClick={() => setBookingsOpen(true)}
            >
              <span className="pos-top__label">{tB("Title")}</span>
            </Button>
          </Tooltip>
        )}
        <Badge count={held.length} size="small">
          <Button
            ghost
            icon={<PlayCircleOutlined />}
            onClick={() => setHeldOpen(true)}
          >
            <span className="pos-top__label">{t("HeldInvoices")}</span>
          </Button>
        </Badge>
        {shift && canDrawer && (
          <Button
            ghost
            icon={<SwapOutlined />}
            onClick={() => setDrawerOpen(true)}
          >
            <span className="pos-top__label">{t("DrawerCash")}</span>
          </Button>
        )}
        {/* فتح الدرج يدوي من غير بيع (بيتسجل) */}
        {canOpenDrawer && (
          <Button ghost icon={<InboxOutlined />} loading={openingDrawer} onClick={openDrawerNow}>
            <span className="pos-top__label">{t("OpenDrawer")}</span>
          </Button>
        )}
        {/* المنضم: بيخرج من الدرج (صاحبه هو اللي بيقفله) */}
        {shift?.joined ? (
          <Button ghost icon={<LogoutOutlined />} onClick={leaveDrawer}>
            <span className="pos-top__label">{t("LeaveDrawer")}</span>
          </Button>
        ) : shift ? (
          <Button
            ghost
            icon={<LockOutlined />}
            onClick={() => setClosingShift(true)}
          >
            <span className="pos-top__label">{t("CloseShift")}</span>
          </Button>
        ) : null}
        <Tooltip title={t("Fullscreen")}>
          <Button aria-label={t("Fullscreen")} title={t("Fullscreen")} ghost icon={<FullscreenOutlined />} onClick={fullscreen} />
        </Tooltip>
        <Link href="/">
          <Button ghost icon={<ArrowRightOutlined />}>
            <span className="pos-top__label">{t("Exit")}</span>
          </Button>
        </Link>
      </div>

      {/* وضع الباركود (الأصناف مخفية من الإعدادات): السلة بالعرض كله + الأصناف السريعة على الجنب */}
      <div
        className={`pos-body${!lp.on && !rp.on && !showCatalog ? " is-scan" : ""}`}
      >
        {/* ============ السلة ============ */}
        <div className="pos-cart">
          <div className="pos-cart__head">
            {lp.on ? (
              lp.head
            ) : rp.on ? (
              rp.head
            ) : (
              <>
            <div className="pos-search">
              <ProductPicker
                autoFocus
                onAdd={addFromPicker}
                searchAction={searchProducts}
                onUnknownCode={giftCodeCheck}
              />
            </div>
            <Space.Compact style={{ width: "100%" }}>
              <Select
                showSearch
                allowClear
                optionFilterProp="label"
                placeholder={tS("CashCustomer")}
                style={{ width: "100%" }}
                value={customerId ?? undefined}
                onChange={(v) => setCustomerId(v ?? null)}
                options={customers.map((c) => ({
                  value: c.id,
                  label: `${c.code} - ${nameOf(c)}${c.phone ? ` (${c.phone})` : ""}`,
                }))}
              />
              {/* إضافة عميل جديد من غير ما تسيب الكاشير */}
              {/* F8 للنقدي في الكاشير، فإضافة العميل على F3 */}
              <QuickAddParty
                kind="customers"
                hotkey="F3"
                onCreated={(c) => {
                  setAddedParties((prev) => [...prev, c]);
                  setCustomerId(c.id);
                }}
              />
            </Space.Compact>
              </>
            )}
          </div>
          {!lp.on && !rp.on && (
            <>
          {/* مقدم الخدمة للأصناف اللي هتتضاف (ويتغير لكل سطر) */}
          {staffOn && (
            <div className="mt-2">
              <StaffSelect
                value={staffId}
                onChange={setStaffId}
                style={{ width: "100%" }}
              />
            </div>
          )}
          <CustomerB2BAlert
            compact
            customer={customers.find((c) => c.id === customerId)}
          />
          {/* العميل عنده حجز النهارده ولسه ما اتربطش بالفاتورة */}
          {bookingsOn && !bookingId && (
            <CustomerBookingHint
              customerId={customerId}
              hasItems={items.length > 0}
              onPick={pickBooking}
              onLink={(b) => {
                setBookingId(b.id);
                setBookingNo(b.number);
                message.success(tB("Linked", { number: `BK-${b.number}` }));
              }}
            />
          )}
            </>
          )}
          {/* عروض الولاء: مجانية في الفاتورة دي / فاضل كام */}
          <LoyaltyHint info={loyaltyInfo} />
          {/* الأكل الصحي: رصيد باقات العميل والممنوعات */}
          {pp.bar}

          <div className="pos-cart__lines" ref={cartScroll.ref}>
            {!lines.length ? (
              <div className="pos-cart__empty">
                <ShoppingCartOutlined style={{ fontSize: 48 }} />
                <div>{rp.on ? tR("EmptyCart") : t(noBarcode ? "EmptyCartPick" : "EmptyCart")}</div>
                <div style={{ fontSize: 12 }}>{rp.on ? tR("ShortcutsHint") : t("ShortcutsHint")}</div>
              </div>
            ) : (
              [...lines].reverse().map((l) => {
                if (isRestaurantLine(l) || isFeeLine(l))
                  return rp.renderLine(l, {
                    lastKey,
                    onQty: (key, qty) => updateLine(key, { qty }),
                    onRemove: removeLine,
                    extra: isFeeLine(l) ? null : pp.lineButton(l, togglePlan),
                    tags: isFeeLine(l) ? null : pp.lineTags(l),
                  });
                if (isLaundryLine(l))
                  return lp.renderLine(l, {
                    lastKey,
                    onQty: (key, qty) => updateLine(key, { qty }),
                    onRemove: removeLine,
                  });
                const factor =
                  l.units.find((u) => u.unit.id === l.unitId)?.factor ?? 1;
                // الوحدة متقبلش كسور (حبة) والكمية فيها كسر
                const qtyBad = lineQtyProblem(l);
                return (
                  <div
                    key={l.key}
                    data-line-key={l.key}
                    className={`pos-line ${l.key === lastKey ? "is-last" : ""}`}
                  >
                    <div>
                      <div className="pos-line__name">
                        {l.color && (
                          <ColorDot
                            name={l.color}
                            hex={l.colorHex}
                            size={12}
                            style={{ marginInlineEnd: 6 }}
                          />
                        )}
                        {nameOf(l)}
                        {pp.lineTags(l)}
                      </div>
                      <div className="pos-line__meta">
                        <bdi>{l.code}</bdi> ·{" "}
                        {l.itemDiscount > 0 && l.qty > 0 ? (
                          <>
                            <s className="pos-line__old">{money(l.price)}</s>{" "}
                            <b className="pos-line__new">
                              {money((l.gross - l.itemDiscount) / l.qty)}
                            </b>
                          </>
                        ) : (
                          money(l.price)
                        )}
                        {l.taxMode === "inclusive" ? ` (${tS("InclTax")})` : ""}
                        {l.promo && (
                          <Tag
                            color="magenta"
                            icon={<GiftOutlined />}
                            className="ms-1"
                          >
                            {nameOf(l.promo)}
                          </Tag>
                        )}
                        {qtyBad && (
                          <Tag color="red" className="ms-1">
                            {tAlerts(qtyProblemKey(qtyBad))}
                          </Tag>
                        )}
                      </div>
                      {/* م² ↔ كرتونة (السيراميك) + زرار التقريب */}
                      <LineConversion
                        line={l}
                        onRound={(qty) => updateLine(l.key, { qty })}
                      />
                      <LineSerials
                        line={l}
                        factor={factor}
                        open={serialKey === l.key}
                        onOpenChange={(o) => {
                          setSerialKey(o ? l.key : null);
                          if (!o) focusSearch();
                        }}
                        onChange={(patch) => updateLine(l.key, patch)}
                      />
                    </div>
                    <div className="pos-line__total">{money(l.total)}</div>
                    <div className="pos-line__controls">
                      <span className="pos-qty">
                        <Button
                          className="pos-qty__minus"
                          icon={<MinusOutlined />}
                          onClick={() =>
                            l.qty <= 1
                              ? removeLine(l.key)
                              : updateLine(l.key, { qty: round(l.qty - 1, 3) })
                          }
                        />
                        <ScanSafeNumber
                          field="qty"
                          positive
                          min={0}
                          precision={3}
                          controls={false}
                          status={qtyBad ? "error" : undefined}
                          value={l.qty}
                          onFocus={(e) => e.target.select()}
                          formatter={(v) =>
                            v === "" || v == null ? "" : String(Number(v))
                          }
                          onChange={(v) => updateLine(l.key, { qty: v ?? 0 })}
                        />
                        <Button
                          className="pos-qty__plus"
                          icon={<PlusOutlined />}
                          onClick={() =>
                            updateLine(l.key, { qty: round(l.qty + 1, 3) })
                          }
                        />
                      </span>
                      {/* الوحدة: اختيار لو الصنف ليه أكتر من وحدة بس (الوحدة الواحدة مابتظهرش) */}
                      {l.units.length > 1 && (
                        <span className="pos-line__unit">
                          <Select
                            size="small"
                            style={{ width: "100%" }}
                            value={l.unitId}
                            onChange={(v) => changeUnit(l, v)}
                            options={l.units.map((u) => ({
                              value: u.unit.id,
                              label: nameOf(u.unit),
                            }))}
                          />
                        </span>
                      )}
                      {pp.lineButton(l, togglePlan)}
                      {perms.changePrice && !l.plan && (
                        <ScanSafeNumber
                          field="price"
                          size="small"
                          style={{ width: 90 }}
                          min={0}
                          precision={decimals}
                          controls={false}
                          value={l.price}
                          onChange={(v) => updateLine(l.key, { price: v ?? 0 })}
                        />
                      )}
                      {staffOn && (
                        <StaffSelect
                          size="small"
                          style={{ minWidth: 130 }}
                          value={l.job?.technicianId}
                          onChange={(id) =>
                            updateLine(l.key, {
                              job: id ? { technicianId: id } : null,
                            })
                          }
                        />
                      )}
                      <span className="pos-line__spacer" />
                      <Tooltip title={t("RemoveItem")}>
                        <Button
                          className="pos-line__delete"
                          icon={<DeleteOutlined />}
                          aria-label={t("RemoveItem")}
                          onClick={() => removeLine(l.key)}
                        />
                      </Tooltip>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* وضع الباركود: الملخص والدفع في العمود الجانبي */}
          {!scanMode && (
          <div className="pos-cart__foot">
            {sumBlock}
            {/* الدفع المباشر: زرار لكل طريقة دفع (بدل زرار «دفع» الطويل) */}
            {consumeOnly ? (
              <Button
                type="primary"
                className="mp-consume-btn"
                icon={<GiftOutlined />}
                loading={paying}
                disabled={!shift}
                onClick={openPay}
              >
                {tMp("ConsumeFromPlan")} (F9)
              </Button>
            ) : (
            <ScanPay
              compact
              methods={methods}
              total={totals.total}
              disabled={!items.length || !shift}
              loading={paying}
              printLabel={t(printSettings ? "CompleteAndPrint" : "Complete")}
              ready={readyDirect}
              onPay={pay}
              onMulti={openPay}
            />
            )}
            <div className="pos-actions">
              {actionButtons}
            </div>
            {saveRow && (
              <div className="pos-save-row">
            {/* المغسلة: طلب من غير فاتورة (العميل هيدفع وقت الاستلام) */}
            {lp.on && (
              <Button
                block
                size="large"
                className="lp-save-order"
                icon={<SaveOutlined />}
                disabled={!lp.canSaveOrder}
                title={
                  lp.walletBalance > 0 ? tL("SubscriberMustInvoice") : undefined
                }
                loading={lp.savingOrder}
                onClick={() => lp.saveOrder(clearCart)}
              >
                {tL(lp.editing ? "SaveOrderChanges" : "SaveAsOrder")} (F10)
              </Button>
            )}
            {/* المطعم (الصالة): الطلب يتحفظ على الطاولة + تذكرة المطبخ، والحساب بعدين */}
            {rp.canSaveTable && (
              <Button
                block
                size="large"
                className="lp-save-order"
                icon={<SaveOutlined />}
                disabled={!items.length || !shift}
                loading={rp.saving}
                onClick={() => rp.saveTable(clearCart)}
              >
                {tR(
                  rp.order.orderType === "dinein"
                    ? rp.order.orderId
                      ? "UpdateTable"
                      : "SaveTable"
                    : rp.order.orderId
                      ? "UpdateOrder"
                      : "SaveOrder",
                )}{" "}
                (F10)
              </Button>
            )}
                {clearButton}
              </div>
            )}
          </div>
          )}
        </div>

        {/* ============ الأقسام والأصناف ============ */}
        {lp.on ? (
          lp.catalog
        ) : rp.on ? (
          rp.catalog
        ) : scanMode ? (
          // وضع الباركود: الإجمالي ← الدفع المباشر ← الأزرار (والأصناف السريعة شريط تحت بعرض الشاشة)
          <>
            <div className="pos-side">
              <div className="pos-side__sum">{sumBlock}</div>
              {consumeOnly ? (
                <Button
                  type="primary"
                  className="mp-consume-btn"
                  icon={<GiftOutlined />}
                  loading={paying}
                  disabled={!shift}
                  onClick={openPay}
                >
                  {tMp("ConsumeFromPlan")} (F9)
                </Button>
              ) : (
              <ScanPay
                methods={methods}
                total={totals.total}
                disabled={!items.length || !shift}
                loading={paying}
                printLabel={t(printSettings ? "CompleteAndPrint" : "Complete")}
                ready={readyDirect}
                onPay={pay}
                onMulti={openPay}
              />
              )}
              <div className="pos-side__actions">{actionButtons}</div>
            </div>
          </>
        ) : (
          <Catalog
            categories={categories}
            hiddenIds={quick.map((x) => x.id)}
            onPick={addFromTile}
            offline={offline}
          />
        )}

        {/* ============ الأصناف السريعة: شريط تحت بعرض الشاشة (كل شاشات الكاشير) ============ */}
        <div className="pos-quick-bar">
          {/* مفيش أصناف: زرار الإضافة جنب العنوان في نفس السطر (مايخدش مساحة) */}
          <QuickTitle onEdit={() => setQuickEdit(true)} empty={!quickShown.length} />
          {quickShown.length > 0 && (
            <QuickTiles
              items={quickShown}
              onPick={pickQuick}
              priceOf={quickPriceOf}
            />
          )}
        </div>
      </div>

      {/* ============ النوافذ ============ */}
      {quickEdit && (
        <QuickItemsEditor
          open
          items={quick}
          onClose={() => setQuickEdit(false)}
          onSaved={(list) => {
            setQuick(list);
            setQuickEdit(false);
            focusSearch();
          }}
        />
      )}
      {lp.modals}
      {rp.modals}
      {returnOpen && (
        <LaundryReturnModal
          methods={methods}
          printSettings={printSettings}
          company={company}
          onClose={() => setReturnOpen(false)}
        />
      )}
      <PayModal
        open={payOpen}
        total={lp.walletPlan ? lp.walletPlan.cashDue : totals.total}
        methods={methods}
        creditMethod={perms.credit && customerId ? creditMethod : null}
        hasCustomer={Boolean(customerId)}
        loading={paying}
        onCancel={() => {
          setPayOpen(false);
          lp.clearWalletPlan();
        }}
        onPay={pay}
        // كروت الهدايا (المغسلة ليها اشتراكاتها)
        giftOn={rewards.giftOn && !lp.on}
        paper={payPaper}
        thermal={thermalPaper}
        onPaperChange={printSettings ? setPayPaper : undefined}
      />

      {/* شبكة المقاسات: المقاس بوحدة واحدة بينزل على طول، وأكتر ← اختيار الوحدة */}
      {sizePick && (
        <SizePickerModal
          modelId={sizePick}
          onClose={() => {
            setSizePick(null);
            focusSearch();
          }}
          onPick={(v) => {
            setSizePick(null);
            if (v.units.length > 1) return setUnitPick(v);
            addLine(v, v.units[0].unit.id);
            focusSearch();
          }}
        />
      )}

      <Modal
        open={Boolean(unitPick)}
        onCancel={() => setUnitPick(null)}
        footer={null}
        title={nameOf(unitPick)}
        centered
        destroyOnHidden
      >
        <div className="pos-methods">
          {unitPick?.units.map((u) => (
            <Button
              key={u.unit.id}
              className="pos-method"
              style={{ height: 72 }}
              onClick={() => {
                addLine(unitPick, u.unit.id);
                setUnitPick(null);
              }}
            >
              <div>
                <div>{nameOf(u.unit)}</div>
                <div style={{ color: C.primary }}>{money(u.price)}</div>
              </div>
            </Button>
          ))}
        </div>
      </Modal>

      <RewardsModal
        rewards={rewards}
        customerId={customerId}
        cashbackMax={cashbackMax}
      />
      <Modal
        open={discountOpen}
        onCancel={() => setDiscountOpen(false)}
        onOk={() => setDiscountOpen(false)}
        title={tS("InvoiceDiscount")}
        centered
        destroyOnHidden
      >
        <DiscountInput
          type={discount.type}
          value={discount.value}
          onChange={(type, value) => setDiscount({ type, value })}
        />
      </Modal>

      <Modal
        open={heldOpen}
        onCancel={() => setHeldOpen(false)}
        footer={null}
        title={t("HeldInvoices")}
        destroyOnHidden
      >
        {!held.length ? (
          <Empty description={t("NoHeld")} />
        ) : (
          held.map((h) => (
            <div key={h.id} className="pos-line">
              <div>
                <div className="pos-line__name">
                  {formatDateTime(h.at)} · {h.items.length} {t("Items")}
                </div>
                <div className="pos-line__meta">
                  {nameOf(customers.find((c) => c.id === h.customerId)) ||
                    tS("CashCustomer")}
                </div>
              </div>
              <div className="pos-line__total">{money(h.total)}</div>
              <div className="pos-line__controls">
                <Button type="primary" size="small" onClick={() => restore(h)}>
                  {t("Restore")}
                </Button>
                <Popconfirm
                  title={t("DeleteHeld")}
                  onConfirm={() => dropHeld(h)}
                >
                  <Button aria-label={tButtons("Delete")} title={tButtons("Delete")} danger size="small" icon={<DeleteOutlined />} />
                </Popconfirm>
              </div>
            </div>
          ))
        )}
      </Modal>

      {salesOpen && (
        <PosSalesModal
          open
          onClose={() => {
            setSalesOpen(false);
            focusSearch();
          }}
          company={company}
          printSettings={printSettings}
          onEditRestaurant={rp.on ? rp.loadPreviousSale : undefined}
          onAgentPrint={
            rp.on
              ? (doc, fallback) =>
                  rp.printReceipt({
                    title: `${tR("Invoice")} ${doc.number ?? ""}`.trim(),
                    render: (paper) => (
                      <SaleDocument
                        settings={{ ...printSettings, paperSize: paper }}
                        company={company}
                        doc={doc}
                        kind="sale"
                      />
                    ),
                    fallback,
                  }) === true
              : undefined
          }
        />
      )}

      {bookingsOn && bookingsOpen && (
        <PosBookingsModal
          open
          customers={customers}
          initialQ={customers.find((c) => c.id === customerId)?.phone ?? ""}
          hasItems={items.length > 0}
          onClose={() => setBookingsOpen(false)}
          onPick={pickBooking}
        />
      )}

      {/* لا يوجد وردية: لازم يفتح وردية قبل البيع */}
      <OpenShiftModal
        open={!shift}
        closable={false}
        onOpened={(s) => {
          setShift(s);
          focusSearch();
        }}
      />
      {shift && (
        <CloseShiftModal
          shiftId={shift.id}
          open={closingShift}
          onClose={() => setClosingShift(false)}
          onClosed={() => {
            // بعد القفل: تقرير التسليم يُطبع مباشرة
            setClosingShift(false);
            router.push(`/sales/shifts/${shift.id}?print=1`);
          }}
        />
      )}

      <CashMovementModal
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        onDone={() => {
          setDrawerOpen(false);
          focusSearch();
        }}
      />

      {receipt && printSettings && (
        <PrintDocument
          paperSize={receiptPaper}
          drawerPayments={receiptDrawer}
          title={receipt.number ? `${tR("Invoice")} ${receipt.number}` : null}
          onDone={() => {
            setReceipt(null);
            focusSearch();
            rp.flushTicket();
          }}
        >
          {receipt.planOnly ? (
            // الطلب كله من الباقة: إيصال الاستهلاك بس
            <PlanUsageReceipt usage={receipt.planUsage} paperSize={receiptPaper} settings={printSettings} />
          ) : receiptPaper === "A4" ? (
            <InvoiceA4 kind="sale" doc={receipt} company={company} settings={printSettings} />
          ) : (
            <SaleDocument
              settings={{ ...printSettings, paperSize: receiptPaper }}
              company={company}
              doc={receipt}
              kind="sale"
            />
          )}
          {/* فاتورة الإضافات + إيصال الاستهلاك في نفس الورقة */}
          {!receipt.planOnly && receipt.planUsage && (
            <PlanUsageReceipt usage={receipt.planUsage} paperSize={receiptPaper} settings={printSettings} attached />
          )}
        </PrintDocument>
      )}

      {pp.on && (
        <SellPlanModal
          open={sellPlanOpen}
          onClose={() => {
            setSellPlanOpen(false);
            focusSearch();
          }}
          customers={customers}
          customerId={customerId}
          methods={methods}
          onCustomerCreated={(c) => setAddedParties((prev) => [...prev, c])}
          onSold={afterPlanSold}
        />
      )}
    </div>
  );
}

// ============================================================
// الأقسام والأصناف: الرئيسي ← الفرعي ← الأصناف (بالصور والأسعار)
// ============================================================
// hiddenIds: الأصناف السريعة (ظاهرة في الشريط تحت) ← متتكررش هنا
function Catalog({ categories, hiddenIds = [], onPick, offline }) {
  const locale = useLocale();
  const t = useTranslations("Pos");
  const tAlerts = useTranslations("Alerts");
  const { amount: money } = useCurrency();
  const nameOf = (x) => (x ? (locale === "ar" ? x.arName : x.enName) : "");

  const mains = categories.filter((c) => !c.parentId);
  const [mainId, setMainId] = useState(null);
  const [subId, setSubId] = useState(null);
  const subs = mainId ? categories.filter((c) => c.parentId === mainId) : [];
  const categoryId = subId ?? mainId ?? undefined;

  const [rows, setRows] = useState([]);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const req = useRef(0);

  // نص ثابت (مش مصفوفة جديدة كل رسم) ← الشبكة تتحمّل تاني لما الأصناف السريعة تتغير بس
  const hiddenKey = hiddenIds.join(",");
  const load = useCallback(
    async (p) => {
      const id = ++req.current;
      setLoading(true);
      const input = {
        categoryId,
        page: p,
        pageSize: PAGE_SIZE,
        excludeIds: hiddenKey ? hiddenKey.split(",").map(Number) : [],
      };
      // أوفلاين: الشبكة من لقطة الجهاز برصيدها المحلي
      let res;
      if (offline && !offline.online) {
        res = { success: true, data: offline.browse(input) };
      } else {
        try {
          res = await browseSaleProductsAction(input);
        } catch {
          res = { success: true, data: offline.browse(input) };
        }
      }
      if (id !== req.current) return;
      setLoading(false);
      if (!res.success) return message.error(actionErrorText(res, tAlerts));
      setTotal(res.data.total);
      setPage(p);
      setRows((prev) =>
        p === 1 ? res.data.rows : [...prev, ...res.data.rows],
      );
    },
    [categoryId, hiddenKey, tAlerts, offline],
  );

  useEffect(() => {
    load(1);
  }, [load]);

  const stockClass = (s) =>
    s <= 0 ? "pos-stock--out" : s < 5 ? "pos-stock--low" : "pos-stock--ok";

  const catTile = (c, active, onClick) => (
    <div
      key={c?.id ?? "all"}
      className={`pos-cat ${active ? "is-active" : ""}`}
      onClick={onClick}
    >
      {c?.image ? (
        <img src={imageUrl(c.image)} alt="" />
      ) : (
        <span className="pos-cat__icon">
          <AppstoreOutlined />
        </span>
      )}
      <span>{c ? nameOf(c) : t("All")}</span>
    </div>
  );

  return (
    <div className="pos-catalog">
      {/* الأصناف السريعة فوق الأقسام */}
      <div className="pos-cats">
        {catTile(null, !mainId, () => {
          setMainId(null);
          setSubId(null);
        })}
        {mains.map((c) =>
          catTile(c, mainId === c.id, () => {
            setMainId(c.id);
            setSubId(null);
          }),
        )}
      </div>
      {subs.length > 0 && (
        <div className="pos-subcats">
          <span
            className={`pos-subcat ${!subId ? "is-active" : ""}`}
            onClick={() => setSubId(null)}
          >
            {t("AllOf", { name: nameOf(mains.find((m) => m.id === mainId)) })}
          </span>
          {subs.map((c) => (
            <span
              key={c.id}
              className={`pos-subcat ${subId === c.id ? "is-active" : ""}`}
              onClick={() => setSubId(c.id)}
            >
              {nameOf(c)}
            </span>
          ))}
        </div>
      )}
      <div className="pos-grid">
        {loading && !rows.length ? (
          <div className="pos-more">
            <Spin />
          </div>
        ) : !rows.length ? (
          <div className="pos-more">
            <Empty description={t("NoProducts")} />
          </div>
        ) : (
          rows.map((p) => (
            <div key={p.id} className="pos-tile" onClick={() => onPick(p)}>
              <span className={`pos-tile__stock ${stockClass(p.stock)}`}>
                {Number(p.stock.toFixed(3))}
              </span>
              {p.units.length > 1 && (
                <span className="pos-tile__units">{p.units.length}</span>
              )}
              <div className="pos-tile__img">
                {p.image ? (
                  <img src={imageUrl(p.image)} alt="" loading="lazy" />
                ) : (
                  <PictureOutlined />
                )}
              </div>
              <div className="pos-tile__name">{nameOf(p)}</div>
              {/* المقاسات: ألوان الموديل دواير */}
              {p.modelColors?.length > 0 && (
                <div className="pos-tile__colors">
                  {p.modelColors.slice(0, 8).map((c) => (
                    <ColorDot
                      key={c.name}
                      name={c.name}
                      hex={c.hex}
                      size={12}
                    />
                  ))}
                </div>
              )}
              <div className="pos-tile__price">{money(p.units[0].price)}</div>
            </div>
          ))
        )}
        {rows.length > 0 && rows.length < total && (
          <div className="pos-more">
            <Button loading={loading} onClick={() => load(page + 1)}>
              {t("LoadMore")} ({rows.length}/{total})
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}

// ============================================================
// الأصناف السريعة (من الإعدادات): أزرار بالاسم والسعر
// ============================================================
// priceOf(p): نص السعر (المطعم «من ..» / المغسلة) - من غيرها سعر الوحدة الأولى
function QuickTiles({ items, onPick, priceOf }) {
  const locale = useLocale();
  const { amount: money } = useCurrency();
  const nameOf = (x) => (locale === "ar" ? x.arName : x.enName) || x.arName;
  return (
    <div className="pos-quick">
      {items.map((p) => (
        <button
          key={p.id}
          type="button"
          // لون ثابت لكل صنف (من رقمه) عشان الأزرار تبان ومتتلخبطش
          className={`pos-quick__tile pos-quick__tile--c${p.id % 6}`}
          onClick={() => onPick(p)}
        >
          <span className="pos-quick__name">{nameOf(p)}</span>
          <span className="pos-quick__price">
            {priceOf ? priceOf(p) : money(p.units[0].price)}
          </span>
        </button>
      ))}
    </div>
  );
}

// عنوان «أصناف سريعة» + زرار التعديل (الكاشير بيضيف ويشيل بنفسه)
// empty: مفيش أصناف ← زرار «إضافة أصناف سريعة» بدل «تعديل»
function QuickTitle({ onEdit, empty = false }) {
  const t = useTranslations("Pos");
  return (
    <div className="pos-quick-title pos-quick-title--edit">
      <span>{t("QuickItems")}</span>
      {onEdit && (
        <Button
          size="small"
          icon={empty ? <PlusOutlined /> : <EditOutlined />}
          onClick={onEdit}
        >
          {t(empty ? "AddQuickItems" : "EditQuickItems")}
        </Button>
      )}
    </div>
  );
}
