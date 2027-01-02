"use client";

import { useMemo, useState } from "react";
import {
  Alert,
  Button,
  Card,
  Col,
  Form,
  Input,
  InputNumber,
  Row,
  Select,
  Space,
  Switch,
  Table,
  Tag,
  Tooltip,
} from "antd";
import {
  ClearOutlined,
  DeleteOutlined,
  GiftOutlined,
  LockOutlined,
  SaveOutlined,
  WarningOutlined,
} from "@ant-design/icons";
import { useLocale, useTranslations } from "next-intl";
import { useRouter } from "@/i18n/routing";
import {
  calcInvoice,
  priceFromLineTotal,
  round,
  solvePriceForLineTotal,
} from "@/lib/invoice-calc";
import { applyPromotions } from "@/lib/promotions";
import { calcInvoiceProfit } from "@/lib/invoice-profit";
import { stockBalance } from "@/lib/stock-balance";
import { C } from "@/lib/theme";
import { dayOf, dbDateToDay, today } from "@/lib/dates";
import { applyFieldErrors } from "@/lib/form-errors";
import { formatDocNo, saleDocNo } from "@/lib/doc-number";
import {
  browseSaleProductsAction,
  createSaleAction,
  searchSaleProductsAction,
  updateSaleAction,
} from "@/actions/sale.actions";
import {
  createQuotationAction,
  updateQuotationAction,
} from "@/actions/quotation.actions";
import NextDocNo from "@/components/common/NextDocNo";
import { message } from "@/components/common/feedback";
import { addBatchPick, useExpiryWarning } from "@/components/batches/expiryWarning";
import { showActionError } from "@/components/common/actionError";
import { lineQtyProblem, qtyProblemKey } from "@/lib/unit-qty";
import SizePickerModal from "@/components/products/SizePickerModal";
import LineConversion from "@/components/common/LineConversion";
import { useSaveKey } from "@/components/common/useSaveKey";
import { useCurrency } from "@/components/common/CurrencyProvider";
import { useCustomerDisplay } from "@/components/pos/useCustomerDisplay";
import PageHeader from "@/components/common/PageHeader";
import InvoiceSearchButton from "@/components/invoices/InvoiceSearchButton";
import DayPicker from "@/components/common/DayPicker";
import ProductPicker from "@/components/purchases/ProductPicker";
import FreeLineButton from "@/components/invoices/FreeLineButton";
import { isFreeLine } from "@/lib/free-line";
import ProductBrowser from "@/components/purchases/ProductBrowser";
import PaymentsEditor, {
  newPaymentKey,
} from "@/components/purchases/PaymentsEditor";
import TotalsSummary from "@/components/purchases/TotalsSummary";
import DiscountInput from "@/components/purchases/DiscountInput";
import { LineNoteEditor } from "@/components/purchases/LineNote";
import "@/components/purchases/purchases.css";
import CustomerB2BAlert from "@/components/zatca/CustomerB2BAlert";
import QuickAddParty from "@/components/parties/QuickAddParty";
import PreviewBeforeSave from "@/components/printing/PreviewBeforeSave";
import SavePrintButtons from "@/components/printing/SavePrintButtons";
import { printQuery } from "@/lib/print-param";
import SavedDocPrint from "@/components/printing/SavedDocPrint";
import { exportBuyerMissing, exportKindOf } from "@/lib/zatca-tax";
import {
  previewItems,
  previewPayments,
  previewTotals,
} from "@/lib/preview-doc";
import { showZatcaResult } from "@/components/zatca/zatcaUi";
import ScanSafeNumber from "@/components/common/ScanSafeNumber";
import {
  useCan,
  useCurrentUser,
  useModule,
  useModuleSettings,
} from "@/components/auth/AuthProvider";
import { isSalesRep } from "@/lib/sales-reps";
import LineJob from "@/components/technicians/LineJob";
import LineFollowUp from "@/components/follow-ups/LineFollowUp";
import RenewFollowUpsModal from "@/components/follow-ups/RenewFollowUpsModal";
import { customerActiveFollowUpsAction } from "@/actions/follow-up.actions";
import VehiclePicker from "@/components/vehicles/VehiclePicker";
import { LoyaltyHint, useLoyalty } from "@/components/promotions/useLoyalty";
import {
  RewardsButton,
  RewardsModal,
  RewardsSummary,
  useSaleRewards,
} from "@/components/rewards/useSaleRewards";
import GiftCardsPay from "@/components/rewards/GiftCardsPay";
import useGiftCodeCheck from "@/components/rewards/useGiftCodeCheck";
import LineChange, { lineChangeValue } from "@/components/vehicles/LineChange";
import LineSerials, {
  serialInLines,
  serialsShort,
} from "@/components/serials/LineSerials";
import { listSep } from "@/lib/list-sep";
import { useStockElsewhere } from "@/components/common/useStockElsewhere";
import { useScrollToLine } from "@/components/common/useScrollToLine";
import OpenDrawerButton from "@/components/printing/OpenDrawerButton";

let lineSeq = 0;

// سطر جديد من صنف (بأسعار البيع)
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

export function lineFromProduct(product, unitId, qty = 1, price) {
  const unit =
    product.units.find((u) => u.unit.id === unitId) ?? product.units[0];
  return {
    key: `s${++lineSeq}`,
    productId: product.id,
    code: product.code,
    arName: product.arName,
    enName: product.enName,
    units: product.units,
    // لون المقاس (دايرة جنب الاسم في السلة)
    color: product.color ?? null,
    colorHex: product.colorHex ?? null,
    unitId: unit.unit.id,
    qty,
    price: price ?? unit.price,
    listPrice: unit.price,
    discountType: "amount",
    discountValue: 0,
    taxRate: product.taxRate,
    taxMode: product.priceIncludesTax ? "inclusive" : "exclusive",
    // خدمة: مالهاش رصيد
    stock: product.isService ? null : product.stock,
    isService: Boolean(product.isService),
    cost: product.cost,
    categoryId: product.categoryId ?? null,
    // الأرقام التسلسلية والضمان (وحدة serials)
    serialCount: product.serialCount ?? 0,
    serialLabel1: product.serialLabel1 ?? null,
    serialLabel2: product.serialLabel2 ?? null,
    warrantyMonths: product.warrantyMonths ?? 0,
    serials: [],
    // الفني والموعد لسطر الخدمة (وحدة technicians)
    job: null,
    // المتابعة الدورية (وحدة followUps): اختيارية للصنف اللي عليه متابعة
    followUpDays: product.followUpDays ?? 0,
    followUp: null,
    // التغيير الدوري للسيارة (وحدة vehicles): null = تلقائي
    changeKm: product.changeKm ?? 0,
    changeMonths: product.changeMonths ?? 0,
    change: null,
  };
}

// خدمات الحجز ← سطور (كل خدمة بمقدم الخدمة بتاع الحجز)
export const bookingLines = (booking) =>
  (booking?.items ?? []).map(({ product, technicianId }) => {
    const line = lineFromProduct(product, product.units[0].unit.id, 1);
    if (technicianId) line.job = { technicianId };
    return line;
  });

// سطور محفوظة (فاتورة/عرض سعر) ← سطور الشاشة
const savedLines = (doc) =>
  (doc?.items ?? []).map((i) => {
    const product = i.product;
    const unit = product?.units.find((u) => u.unit.id === i.unit.id);
    return {
      key: `s${++lineSeq}`,
      productId: i.productId,
      code: i.code,
      arName: i.arName,
      enName: i.enName,
      units: product?.units ?? [
        { unit: i.unit, factor: i.factor, price: i.price },
      ],
      unitId: i.unit.id,
      qty: i.qty,
      price: i.price,
      listPrice: unit?.price ?? i.price,
      discountType: i.discountType,
      discountValue: i.discountValue,
      note: i.note ?? "",
      taxRate: i.taxRate,
      taxMode: i.priceIncludesTax ? "inclusive" : "exclusive",
      stock: product?.isService ? null : (product?.stock ?? null),
      isService: Boolean(product?.isService),
      cost: product?.cost ?? 0,
      categoryId: product?.categoryId ?? null,
      serialCount: product?.serialCount ?? 0,
      serialLabel1: product?.serialLabel1 ?? null,
      serialLabel2: product?.serialLabel2 ?? null,
      warrantyMonths: i.warrantyMonths ?? product?.warrantyMonths ?? 0,
      serials: (i.serials ?? []).map((x) => ({
        serial: x.serialText,
        serial2: x.serial2Text ?? null,
        isUsed: Boolean(x.serial?.isUsed),
      })),
      job:
        i.technicianId || i.jobAt
          ? {
              technicianId: i.technicianId ?? null,
              at: i.jobAt ? new Date(i.jobAt).toISOString() : null,
              address: i.jobAddress ?? null,
              note: i.jobNote ?? null,
              status: i.jobStatus === "done" ? "done" : "pending",
              doneAt: i.jobDoneAt ? new Date(i.jobDoneAt).toISOString() : null,
            }
          : null,
      followUpDays: product?.followUpDays ?? 0,
      changeKm: product?.changeKm ?? 0,
      changeMonths: product?.changeMonths ?? 0,
      // الغيار القادم المحفوظ (فاتورة على سيارة): زي ما هو
      change:
        i.nextKm != null || i.nextDate
          ? {
              applied: true,
              manual: true,
              nextKm: i.nextKm ?? null,
              nextDate: i.nextDate
                ? new Date(i.nextDate).toISOString().slice(0, 10)
                : null,
            }
          : doc?.vehicleId
            ? { applied: false }
            : null,
      // المتابعة اللي اتعملت بالسطر (التعديل)
      followUp: i.followUps?.[0]
        ? {
            id: i.followUps[0].id,
            intervalDays: i.followUps[0].intervalDays,
            place: i.followUps[0].place,
            address: i.followUps[0].address,
            locationUrl: i.followUps[0].locationUrl,
            phone: i.followUps[0].phone,
            notes: i.followUps[0].notes,
          }
        : null,
    };
  });

// ============================================================
// فاتورة بيع عادية / عرض سعر (نفس الشاشة)
// mode: "sale" | "quotation"
// sale: فاتورة للتعديل، quotation: عرض سعر للتعديل (mode=quotation)
//   أو للتحويل لفاتورة (mode=sale)
// perms: { changePrice, editLineTotal, discount, credit, changeDate }
// ============================================================
export default function SaleForm({
  mode = "sale",
  customers: customersProp = [],
  categories = [],
  methods = [],
  creditMethod = null,
  perms = {},
  sale = null,
  quotation = null,
  // فاتورة صيانة من طلب ضمان/صيانة (قطع ومصنعية)
  claim = null,
  // فاتورة صيانة من شاشة المتابعات: { id, customerId } (المتابعة متعلّم عليها)
  followUp = null,
  // فاتورة من حجز: { id, number, customerId, items: [{ product, technicianId }] }
  booking = null,
  // تأجير سيارة من شاشة تأجير السيارات: { product } (السيارة بالوحدة الأساسية)
  rentCar = null,
  shift = null,
  promotions = [],
  zatca = null, // { active, sendOnSave } لو الفرع مربوط بالزكاة
  isExport = false, // فاتورة تصدير جديدة (?export=1)
  salesReps = [], // المناديب (وحدة salesReps)
  customerDisplay = null, // شاشة العميل الخلفية الصغيرة (الإجمالي فقط)
}) {
  const [form] = Form.useForm();
  // الإضافة السريعة: الجديد بيظهر في القائمة على طول (قبل ما الصفحة تتحدث)
  const [addedParties, setAddedParties] = useState([]);
  const customers = useMemo(() => {
    const ids = new Set(customersProp.map((x) => x.id));
    return [...customersProp, ...addedParties.filter((x) => !ids.has(x.id))];
  }, [customersProp, addedParties]);
  const isQuotation = mode === "quotation";
  // فاتورة التصدير: ضريبة صفرية على كل الأصناف (بنفس السعر) ولازم عميل برّه المملكة
  const exportMode = !isQuotation && (isExport || Boolean(sale?.isExport));
  const source = sale ?? quotation ?? claim;
  const isEdit = Boolean(sale) || (isQuotation && Boolean(quotation));
  const converting = !isQuotation && Boolean(quotation) && !sale;
  const zatcaOn = Boolean(zatca?.active) && !isQuotation;
  const [zatcaSend, setZatcaSend] = useState(zatca?.sendOnSave ?? true);
  const tZ = useTranslations("Zatca");
  const router = useRouter();
  const locale = useLocale();
  // بعد حفظ مستند جديد: شريط "تم الحفظ" + الطباعة في نفس الشاشة
  const [printJob, setPrintJob] = useState(null);
  const t = useTranslations("Sales");
  const tP = useTranslations("Purchases");
  // رصيد فرعك مش كفاية ← تنبيه بالفروع اللي فيها الصنف (البيع وعرض السعر)
  const stockElsewhere = useStockElsewhere();
  const tAlerts = useTranslations("Alerts");
  const tSerial = useTranslations("Serials");
  const warnExpiry = useExpiryWarning();
  // الإلزام موجود بس لو الوحدة مفعّلة
  // allowDuplicateLines: نفس الصنف يتضاف سطر جديد (كل سطر بوصفه) بدل زيادة الكمية
  const {
    serialRequired = false,
    allowDuplicateLines = false,
    showInvoiceProfit = false,
    showItemStock = true,
    showDeliveryDate = false,
  } = useModuleSettings();
  const { amount: money, decimals } = useCurrency();
  // بصمة الحفظ: الضغط على حفظ مرتين (أو بعد ما الرد يضيع) مايكررش المستند
  const saveKey = useSaveKey();
  const nameOf = (x) => (x ? (locale === "ar" ? x.arName : x.enName) : "");

  // المقاسات (وحدة variants): رقم الموديل اللي شبكة مقاساته مفتوحة
  const [sizePick, setSizePick] = useState(null);
  const [items, setItems] = useState(() =>
    booking && !source
      ? bookingLines(booking)
      : rentCar && !source
        ? [lineFromProduct(rentCar.product, rentCar.product.units[0].unit.id, 1)]
        : savedLines(source),
  );
  const [discount, setDiscount] = useState(() =>
    source
      ? { type: source.discountType, value: source.discountValue }
      : { type: "amount", value: 0 },
  );
  // كروت الهدايا (وحدة giftCards): برّه طرق الدفع العادية [{ code, amount, remaining }]
  const [gifts, setGifts] = useState(() =>
    sale
      ? sale.payments
          .filter((p) => p.paymentMethod?.type === "gift")
          .map((p) => ({ code: p.reference, amount: p.amount, remaining: null }))
      : [],
  );
  const [payments, setPayments] = useState(() =>
    sale
      ? sale.payments
          .filter((p) => p.paymentMethod?.type !== "gift")
          .map((p) => ({
          key: newPaymentKey(),
          paymentMethodId: p.paymentMethodId,
          amount: p.amount,
          reference: p.reference ?? "",
          auto: false,
        }))
      : null,
  );
  const [saving, setSaving] = useState(null);
  // المتابعة الدورية (وحدة followUps): نافذة التجديد وقت الحفظ { list, resolve }
  const followUpsOn = useModule("followUps");
  const [renewAsk, setRenewAsk] = useState(null);
  // السيارة (وحدة vehicles - الورش): فاتورة البيع بس (مش عرض السعر)
  const vehiclesOn = useModule("vehicles") && !isQuotation;
  // المندوب (وحدة salesReps): الافتراضي = المستخدم نفسه لو مندوب،
  // والتغيير بصلاحية اختيار المندوب (من غيرها السيرفر بيحط الافتراضي)
  const repsOn = useModule("salesReps");
  const canAssignRep = useCan()("salesReps.assign");
  const currentUser = useCurrentUser();
  // (التعديل / التحويل من عرض سعر: مندوب المستند المحفوظ)
  const defaultRepId =
    sale || quotation
      ? ((sale ?? quotation).salesRepId ?? undefined)
      : isSalesRep(currentUser)
        ? currentUser.id
        : undefined;
  const savedVehicle = sale?.vehicleId
    ? {
        id: sale.vehicleId,
        plateNo: sale.vehiclePlate,
        vehicleType: sale.vehicleType,
      }
    : null;
  const [vehicle, setVehicle] = useState(savedVehicle);
  const customerId = Form.useWatch("customerId", form);
  const odometer = Form.useWatch("odometer", form);
  const saleDay = Form.useWatch("date", form) ?? today();
  const customer = customers.find((c) => c.id === customerId);
  // نوع فاتورة التصدير من العميل: له معرّف ← ضريبية / مالوش ← مبسطة
  // (التعديل: زي ما اتحفظت)
  const exportKind = sale
    ? (sale.exportKind ?? "standard")
    : customer
      ? exportKindOf(customer)
      : null;
  const exportMissing = exportMode
    ? exportBuyerMissing(customer, exportKind)
    : [];
  const todayDay = today();

  // عروض الولاء للعميل (كل كام مرة ← مرة مجانية) - عرض السعر من غيرها
  const loyalty = useLoyalty(
    isQuotation ? null : customerId,
    promotions,
    sale?.id,
  );

  // الكوبون والكاش باك (وحدات coupons / cashback) - فاتورة البيع بس
  // (التعديل: كوبون الفاتورة والمصروف فيها من الكاش باك)
  const rewards = useSaleRewards(
    isQuotation ? null : customerId,
    sale
      ? {
          customerId: sale.customerId,
          coupon: sale.couponCode ? sale.coupon : null,
          cashbackUse: sale.cashbackUsed ?? 0,
        }
      : null,
  );
  const rewardArgs = rewards.calcArgs;
  // كود كرت هدية اتمسح في بحث الأصناف: رسالة بدل إضافة صنف
  const giftCodeCheck = useGiftCodeCheck(rewards.giftOn && !isQuotation);
  const rewardsOn = !isQuotation;

  // العروض الشغالة بتنزل لوحدها (نفس حساب السيرفر)
  const { lines, totals, invoicePromo, loyaltyInfo, cashbackMax, rewardBase } = useMemo(() => {
    const applied = applyPromotions({
      items: exportMode
        ? items.map((l) => ({ ...l, taxRate: 0, taxMode: "exclusive" }))
        : items,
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
    const base = round(plain.totals.subtotal - plain.totals.itemsDiscount, decimals);
    const max =
      rewardsOn && rewards.available > 0
        ? calcInvoice({ ...args, ...rewardArgs(base, rewards.available) }).totals
            .cashbackDiscount
        : 0;
    return {
      ...(rewardsOn ? calcInvoice({ ...args, ...rewardArgs(base) }) : plain),
      invoicePromo: applied.invoicePromo,
      loyaltyInfo: applied.loyaltyInfo,
      cashbackMax: max,
      rewardBase: base,
    };
  }, [
    items,
    discount,
    decimals,
    promotions,
    exportMode,
    loyalty,
    rewardsOn,
    rewards.available,
    rewardArgs,
  ]);
  // ربح الفاتورة قبل الإتمام (إعداد عام + صلاحية تقرير الأرباح):
  // شاشة البيع بس (والتصدير معاها) - مش عرض السعر ومش الكاشير
  const canProfit = useCan()("reports.profit");
  const invoiceProfit =
    showInvoiceProfit && canProfit && !isQuotation
      ? calcInvoiceProfit({ revenue: totals.net, lines, decimals })
      : null;
  // شاشة العميل الخلفية: إجمالي الفاتورة بس، في البيع والتصدير
  // (عرض السعر مش بيع على الكاونتر فمش بيتبعت) - بعد الحفظ النموذج
  // بيتصفّر فترجع 0.00، والخروج من الشاشة بيصفّرها من الـ hook
  useCustomerDisplay(isQuotation ? null : customerDisplay, totals.total);
  const giftSum = round(gifts.reduce((s, g) => s + (Number(g.amount) || 0), 0), decimals);
  // المطلوب بطرق الدفع العادية (بعد كروت الهدايا)
  const payDue = round(Math.max(0, totals.total - giftSum), decimals);
  const hasLinePromo = lines.some((l) => l.promo);

  // نزول جدول الأصناف لآخر صنف اتضاف (أو للصنف اللي كميته زادت)
  const itemsScroll = useScrollToLine();

  // ---------- الأصناف ----------
  // options.serial: الرقم التسلسلي اللي اتمسح (القطعة بتتضاف برقمها)
  const addProduct = (product, unitId, options = {}) => {
    // المقاسات (وحدة variants): الموديل ← شبكة المقاسات
    if (product.sizePick) return setSizePick(product.sizePick);
    const addQty = options.qty > 0 ? options.qty : 1;
    const uid = unitId ?? product.exactUnitId ?? product.units[0].unit.id;
    const serial = !isQuotation ? (options.serial ?? null) : null;
    if (serial && serialInLines(items, product.id, serial.serial))
      return message.warning(tSerial("DuplicateInList"));
    // عرض السعر كمان: تنبيه بس (العرض بيتعمل عادي)
    stockElsewhere.check(product, neededBase(items, product, uid, addQty));
    // تتبع الصلاحية: تنبيه المنتهي / القريب من الانتهاء
    if (!isQuotation) warnExpiry(product, options.batch);
    const batch = !isQuotation ? (options.batch ?? null) : null;
    const existing =
      !allowDuplicateLines &&
      items.find((l) => l.productId === product.id && l.unitId === uid);
    setItems((prev) => {
      const found =
        !allowDuplicateLines &&
        prev.find((l) => l.productId === product.id && l.unitId === uid);
      if (found) {
        return prev.map((l) =>
          l === found
            ? {
                ...l,
                qty: round(l.qty + addQty, 3),
                ...(serial ? { serials: [...(l.serials ?? []), serial] } : {}),
                ...(batch ? { batchIds: addBatchPick(l.batchIds, batch, addQty) } : {}),
              }
            : l,
        );
      }
      const line = lineFromProduct(product, uid, addQty);
      if (serial) line.serials = [serial];
      if (batch) line.batchIds = addBatchPick([], batch, addQty);
      return [...prev, line];
    });
    itemsScroll.scrollToLine(existing ? existing.key : null);
  };
  // البند الحر: سطر جديد دايماً بوصف فاضي يتكتب (الوحدة والسعر من السطر)
  const addFreeLine = (product) => {
    setItems((prev) => [...prev, { ...lineFromProduct(product, product.units[0].unit.id, 1, 0), arName: "", enName: "" }]);
    itemsScroll.scrollToLine(null);
  };
  const updateLine = (key, patch) =>
    setItems((prev) =>
      prev.map((l) => (l.key === key ? { ...l, ...patch } : l)),
    );
  // تعديل إجمالي السطر (بصلاحية editLineTotal): يكتب الإجمالي النهائي
  // فيتحسب سعر البيع عكسيًا للسطر ده في الفاتورة دي بس،
  // من غير ما سعر الصنف في شاشة الأصناف يتغيّر
  const [totalDraft, setTotalDraft] = useState({});
  // التطبيق الفعلي: بيتحسب السعر عكسيًا من الإجمالي المكتوب.
  // بيتنادى مع كل ضغطة زر (مباشر من غير Enter) ومرة أخيرة عند
  // Enter/الخروج من الخانة للتثبيت النهائي بنفس الحل الدقيق
  const applyLineTotal = (l, raw) => {
    if (raw == null || raw === "" || !(Number(raw) > 0)) return;
    const estimate = priceFromLineTotal({
      total: raw,
      qty: l.qty,
      discountType: l.discountType,
      discountValue: l.discountValue,
      invoiceDiscount: l.invoiceDiscount ?? 0,
      taxRate: exportMode ? 0 : l.taxRate,
      taxMode: exportMode ? "exclusive" : l.taxMode,
      decimals,
    });
    if (!estimate) return;
    // الحل النهائي بحساب الفاتورة كاملة (نفس خطوات الشاشة والسيرفر):
    // خصم الفاتورة/الكوبون/الكاش باك بيتوزعوا من جديد مع كل سعر،
    // فالإجمالي اللي يظهر بعد التعديل = اللي هيتحفظ ويتبعت للهيئة
    const index = items.findIndex((x) => x.key === l.key);
    const lineTotalAt = (price) => {
      const nextItems = items.map((x) =>
        x.key === l.key ? { ...x, price } : x,
      );
      const applied = applyPromotions({
        items: exportMode
          ? nextItems.map((x) => ({ ...x, taxRate: 0, taxMode: "exclusive" }))
          : nextItems,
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
      if (!rewardsOn) return calcInvoice(args).lines[index]?.total ?? 0;
      const plain = calcInvoice(args);
      const base = round(
        plain.totals.subtotal - plain.totals.itemsDiscount,
        decimals,
      );
      return (
        calcInvoice({ ...args, ...rewardArgs(base) }).lines[index]?.total ?? 0
      );
    };
    const result = solvePriceForLineTotal({
      total: raw,
      initialPrice: estimate.price,
      lineTotalAt,
      decimals,
    });
    if (result) updateLine(l.key, { price: result.price });
  };
  // الكتابة: المسودة بتفضل زي ما اتكتبت بالظبط (الخانة ما بتتفرمتش
  // والمؤشر ما بيتحركش)، والسعر والإجماليات بيتحدثوا لحظيًا تحتها.
  // المسح الكامل بيخلي الخانة فاضية لحد ما يكتب رقم جديد، والقيم
  // غير الصالحة (فاضي/صفر) ما بتغيّرش السعر
  const changeLineTotal = (l, v) => {
    setTotalDraft((prev) => ({ ...prev, [l.key]: v }));
    applyLineTotal(l, v);
  };
  const commitLineTotal = (l) => {
    const raw = totalDraft[l.key];
    setTotalDraft((prev) => {
      const next = { ...prev };
      delete next[l.key];
      return next;
    });
    applyLineTotal(l, raw);
  };
  const changeUnit = (line, unitId) => {
    const unit = line.units.find((u) => u.unit.id === unitId);
    updateLine(line.key, {
      unitId,
      price: unit?.price ?? line.price,
      listPrice: unit?.price ?? line.price,
    });
  };
  const factorOf = (l) =>
    l.units.find((u) => u.unit.id === l.unitId)?.factor ?? 1;

  // ---------- معاينة قبل الحفظ ----------
  const buildPreview = (ctx) => {
    if (!items.length) return null;
    const header = form.getFieldsValue();
    const cust = customers.find((c) => c.id === header.customerId);
    const pay = isQuotation
      ? { payments: [], remainingAmount: 0 }
      : previewPayments(
          payments,
          [...methods, creditMethod].filter(Boolean),
          totals.total,
        );
    return {
      preview: true,
      type: isQuotation ? "quotation" : "sale",
      isExport: exportMode,
      exportKind: exportMode ? exportKind : null,
      number: isEdit ? source.number : ctx.number,
      docCode: isEdit ? source.docCode : ctx.docCode,
      date:
        header.date && header.date !== todayDay
          ? header.date
          : new Date().toISOString(),
      validUntil: header.validUntil,
      branch: ctx.branch,
      createdBy: ctx.user,
      customer: cust ? { phone: cust.phone } : null,
      customerArName: cust?.arName ?? header.customerName ?? null,
      customerEnName: cust?.enName ?? header.customerName ?? null,
      customerTaxNo: cust?.taxNo ?? null,
      vehiclePlate: vehicle?.plateNo ?? null,
      vehicleType: vehicle?.vehicleType ?? null,
      odometer: vehicle ? (header.odometer ?? null) : null,
      notes: header.notes,
      items: previewItems(lines),
      ...previewTotals(totals),
      ...pay,
      changeAmount: 0,
      tenderedAmount: 0,
      zatcaDocument: null,
    };
  };

  // ---------- الحفظ ----------
  const resetAll = () => {
    form.resetFields();
    setVehicle(savedVehicle);
    setItems(savedLines(source));
    setDiscount(
      source
        ? { type: source.discountType, value: source.discountValue }
        : { type: "amount", value: 0 },
    );
    setPayments(null);
    // المؤشر يرجع لخانة الباركود
    window.dispatchEvent(new Event("product-picker:focus"));
  };

  // بعد الحفظ: الشاشة ترجع فاضية (لو المستخدم فتح "جديد" تاني يلاقيها جاهزة)
  // Next يحتفظ بالصفحة السابقة في الخلفية، فلازم نفضّيها بنفسنا
  const clearForm = () => {
    form.resetFields();
    setVehicle(null);
    setItems([]);
    stockElsewhere.reset();
    setDiscount({ type: "amount", value: 0 });
    setPayments(null);
    setSaving(null);
    // الفاتورة اللي بعدها: المؤشر في خانة الباركود
    window.dispatchEvent(new Event("product-picker:focus"));
  };

  const save = async (how) => {
    let header;
    try {
      header = await form.validateFields();
    } catch {
      return;
    }
    if (!items.length) return message.error(tAlerts("NoItems"));
    if (items.some((l) => !(l.qty > 0)))
      return message.error(tP("QtyRequired"));
    // الوحدة متقبلش كسور (حبة) والكمية فيها كسر
    const badQty = items.find((l) => lineQtyProblem(l));
    if (badQty)
      return message.error(
        `${tAlerts(qtyProblemKey(lineQtyProblem(badQty)))}: ${nameOf(badQty)}`,
      );

    // الأرقام التسلسلية: الإلزام مفعّل والسطر ناقصه أرقام
    const shortLine = !isQuotation
      ? items.find((l) => serialsShort(l, factorOf(l), serialRequired))
      : null;
    if (shortLine)
      return message.error(
        tSerial("MissingForItem", { name: nameOf(shortLine) }),
      );

    const itemsPayload = items.map((l) => ({
      productId: l.productId,
      unitId: l.unitId,
      qty: Number(l.qty),
      price: Number(l.price) || 0,
      discountType: l.discountType,
      discountValue: Number(l.discountValue) || 0,
      note: l.note?.trim() || null,
      // البند الحر: الوصف
      ...(isFreeLine(l) ? { name: l.arName?.trim() || null } : {}),
      // عرض السعر من غير أرقام تسلسلية أو ضمان
      ...(isQuotation
        ? {}
        : {
            serials: l.serials ?? [],
            batchIds: (l.batchIds ?? []).map(({ batchId, qty }) => ({
              batchId,
              qty,
            })),
            warrantyMonths: l.warrantyMonths ?? null,
            job: l.job ?? null,
            followUp: l.followUpDays > 0 ? (l.followUp ?? null) : null,
            change:
              vehiclesOn && vehicle
                ? lineChangeValue(l, { odometer, day: saleDay })
                : null,
          }),
    }));
    // المتابعة محتاجة عميل مسجّل
    if (!isQuotation && !header.customerId && items.some((l) => l.followUp))
      return message.error(tAlerts("FollowUpNeedsCustomer"));
    if (exportMode && !header.customerId)
      return message.error(tAlerts("ExportCustomerRequired"));
    const common = {
      customerId: header.customerId ?? null,
      ...(repsOn && canAssignRep
        ? { salesRepId: header.salesRepId ?? null }
        : {}),
      discountType: discount.type,
      discountValue: Number(discount.value) || 0,
      notes: header.notes,
      items: itemsPayload,
    };

    let res;
    setSaving(how);
    if (isQuotation) {
      const payload = {
        ...common,
        customerName: header.customerName,
        validUntil: header.validUntil,
      };
      res = isEdit
        ? await updateQuotationAction({ ...payload, id: quotation.id })
        : await createQuotationAction(payload);
    } else {
      if (payments === null && payDue > 0) {
        setSaving(null);
        return message.error(tP("ChoosePaymentMethod"));
      }
      if ((payments ?? []).some((p) => !(p.amount > 0))) {
        setSaving(null);
        return message.error(tP("PaymentAmountRequired"));
      }
      const paid = round(
        (payments ?? []).reduce((s, p) => s + (Number(p.amount) || 0), 0) + giftSum,
        decimals,
      );
      if (paid > totals.total) {
        setSaving(null);
        return message.error(tP("PaidExceedsTotal"));
      }
      if (paid < totals.total && !header.customerId) {
        setSaving(null);
        return message.error(tAlerts("CustomerRequiredForCredit"));
      }
      // فاتورة جديدة لعميل عنده متابعات: علاقة الفاتورة بكل متابعة
      // (لا علاقة / تسجيل في السجل فقط / تسجيل وتجديد)
      let renewFollowUpIds = [];
      let logFollowUpIds = [];
      if (!sale && header.customerId && followUpsOn) {
        const r = await customerActiveFollowUpsAction(header.customerId);
        const list = r.success ? r.data : [];
        if (list.length) {
          const picked = await new Promise((resolve) =>
            setRenewAsk({ list, resolve }),
          );
          setRenewAsk(null);
          if (picked === null) return setSaving(null);
          renewFollowUpIds = picked.renew;
          logFollowUpIds = picked.log;
        }
      }
      const payload = {
        ...common,
        renewFollowUpIds,
        logFollowUpIds,
        ...(vehiclesOn
          ? {
              vehicleId: vehicle?.id ?? null,
              odometer: vehicle ? (header.odometer ?? null) : null,
            }
          : {}),
        source: "invoice",
        isExport: exportMode,
        date: perms.changeDate ? header.date : undefined,
        deliveryDate: header.deliveryDate || null,
        quotationId: converting ? quotation.id : undefined,
        claimId: claim && !sale ? claim.id : undefined,
        bookingId: booking && !sale ? booking.id : undefined,
        zatcaSend: zatcaOn ? zatcaSend : undefined,
        payments: (payments ?? []).map((p) => ({
          paymentMethodId: p.paymentMethodId,
          amount: Number(p.amount),
          reference: p.reference,
        })),
        // الكوبون والكاش باك وكروت الهدايا
        ...rewards.payload(totals, rewardBase),
        giftCards: gifts.map((g) => ({ code: g.code, amount: Number(g.amount) })),
      };
      res = sale
        ? await updateSaleAction({ ...payload, id: sale.id })
        : await saveKey.send(createSaleAction, payload);
    }

    if (!res.success) {
      setSaving(null);
      applyFieldErrors(form, res.fieldErrors, tAlerts);
      return showActionError(res, tAlerts, locale);
    }
    // التعديل: صفحة المستند / الجديد: الشاشة بتفضل جاهزة لمستند جديد
    // (حفظ وطباعة: المستند بيتطبع في تبويب جديد)
    const editing = isQuotation
      ? Boolean(quotation && !converting)
      : Boolean(sale);
    if (isQuotation) {
      const text = t("QuotationSaved", {
        number: formatDocNo("quotation", res.data.number, res.data.docCode),
      });
      const path = `/invoices/quotations/${res.data.id}`;
      if (editing) {
        message.success(text);
        router.push(`${path}${printQuery(how)}`);
      } else
        setPrintJob({
          kind: "quotation",
          id: res.data.id,
          mode: how,
          text: text,
          seq: Date.now(),
        });
      clearForm();
    } else {
      const text = t(sale ? "SaleUpdated" : "SaleSaved", {
        number: saleDocNo("sale", res.data.number, res.data.docCode),
      });
      showZatcaResult(res.data.zatca, { t: tZ });
      const path = `/invoices/sales/${res.data.id}`;
      if (editing) {
        message.success(text);
        router.push(`${path}${printQuery(how)}`);
      } else
        setPrintJob({
          kind: "sale",
          id: res.data.id,
          mode: how,
          text: text,
          seq: Date.now(),
        });
      clearForm();
    }
  };

  // ---------- جدول الأصناف ----------
  const columns = [
    {
      title: "#",
      key: "i",
      width: 40,
      align: "center",
      render: (_, __, i) => i + 1,
    },
    {
      title: tP("Item"),
      key: "name",
      width: 175,
      render: (_, l) => {
        const need = l.qty * factorOf(l);
        const short = !isQuotation && l.stock != null && need > l.stock + 1e-9;
        return (
          <div>
            <div className="pur-line__name">
              {/* البند الحر: الوصف بيتكتب هنا */}
              {isFreeLine(l) ? (
                <Input
                  size="small"
                  autoFocus={!l.arName}
                  maxLength={150}
                  placeholder={t("FreeLineName")}
                  value={l.arName}
                  status={l.arName?.trim() ? undefined : "warning"}
                  onChange={(e) => updateLine(l.key, { arName: e.target.value, enName: e.target.value })}
                />
              ) : (
                nameOf(l)
              )}{" "}
              {l.promo && (
                <Tag color="magenta" icon={<GiftOutlined />}>
                  {nameOf(l.promo)}
                </Tag>
              )}
            </div>
            <div className="pur-line__code">
              <bdi>{l.code}</bdi>
              {showItemStock && l.stock != null && (
                <Tooltip title={t("StockInBranch")}>
                  <Tag
                    className="ms-2"
                    color={short ? "red" : l.stock > 0 ? "green" : "default"}
                    icon={short ? <WarningOutlined /> : null}
                  >
                    {Number(l.stock.toFixed(3))}
                  </Tag>
                </Tooltip>
              )}
            </div>
            <LineNoteEditor
              value={l.note}
              onChange={(note) => updateLine(l.key, { note })}
            />
            {!isQuotation && (
              <LineSerials
                line={l}
                factor={factorOf(l)}
                onChange={(patch) => updateLine(l.key, patch)}
              />
            )}
            {!isQuotation && (
              <LineJob
                line={l}
                onChange={(patch) => updateLine(l.key, patch)}
              />
            )}
            {vehiclesOn && vehicle && (
              <LineChange
                line={l}
                odometer={odometer}
                day={saleDay}
                onChange={(patch) => updateLine(l.key, patch)}
              />
            )}
            {!isQuotation && (
              <LineFollowUp
                line={l}
                customer={customer}
                onChange={(patch) => updateLine(l.key, patch)}
              />
            )}
          </div>
        );
      },
    },
    {
      title: tP("Unit"),
      key: "unit",
      width: 95,
      render: (_, l) => (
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
      ),
    },
    {
      title: tP("Qty"),
      key: "qty",
      width: 95,
      render: (_, l) => (
        <>
          <ScanSafeNumber
            field="qty"
            positive
            size="small"
            style={{ width: "100%" }}
            min={0}
            precision={3}
            controls={false}
            value={l.qty}
            status={l.qty > 0 && !lineQtyProblem(l) ? undefined : "error"}
            onChange={(v) => updateLine(l.key, { qty: v ?? 0 })}
            formatter={(v) => (v === "" || v == null ? "" : String(Number(v)))}
          />
          {/* م² ↔ كرتونة (السيراميك) + زرار التقريب */}
          <LineConversion
            line={l}
            onRound={(qty) => updateLine(l.key, { qty })}
          />
        </>
      ),
    },
    ...(showItemStock
      ? [
          {
            title: t("StockBalance"),
            key: "stock",
            width: 92,
            align: "center",
            render: (_, l) => {
              if (l.stock == null) return "—";
              const neededBase = items
                .filter((x) => x.productId === l.productId)
                .reduce((s, x) => s + Number(x.qty || 0) * factorOf(x), 0);
              const b = stockBalance({
                stock: l.stock,
                neededBase,
                factor: factorOf(l),
              });
              return (
                <Tooltip title={`${t("StockInBranch")}: ${b.stockBase} — ${t("StockRemaining")}: ${b.remainingBase}`}>
                  <div
                    style={{
                      fontWeight: 800,
                      color: b.short
                        ? C.dangerText
                        : b.remainingBase > 0
                          ? C.successText
                          : C.warningText,
                    }}
                  >
                    {b.remainingInUnit}
                    <div className="pur-line__code" style={{ fontWeight: 400 }}>
                      {b.stockInUnit}
                    </div>
                  </div>
                </Tooltip>
              );
            },
          },
        ]
      : []),
    {
      title: (
        <span>
          {t("Price")} {!perms.changePrice && <LockOutlined />}
        </span>
      ),
      key: "price",
      width: 95,
      render: (_, l) => (
        <div>
          <ScanSafeNumber
            field="price"
            size="small"
            style={{ width: "100%" }}
            min={0}
            precision={decimals}
            controls={false}
            disabled={!perms.changePrice}
            value={l.price}
            onChange={(v) => updateLine(l.key, { price: v ?? 0 })}
          />
          <div className="pur-line__code">
            {l.taxMode === "inclusive" ? t("InclTax") : t("ExclTax")}
          </div>
          {l.itemDiscount > 0 && l.qty > 0 && (
            <div className="sale-price-after">
              {t("AfterDiscount")}:{" "}
              <b>{money((l.gross - l.itemDiscount) / l.qty)}</b>
            </div>
          )}
        </div>
      ),
    },
    ...(perms.discount || hasLinePromo
      ? [
          {
            title: tP("Discount"),
            key: "discount",
            width: 175,
            render: (_, l) =>
              l.promo ? (
                <div className="text-center">
                  <Tag color="magenta" icon={<GiftOutlined />}>
                    {t("PromoDiscount")}
                  </Tag>
                  <div>
                    <b>-{money(l.itemDiscount)}</b>
                  </div>
                </div>
              ) : !perms.discount ? (
                "—"
              ) : (
                <DiscountInput
                  type={l.discountType}
                  value={l.discountValue}
                  onChange={(type, value) =>
                    updateLine(l.key, {
                      discountType: type,
                      discountValue: value,
                    })
                  }
                />
              ),
          },
        ]
      : []),
    {
      title: tP("TaxRate"),
      key: "rate",
      width: 55,
      align: "center",
      render: (_, l) => `${l.taxRate}%`,
    },
    {
      title: tP("Net"),
      key: "net",
      width: 80,
      align: "end",
      render: (_, l) => money(l.net),
    },
    {
      title: tP("Tax"),
      key: "tax",
      width: 75,
      align: "end",
      render: (_, l) => money(l.tax),
    },
    {
      title: tP("Total"),
      key: "total",
      width: 90,
      align: "end",
      render: (_, l) =>
        perms.editLineTotal && !l.promo ? (
          <ScanSafeNumber
            field="price"
            size="small"
            style={{ width: "100%" }}
            min={0}
            precision={decimals}
            controls={false}
            value={
              Object.prototype.hasOwnProperty.call(totalDraft, l.key)
                ? totalDraft[l.key]
                : l.total
            }
            onChange={(v) => changeLineTotal(l, v)}
            onPressEnter={() => commitLineTotal(l)}
            onBlur={() => commitLineTotal(l)}
          />
        ) : (
          <b>{money(l.total)}</b>
        ),
    },
    {
      title: "",
      key: "del",
      width: 40,
      align: "center",
      render: (_, l) => (
        <Button
          type="text"
          danger
          size="small"
          icon={<DeleteOutlined />}
          onClick={() =>
            setItems((prev) => prev.filter((x) => x.key !== l.key))
          }
        />
      ),
    },
  ];
  const TABLE_WIDTH = columns.reduce((s, c) => s + c.width, 0);

  const title = isQuotation
    ? isEdit
      ? `${t("EditQuotation")} ${formatDocNo("quotation", quotation.number, quotation.docCode)}`
      : t("NewQuotation")
    : sale
      ? `${t("EditSale")} ${saleDocNo("sale", sale.number, sale.docCode)}${exportMode ? ` — ${t("Export")}` : ""}`
      : converting
        ? `${t("NewSale")} — ${t("FromQuotation")} ${formatDocNo("quotation", quotation.number, quotation.docCode)}`
        : claim && !sale
          ? `${t("NewSale")} — ${t("FromClaim")} ${formatDocNo("claim", claim.number, claim.docCode)}`
          : booking
            ? `${t("NewSale")} — ${formatDocNo("booking", booking.number, booking.docCode)}`
            : exportMode
              ? t("NewExportSale")
              : t("NewSale");

  const plus15 = () => {
    const d = new Date();
    d.setDate(d.getDate() + 15);
    return dayOf(d);
  };

  return (
    <div className="pur pur-doc">
      <SavedDocPrint job={printJob} onClose={() => setPrintJob(null)} />
      <PageHeader
        className="mb-2"
        title={
          isEdit ? (
            title
          ) : (
            <span className="flex flex-wrap items-center gap-3">
              {title} <NextDocNo type={isQuotation ? "quotation" : "sale"} />
            </span>
          )
        }
        extra={
          <Space wrap>
            {/* فتح الدرج يدوي (فاتورة البيع بس، مش عرض السعر) */}
            {!isQuotation && <OpenDrawerButton />}
            <InvoiceSearchButton kind={isQuotation ? "quotation" : "sale"} />
          </Space>
        }
      />

      {exportMode && (
        <Alert
          className="mb-3"
          type="info"
          showIcon
          title={t("ExportHint")}
          action={
            exportKind && (
              <Tag color={exportKind === "standard" ? "blue" : "default"}>
                {t(
                  exportKind === "standard"
                    ? "ExportStandard"
                    : "ExportSimplified",
                )}
              </Tag>
            )
          }
        />
      )}

      {!isQuotation && shift && (
        <Alert
          className="mb-3"
          type="info"
          showIcon
          title={t("OnShift", { number: formatDocNo("shift", shift.number, shift.docCode) })}
        />
      )}

      <Card size="small" className="mb-3">
        <Form
          form={form}
          layout="vertical"
          requiredMark={false}
          initialValues={{
            customerId:
              source?.customerId ??
              followUp?.customerId ??
              booking?.customerId ??
              undefined,
            customerName:
              isQuotation && !source?.customerId
                ? source?.customerArName
                : undefined,
            notes: source?.notes ?? "",
            salesRepId: defaultRepId,
            odometer: sale?.odometer ?? undefined,
            date: sale ? dayOf(sale.date) : todayDay,
            deliveryDate: sale?.deliveryDate ? dbDateToDay(sale.deliveryDate) : undefined,
            validUntil: isQuotation
              ? (quotation?.validUntil ?? plus15())
              : undefined,
          }}
        >
          <Row gutter={[12, 0]}>
            <Col xs={24} md={8}>
              <Form.Item label={t("Customer")}>
                <Space.Compact style={{ width: "100%" }}>
                  <Form.Item name="customerId" noStyle>
                    <Select
                      showSearch
                      allowClear
                      optionFilterProp="label"
                      placeholder={t("CashCustomer")}
                      style={{ width: "100%" }}
                      options={customers.map((c) => ({
                        value: c.id,
                        label: `${c.code} - ${nameOf(c)}${c.phone ? ` (${c.phone})` : ""}`,
                      }))}
                    />
                  </Form.Item>
                  {/* إضافة عميل جديد من غير ما تسيب الفاتورة */}
                  <QuickAddParty
                    kind="customers"
                    onCreated={(c) => {
                      setAddedParties((prev) => [...prev, c]);
                      form.setFieldValue("customerId", c.id);
                    }}
                  />
                </Space.Compact>
              </Form.Item>
            </Col>
            {isQuotation && !customerId && (
              <Col xs={24} md={6}>
                <Form.Item name="customerName" label={t("CustomerNameFree")}>
                  <Input maxLength={255} />
                </Form.Item>
              </Col>
            )}
            {isQuotation ? (
              <Col xs={12} md={4}>
                <Form.Item
                  name="validUntil"
                  label={t("ValidUntil")}
                  rules={[
                    { required: true, message: tAlerts("RequiredField") },
                  ]}
                >
                  <DayPicker min={todayDay} />
                </Form.Item>
              </Col>
            ) : (
              <Col xs={12} md={4}>
                <Form.Item
                  name="date"
                  label={
                    <span>
                      {t("Date")} {!perms.changeDate && <LockOutlined />}
                    </span>
                  }
                >
                  <DayPicker disabled={!perms.changeDate} max={todayDay} />
                </Form.Item>
              </Col>
            )}
            {!isQuotation && (showDeliveryDate || sale?.deliveryDate) && (
              <Col xs={12} md={4}>
                <Form.Item name="deliveryDate" label={t("DeliveryDate")}>
                  <DayPicker allowClear />
                </Form.Item>
              </Col>
            )}
            {/* المندوب (وحدة salesReps): للعمولة - ممكن يكون غير اللي بيعمل الفاتورة */}
            {repsOn && (
              <Col xs={12} md={4}>
                <Form.Item
                  name="salesRepId"
                  label={
                    <span>
                      {t("SalesRep")} {!canAssignRep && <LockOutlined />}
                    </span>
                  }
                >
                  <Select
                    showSearch
                    allowClear
                    disabled={!canAssignRep}
                    optionFilterProp="label"
                    placeholder={t("NoSalesRep")}
                    options={salesReps.map((r) => ({
                      value: r.id,
                      label: nameOf(r),
                    }))}
                  />
                </Form.Item>
              </Col>
            )}
            <Col
              xs={24}
              // عرض السعر من غير عميل مسجّل + المندوب: الملاحظات في سطر لوحدها
              md={isQuotation && !customerId ? (repsOn ? 24 : 6) : 8}
            >
              <Form.Item name="notes" label={t("Notes")} className="mb-2">
                <Input.TextArea
                  rows={1}
                  autoSize={{ minRows: 1, maxRows: 3 }}
                  maxLength={isQuotation ? 1000 : 500}
                />
              </Form.Item>
            </Col>
          </Row>
          {/* السيارة + قراءة العداد (وحدة vehicles - الورش) */}
          {vehiclesOn && (
            <Row gutter={[12, 0]}>
              <Col xs={24} md={8}>
                <Form.Item label={t("Vehicle")}>
                  <VehiclePicker
                    value={vehicle}
                    customers={customers}
                    customerId={customerId}
                    onChange={(v) => {
                      setVehicle(v);
                      // السيارة ليها عميل والفاتورة لسه من غير عميل
                      if (v?.customerId && !form.getFieldValue("customerId"))
                        form.setFieldValue("customerId", v.customerId);
                    }}
                  />
                </Form.Item>
              </Col>
              {vehicle && (
                <Col xs={12} md={4}>
                  <Form.Item
                    name="odometer"
                    label={t("Odometer")}
                    tooltip={t("OdometerHint")}
                  >
                    <InputNumber
                      min={0}
                      max={9999999}
                      precision={0}
                      controls={false}
                      style={{ width: "100%" }}
                      formatter={(v) =>
                        v === "" || v == null
                          ? ""
                          : Number(v).toLocaleString("en")
                      }
                      parser={(v) => (v ?? "").replace(/[^\d]/g, "")}
                    />
                  </Form.Item>
                </Col>
              )}
            </Row>
          )}
          {customer && (
            <div className="pur-supplier">
              {customer.taxNo ? (
                <span>
                  {t("CustomerVat")}: <bdi>{customer.taxNo}</bdi> —{" "}
                  {t("StandardInvoice")}
                </span>
              ) : (
                <span>{t("SimplifiedInvoice")}</span>
              )}
            </div>
          )}
          {customer && !isQuotation && !exportMode && (
            <CustomerB2BAlert customer={customer} />
          )}
          {/* عروض الولاء: مجانية في الفاتورة دي / فاضل كام */}
          {!isQuotation && <LoyaltyHint info={loyaltyInfo} />}
          {exportMode && customer && exportMissing.length > 0 && (
            <Alert
              type="warning"
              showIcon
              className="mt-2"
              title={t("ExportCustomerIncomplete")}
              description={exportMissing
                .map((k) => tZ(`missing.${k}`))
                .join(listSep(locale))}
            />
          )}
        </Form>
      </Card>

      <Card size="small" className="mb-3 pur-doc__items" ref={itemsScroll.ref}>
        <div className="pur-add-bar">
          <div className="pur-add-bar__search">
            <ProductPicker
              autoFocus
              onAdd={addProduct}
              searchAction={searchSaleProductsAction}
              onUnknownCode={giftCodeCheck}
            />
          </div>
          {/* البند الحر: وصف يتكتب في السطر (مش صنف متسجل) */}
          <FreeLineButton side="sale" onAdd={addFreeLine} />
          <ProductBrowser
            categories={categories}
            onAdd={addProduct}
            browseAction={browseSaleProductsAction}
            defaultPrice={(unit) => unit.price}
            priceLabel={t("Price")}
            showLastCost={false}
          />
          {sizePick && (
            <SizePickerModal
              modelId={sizePick}
              onClose={() => setSizePick(null)}
              onPick={(v) => {
                setSizePick(null);
                addProduct(v, v.units[0].unit.id);
              }}
            />
          )}
        </div>
        <Table
          className="mt-2 pur-doc__table"
          size="small"
          bordered
          rowKey="key"
          columns={columns}
          dataSource={lines}
          pagination={false}
          tableLayout="fixed"
          scroll={{ x: TABLE_WIDTH }}
          locale={{ emptyText: tP("NoItemsYet") }}
        />
      </Card>

      <Row gutter={[12, 12]} className="pur-doc__bottom">
        {!isQuotation && (
          <Col xs={24} lg={14}>
            <Card size="small" title={tP("Payments")} className="h-full">
              <PaymentsEditor
                methods={methods}
                creditMethod={creditMethod}
                allowCredit={Boolean(perms.credit && customerId)}
                total={payDue}
                value={payments}
                onChange={setPayments}
                creditLabel={t("CreditOnCustomer")}
              />
              {rewards.giftOn && (
                <GiftCardsPay
                  value={gifts}
                  onChange={setGifts}
                  due={payDue}
                />
              )}
              {!customerId && (
                <div className="pur-line__code mt-2">
                  {t("CashCustomerHint")}
                </div>
              )}
            </Card>
          </Col>
        )}
        <Col xs={24} lg={isQuotation ? { span: 10, offset: 14 } : 10}>
          <Card size="small" title={tP("Totals")} className="h-full">
            {invoicePromo ? (
              <Alert
                className="mb-2"
                type="success"
                showIcon
                icon={<GiftOutlined />}
                title={t("InvoicePromoApplied", {
                  name: nameOf(invoicePromo),
                  value:
                    invoicePromo.discountType === "percent"
                      ? `${invoicePromo.value}%`
                      : money(invoicePromo.value),
                })}
              />
            ) : (
              perms.discount && (
                <div className="pur-invoice-discount">
                  <span>{tP("InvoiceDiscount")}</span>
                  <DiscountInput
                    type={discount.type}
                    value={discount.value}
                    onChange={(type, value) => setDiscount({ type, value })}
                  />
                </div>
              )
            )}
            {/* الكوبون والكاش باك (فاتورة البيع) */}
            {rewardsOn && rewards.on && (
              <div className="mb-2">
                <RewardsButton rewards={rewards} disabled={!items.length} />
                <div className="rw-sum mt-2">
                  <RewardsSummary rewards={rewards} totals={totals} base={rewardBase} />
                </div>
                <RewardsModal
                  rewards={rewards}
                  customerId={customerId}
                  cashbackMax={cashbackMax}
                />
              </div>
            )}
            <TotalsSummary totals={totals} taxMode="exclusive" />
            {invoiceProfit && (
              <div
                className="mt-2 flex items-center justify-between rounded-md px-3 py-2"
                style={{
                  background: C.bg,
                  border: `1px solid ${invoiceProfit.profit < 0 ? C.dangerText : C.successText}`,
                  color:
                    invoiceProfit.profit < 0 ? C.dangerText : C.successText,
                  fontWeight: 800,
                  fontSize: 16,
                }}
              >
                <span>
                  {t("InvoiceProfit")}{" "}
                  <Tag color={invoiceProfit.profit < 0 ? "red" : "green"}>
                    {invoiceProfit.profit < 0
                      ? t("LossMaking")
                      : t("ProfitMaking")}
                  </Tag>
                </span>
                <bdi>
                  {money(invoiceProfit.profit)} ({invoiceProfit.margin}%)
                </bdi>
              </div>
            )}
          </Card>
        </Col>
      </Row>

      <Card size="small" className="mt-3 pur-doc__actions">
        <Space wrap>
          {zatcaOn && (
            <Tooltip title={tZ("SendOnSaveHint")}>
              <Space size={6} className="me-2">
                <Switch
                  checked={zatcaSend}
                  onChange={setZatcaSend}
                  disabled={Boolean(saving)}
                />
                <span>{tZ("SendToZatcaNow")}</span>
              </Space>
            </Tooltip>
          )}
          <PreviewBeforeSave
            kind={isQuotation ? "quotation" : "sale"}
            buildDoc={buildPreview}
          />
          <Button
            type="primary"
            size="large"
            icon={<SaveOutlined />}
            loading={saving === "save"}
            disabled={Boolean(saving)}
            onClick={() => save("save")}
          >
            {isQuotation ? t("SaveQuotation") : t("SaveSale")}
          </Button>
          <SavePrintButtons onSave={save} saving={saving} />
          <Button
            onClick={resetAll}
            size="large"
            danger
            icon={<ClearOutlined />}
            disabled={Boolean(saving)}
          >
            {tP("Reset")}
          </Button>
        </Space>
      </Card>
      {renewAsk && (
        <RenewFollowUpsModal
          list={renewAsk.list}
          preselected={followUp?.id ? [followUp.id] : []}
          onDone={renewAsk.resolve}
        />
      )}
    </div>
  );
}
