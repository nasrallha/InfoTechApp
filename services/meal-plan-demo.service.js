import "server-only";
import { prisma } from "@/lib/prisma";
import { assertModule } from "@/lib/modules";
import { saveMenuItem } from "./restaurant.service";
import { savePlan } from "./meal-plan.service";

// ============================================================
// بيانات تجريبية للأكل الصحي (للتجربة والعرض):
// أقسام المنيو + أصناف بقيمها الغذائية + 3 باقات ببنودها
// - الموجود بنفس الاسم مش بيتكرر (الزرار ينفع يتداس أكتر من مرة)
// ============================================================

// الأقسام الرئيسية
const CATEGORIES = [
  { key: "main", arName: "وجبات رئيسية", enName: "Main meals" },
  { key: "protein", arName: "بروتين", enName: "Protein" },
  { key: "salads", arName: "سلطات", enName: "Salads" },
  { key: "breakfast", arName: "فطور صحي", enName: "Healthy breakfast" },
  { key: "snacks", arName: "سناك صحي", enName: "Healthy snacks" },
  { key: "drinks", arName: "مشروبات صحية", enName: "Healthy drinks" },
];

// [القسم، عربي، إنجليزي، السعر شامل الضريبة، سعرات، بروتين، كربوهيدرات، دهون]
const ITEMS = [
  ["main", "دجاج مشوي مع أرز بني", "Grilled chicken with brown rice", 35, 520, 42, 55, 12],
  ["main", "لحم مع بطاطا حلوة", "Beef with sweet potato", 42, 580, 40, 50, 20],
  ["main", "سلمون مع كينوا", "Salmon with quinoa", 52, 560, 38, 45, 22],
  ["main", "باستا قمح كامل بالدجاج", "Whole wheat chicken pasta", 34, 540, 36, 62, 12],
  ["protein", "صدر دجاج مشوي 150 جم", "Grilled chicken breast 150 g", 28, 250, 46, 0, 6],
  ["protein", "ستيك لحم مشوي", "Grilled beef steak", 45, 420, 42, 2, 26],
  ["protein", "سلمون مشوي", "Grilled salmon", 55, 380, 36, 0, 24],
  ["protein", "كفتة دجاج بالخضار", "Chicken kofta with vegetables", 30, 320, 34, 10, 14],
  ["salads", "سلطة سيزر دايت", "Diet Caesar salad", 22, 220, 14, 12, 12],
  ["salads", "سلطة كينوا", "Quinoa salad", 24, 260, 9, 32, 10],
  ["salads", "سلطة يونانية", "Greek salad", 20, 180, 6, 10, 13],
  ["breakfast", "شوفان بالفواكه", "Oats with fruits", 16, 310, 10, 52, 7],
  ["breakfast", "أومليت بياض البيض", "Egg white omelette", 18, 160, 22, 4, 5],
  ["breakfast", "زبادي يوناني بالتوت", "Greek yogurt with berries", 15, 190, 15, 20, 5],
  ["snacks", "بروتين بار", "Protein bar", 12, 210, 20, 22, 7],
  ["snacks", "مكسرات نيئة 30 جم", "Raw nuts 30 g", 10, 180, 5, 6, 16],
  ["drinks", "عصير أخضر ديتوكس", "Green detox juice", 14, 120, 2, 26, 1],
  ["drinks", "سموذي بروتين", "Protein smoothie", 18, 240, 25, 28, 4],
  ["drinks", "مياه معدنية", "Mineral water", 2, 0, 0, 0, 0],
];

// الباقات: البنود على الأقسام
const PLANS = [
  {
    arName: "باقة أسبوعية - غداء",
    enName: "Weekly lunch plan",
    price: 230,
    validDays: 7,
    notes: "وجبة رئيسية يومياً لمدة أسبوع",
    buckets: [{ arName: "وجبة رئيسية", enName: "Main meal", qty: 7, cats: ["main", "protein"] }],
  },
  {
    arName: "باقة شهرية - وجبتين يومياً",
    enName: "Monthly two meals plan",
    price: 1500,
    validDays: 30,
    notes: "وجبة رئيسية وسلطة يومياً لمدة شهر",
    buckets: [
      { arName: "وجبة رئيسية", enName: "Main meal", qty: 30, cats: ["main", "protein"] },
      { arName: "سلطة", enName: "Salad", qty: 30, cats: ["salads"] },
    ],
  },
  {
    arName: "باقة شهرية كاملة",
    enName: "Monthly full plan",
    price: 2400,
    validDays: 30,
    notes: "فطور ووجبتين وسناك ومشروب يومياً لمدة شهر",
    buckets: [
      { arName: "فطور", enName: "Breakfast", qty: 30, cats: ["breakfast"] },
      { arName: "وجبة رئيسية", enName: "Main meal", qty: 60, cats: ["main", "protein"] },
      { arName: "سناك", enName: "Snack", qty: 30, cats: ["snacks", "salads"] },
      { arName: "مشروب", enName: "Drink", qty: 30, cats: ["drinks"] },
    ],
  },
];

export async function seedMealPlanDemo(user) {
  await assertModule("mealPlans");
  await assertModule("restaurant");
  const result = { categories: 0, items: 0, plans: 0 };

  // الأقسام: الموجود بالاسم بيتاخد زي ما هو
  const catId = {};
  for (const c of CATEGORIES) {
    const found = await prisma.category.findFirst({
      where: { OR: [{ arName: c.arName }, { enName: c.enName }] },
      select: { id: true },
    });
    if (found) catId[c.key] = found.id;
    else {
      const created = await prisma.category.create({
        data: { arName: c.arName, enName: c.enName, parentId: null, isActive: true },
        select: { id: true },
      });
      catId[c.key] = created.id;
      result.categories++;
    }
  }

  // أصناف المنيو (صنف خدمة + صنف مطعم) + القيم الغذائية
  for (const [cat, arName, enName, price, calories, protein, carbs, fat] of ITEMS) {
    const exists = await prisma.product.findFirst({
      where: { OR: [{ arName }, { enName }] },
      select: { id: true },
    });
    if (exists) continue;
    const { productId } = await saveMenuItem(
      {
        productId: null,
        code: null,
        arName,
        enName,
        categoryId: catId[cat],
        price,
        isActive: true,
        priceIncludesTax: true,
        image: null,
        removeImage: false,
        sortOrder: 0,
        isTobacco: false,
        askPieces: false,
        sizes: [],
        groupIds: [],
        channelPrices: [],
      },
      user,
    );
    await prisma.product.update({
      where: { id: productId },
      data: { calories, protein, carbs, fat },
    });
    result.items++;
  }

  // الباقات
  for (const p of PLANS) {
    const exists = await prisma.mealPlan.findFirst({
      where: { OR: [{ arName: p.arName }, { enName: p.enName }] },
      select: { id: true },
    });
    if (exists) continue;
    await savePlan({
      id: null,
      arName: p.arName,
      enName: p.enName,
      price: p.price,
      priceIncludesTax: true,
      validDays: p.validDays,
      isActive: true,
      notes: p.notes,
      buckets: p.buckets.map((b) => ({
        arName: b.arName,
        enName: b.enName,
        qty: b.qty,
        categoryIds: b.cats.map((k) => catId[k]),
        productIds: [],
      })),
    });
    result.plans++;
  }

  return result;
}
