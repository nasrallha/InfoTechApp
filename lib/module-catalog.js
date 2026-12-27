// ============================================================
// وحدات الأنشطة (المصدر الوحيد): كل وحدة = شاشات وصلاحيات خاصة بنشاط معين
// - النشاط في لوحة التحكم بيحدد وحداته، والشركة ليها استثناءات
// - الوحدات المفعّلة بتتكتب في نسخة الاشتراك (subscription.modules)
// - الوحدة المقفولة: شاشاتها وحقولها بتختفي، وصلاحياتها مقفولة على الكل
//   (حتى مالك البرنامج، لأنها شكل النشاط مش قيد اشتراك)
// - لوحة التحكم بتقرا الملف ده (شاشة الأنشطة والشركات)
// ⚠ الملف ده من غير imports (اللوحة بتشغّله لوحده)
// ============================================================
export const MODULE_CATALOG = [
  {
    key: "serials",
    ar: "الأرقام التسلسلية والضمان",
    en: "Serial numbers and warranty",
    permissions: ["serials.view", "serials.warranties"],
  },
  {
    key: "warrantyClaims",
    ar: "طلبات الضمان والصيانة",
    en: "Warranty claims and repairs",
    permissions: [
      "warrantyClaims.view",
      "warrantyClaims.create",
      "warrantyClaims.update",
      "warrantyClaims.deliver",
      "warrantyClaims.cancel",
    ],
  },
  {
    key: "technicians",
    ar: "مقدمو الخدمة والعمولات (فني / عاملة / حلاق / معالج)",
    en: "Service providers & commissions",
    permissions: [
      "technicians.view",
      "technicians.create",
      "technicians.update",
      "technicians.delete",
      "technicians.jobs",
      "technicians.commissions",
    ],
  },
  {
    key: "salesReps",
    ar: "المناديب والعمولات (مندوب الفاتورة ونسبته وتقرير العمولات)",
    en: "Sales reps & commissions",
    permissions: ["salesReps.rep", "salesReps.assign", "salesReps.commissions"],
  },
  {
    key: "maintenanceContracts",
    ar: "عقود الصيانة الدورية",
    en: "Periodic maintenance contracts",
    permissions: [
      "maintenanceContracts.view",
      "maintenanceContracts.create",
      "maintenanceContracts.update",
      "maintenanceContracts.cancel",
      "maintenanceContracts.visits",
    ],
  },
  {
    key: "followUps",
    ar: "المتابعة الدورية (الفلاتر والتحلية)",
    en: "Periodic follow-ups (filters)",
    permissions: ["followUps.view", "followUps.update"],
  },
  {
    key: "vehicles",
    ar: "السيارات (الورش): اللوحة والعداد وتغيير الزيت",
    en: "Vehicles (workshops): plate, odometer, oil change",
    permissions: [
      "vehicles.view",
      "vehicles.create",
      "vehicles.update",
      "vehicles.delete",
    ],
  },
  {
    key: "bookings",
    ar: "الحجوزات والمواعيد (الكوافير / الحلاق / المساج) + لينك الحجز",
    en: "Bookings & appointments (salon / barber / massage) + booking link",
    permissions: [
      "bookings.view",
      "bookings.create",
      "bookings.update",
      "bookings.cancel",
    ],
  },
  {
    key: "variants",
    ar: "المقاسات والألوان (الملابس والأحذية)",
    en: "Sizes and colors (clothing & shoes)",
    // من غير صلاحيات خاصة: توليد المقاسات بصلاحية إضافة الأصناف
    permissions: [],
  },
  {
    key: "laundry",
    ar: "المغسلة: القطع والخدمات والأسعار والإضافات",
    en: "Laundry: items, services, prices and add-ons",
    permissions: [
      "laundry.view",
      "laundry.manage",
      "laundryOrders.view",
      "laundryOrders.create",
      "laundryOrders.update",
      "laundryOrders.cancel",
      "laundrySubscriptions.view",
      "laundrySubscriptions.create",
      "laundrySubscriptions.cancel",
    ],
  },
  {
    key: "restaurant",
    ar: "المطعم والمقهى: الأحجام والإضافات والتطبيقات والتوصيل",
    en: "Restaurant & café: sizes, modifiers, delivery apps and drivers",
    permissions: ["restaurant.view", "restaurant.manage", "restaurant.cancelOrder", "restaurant.fees"],
  },
  {
    key: "realEstate",
    ar: "تأجير العقارات: الوحدات والعقود والدفعات وفواتيرها",
    en: "Real estate rental: units, contracts, installments and invoices",
    permissions: [
      "realEstate.view",
      "realEstate.manage",
      "realEstate.reports",
      "rentContracts.view",
      "rentContracts.create",
      "rentContracts.update",
      "rentContracts.terminate",
      "rentContracts.invoice",
      "rentContracts.delete",
      "rentContracts.cancelInvoice",
      "rentContracts.editInvoice",
    ],
  },
  {
    key: "tailoring",
    ar: "الخياط: المقاسات وتفاصيل التفصيل وطلبات التفصيل",
    en: "Tailoring: measurements, styles and tailoring orders",
    permissions: [
      "tailoring.view",
      "tailoring.manage",
      "tailoring.measurements",
      "tailoring.reports",
      "tailorOrders.view",
      "tailorOrders.create",
      "tailorOrders.update",
      "tailorOrders.deliver",
      "tailorOrders.collect",
      "tailorOrders.delete",
      "tailorOrders.cancel",
    ],
  },
  // فواتير التصدير (عميل خارج المملكة بضريبة صفرية): ميزة إضافية تتفعّل للشركة اللي محتاجاها
  {
    key: "exportInvoices",
    ar: "فواتير التصدير (عميل خارج المملكة بضريبة صفرية)",
    en: "Export invoices (customers outside KSA, zero-rated)",
    permissions: [],
  },
  {
    key: "contracting",
    ar: "المقاولات: العقود والمستخلصات وأوامر التغيير والمقاولون الآخرون",
    en: "Contracting: contracts, payment certificates, change orders and other contractors",
    permissions: [
      "contracting.view",
      "contracting.manage",
      "contracting.reports",
      "constructionContracts.view",
      "constructionContracts.create",
      "constructionContracts.update",
      "constructionContracts.delete",
      "constructionContracts.changeOrders",
      "constructionContracts.invoice",
      "constructionContracts.editInvoice",
      "constructionContracts.cancelInvoice",
      "constructionContracts.payments",
    ],
  },
  // تأجير السيارات: السيارة صنف خدمة بوحدات إيجار، والفاتورة بتأجّرها لحد «تم الاستلام»
  {
    key: "carRental",
    ar: "تأجير السيارات: بيانات السيارات وحالتها والاستلام",
    en: "Car rental: cars, their status and returns",
    permissions: ["carRental.view", "carRental.receive", "carRental.manage"],
  },
  // الأكل الصحي والرجيم: باقات بأعداد (وجبات / أقسام / أصناف) بتتباع بفاتورة،
  // والصرف منها في الكاشير بإيصال استهلاك + الملف الصحي ومتابعة الوزن
  {
    key: "mealPlans",
    ar: "الأكل الصحي والرجيم: الباقات والاشتراكات والملف الصحي",
    en: "Healthy food & diet: meal plans, subscriptions and health profile",
    permissions: [
      "mealPlans.view",
      "mealPlans.manage",
      "mealPlans.subscriptions",
      "mealPlans.health",
      "mealPlans.reports",
    ],
  },
  // الولاء والقسائم: ميزات لأي نشاط بتتفعّل للشركة اللي عايزاها
  // الكاش باك: نسبة من الفاتورة رصيد للعميل بيخصمه من فواتيره الجاية
  {
    key: "cashback",
    ar: "الكاش باك: رصيد للعميل من مشترياته يخصمه من فواتيره القادمة",
    en: "Cashback: customer credit from purchases, redeemed on later invoices",
    permissions: ["cashback.view", "cashback.manage"],
  },
  // كوبونات الخصم: كود بخصم على الفاتورة (التسويق والعروض)
  {
    key: "coupons",
    ar: "كوبونات الخصم: كود بخصم على الفاتورة بشروط وعدد استخدام",
    en: "Discount coupons: codes with invoice discounts, conditions and usage limits",
    permissions: ["coupons.view", "coupons.create", "coupons.update", "coupons.delete"],
  },
  // كروت الهدايا: رصيد مدفوع مقدماً بكود، بيتصرف كطريقة دفع
  {
    key: "giftCards",
    ar: "كروت الهدايا: كرت مدفوع مقدماً بكود يُصرف كطريقة دفع",
    en: "Gift cards: prepaid cards with a code, redeemed as a payment method",
    permissions: ["giftCards.view", "giftCards.sell", "giftCards.cancel", "giftCards.manage"],
  },
  // الموظفون والمرتبات: بيانات الموظفين والسلف والخصومات وتقرير وصرف المرتبات
  {
    key: "employees",
    ar: "الموظفون والمرتبات: الموظفون والسلف والخصومات وتقرير وصرف المرتبات",
    en: "Employees & payroll: employees, advances, deductions and payroll report/payment",
    permissions: [
      "employees.view",
      "employees.create",
      "employees.update",
      "employees.delete",
      "employees.movements",
      "employees.movementUpdate",
      "employees.movementDelete",
      "employees.payroll",
      "employees.pay",
    ],
  },
];

// صلاحيات الوحدات المقفولة (modules: مصفوفة مفاتيح الوحدات المفعّلة)
export function moduleBlockedPermissions(modules) {
  const on = new Set(Array.isArray(modules) ? modules : []);
  return MODULE_CATALOG.filter((m) => !on.has(m.key)).flatMap(
    (m) => m.permissions,
  );
}
