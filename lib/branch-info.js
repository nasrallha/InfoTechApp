// ============================================================
// بيانات الفرع في الفاتورة/المستند
// العنوان الوطني والتليفون والسجل التجاري: من الفرع، ولو فاضية من بيانات الشركة
// الرقم الضريبي دائماً للشركة (الفروع تحت نفس الرقم)
// ============================================================

const ADDRESS_FIELDS = [
  "buildingNo",
  "street",
  "district",
  "city",
  "postalCode",
  "additionalNo",
];

// الفرع عنده عنوان وطني؟ (أي حقل منه)
const hasAddress = (x) => Boolean(x && ADDRESS_FIELDS.some((f) => x[f]));

// أي قيمة مدخلة تظهر كما هي (سجل/رقم موحد 700/هوية/غيره) بعد قص المسافات
const clean = (v) => {
  const s = v == null ? "" : String(v).trim();
  return s || null;
};

export function documentInfo(company, branch) {
  const source = hasAddress(branch) ? branch : company;
  // الاسم التجاري للفرع (لو موجود) بدل اسم الشركة في رأس المستند
  const trade = Boolean(branch?.arTradeName || branch?.enTradeName);
  return {
    arName: (trade ? branch.arTradeName || branch.enTradeName : company?.arName) || company?.enName || "",
    enName: (trade ? branch.enTradeName || branch.arTradeName : company?.enName) || company?.arName || "",
    // الاسم الرسمي للشركة (بيظهر صغير تحت الاسم التجاري في فواتير المبيعات)
    legalName: trade ? company?.arName || company?.enName || null : null,
    legalEnName: trade ? company?.enName || company?.arName || null : null,
    address: source
      ? {
          buildingNo: source.buildingNo,
          street: source.street,
          district: source.district,
          city: source.city,
          postalCode: source.postalCode,
          additionalNo: source.additionalNo,
        }
      : null,
    phone: branch?.phone || company?.phone || null,
    email: company?.email || null,
    // السجل: الفرع ثم الشركة ثم أي قيمة في معرّف البائع مهما كان نوعه
    // (CRN سجل، رقم موحد 700، هوية وطنية، أو غيره) — تظهر كما هي بدون تحقق
    registrationNo:
      clean(branch?.registrationNo) ||
      clean(company?.registrationNo) ||
      clean(company?.sellerIdNumber),
    taxNo: company?.taxNo || null,
    // شعار الفرع، ولو مالوش: شعار الشركة
    logo: branch?.logo || company?.logo || null,
  };
}

// العنوان في سطر واحد (الموجود فقط)
// additionalLabel: كلمة "رقم فرعي" باللغة المطلوبة
export function addressLine(address, additionalLabel = "رقم فرعي") {
  if (!address) return "";
  return [
    address.buildingNo,
    address.street,
    address.district,
    address.city,
    address.postalCode,
    address.additionalNo && `${additionalLabel} ${address.additionalNo}`,
  ]
    .filter(Boolean)
    .join("، ");
}
