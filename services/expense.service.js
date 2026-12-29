import "server-only";
import { prisma } from "@/lib/prisma";
import { AppError } from "@/lib/errors";
import { can } from "@/lib/permissions";
import { dayEnd, dayOf, dayStart } from "@/lib/dates";
import {
  createVoucher,
  updateVoucher,
  deleteVoucher,
  getExpenseCategories,
} from "./voucher.service";
import { logAudit } from "@/lib/audit";

// ============================================================
// المصروفات: شاشة مبسطة فوق سندات الصرف ببنود المصروفات
// - الحقول: بند + مبلغ + تاريخ + سبب + كاش/شبكة، بدون ضريبة خالص
// - محاسبياً هي سند صرف (partyType=expense): بتخصم من الكاش/الشبكة
//   (والدرج لو كاشير)، وبتظهر في الأرباح والخسائر وكشف الحساب
//   كبند مصروف، ومش سند عميل/مورد
// - سندات سلف/مرتبات الموظفين بتظهر هنا للعرض بس، وتتعدل من شاشة الموظفين
// ============================================================

const branchScope = (user) =>
  can(user, "allBranches.view") ? {} : { branchId: user.branch.id };

// طرق الدفع المسموحة للمصروف: كاش أو شبكة بس
async function assertCashOrNetwork(paymentMethodId) {
  const method = await prisma.paymentMethod.findFirst({
    where: { id: paymentMethodId ?? -1, isActive: true },
    select: { id: true, type: true },
  });
  if (!method || !["cash", "card"].includes(method.type)) {
    throw new AppError("ExpenseMethodCashNetwork", null, {
      paymentMethodId: "ExpenseMethodCashNetwork",
    });
  }
  return method;
}

export async function getExpenseOptions() {
  const [categories, methods] = await Promise.all([
    getExpenseCategories({ activeOnly: true }),
    prisma.paymentMethod.findMany({
      where: { isActive: true, type: { in: ["cash", "card"] } },
      orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
      select: { id: true, arName: true, enName: true, type: true, requiresReference: true },
    }),
  ]);
  return { categories, methods };
}

const toVoucher = (d) => ({
  requestId: d.requestId,
  type: "payment",
  partyType: "expense",
  expenseCategoryId: d.expenseCategoryId,
  paymentMethodId: d.paymentMethodId,
  amount: d.amount,
  date: d.date,
  notes: d.reason ?? null,
});

export async function createExpense(d, user) {
  await assertCashOrNetwork(d.paymentMethodId);
  return createVoucher(toVoucher(d), user, "expenses");
}

// التعديل/الحذف من شاشة المصروفات على سندات المصروفات بس (مش سندات موردين)
async function assertExpenseVoucher(id, user) {
  const v = await prisma.voucher.findFirst({
    where: { id, type: "payment", partyType: "expense", ...branchScope(user) },
    select: { id: true },
  });
  if (!v) throw new AppError("VoucherNotFound");
}

export async function updateExpense(d, user) {
  await assertExpenseVoucher(d.id, user);
  await assertCashOrNetwork(d.paymentMethodId);
  const { requestId, ...rest } = toVoucher(d);
  const updated = await updateVoucher({ id: d.id, ...rest }, user, "expenses");
  await logAudit(user, "update", "expense", d.id, {
    amount: d.amount, expenseCategoryId: d.expenseCategoryId, paymentMethodId: d.paymentMethodId,
  });
  return updated;
}

export async function deleteExpense(id, user) {
  await assertExpenseVoucher(id, user);
  const deleted = await deleteVoucher(id, user, "expenses");
  await logAudit(user, "delete", "expense", id);
  return deleted;
}

// قائمة/تقرير المصروفات لفترة + فلاتر بند/طريقة دفع + إجماليات
export async function listExpenses(
  { from, to, expenseCategoryId, paymentMethodId } = {},
  user,
) {
  const where = {
    type: "payment",
    partyType: "expense",
    ...branchScope(user),
    ...(from || to
      ? {
          date: {
            ...(from ? { gte: dayStart(from) } : {}),
            ...(to ? { lte: dayEnd(to) } : {}),
          },
        }
      : {}),
    ...(expenseCategoryId ? { expenseCategoryId } : {}),
    ...(paymentMethodId ? { paymentMethodId } : {}),
  };
  const [rows, agg, byCategory, byMethod] = await Promise.all([
    prisma.voucher.findMany({
      where,
      orderBy: [{ date: "desc" }, { id: "desc" }],
      take: 5000,
      select: {
        id: true,
        number: true,
        docCode: true,
        amount: true,
        date: true,
        notes: true,
        expenseCategoryId: true,
        paymentMethodId: true,
        expenseCategory: { select: { arName: true, enName: true } },
        paymentMethod: { select: { arName: true, enName: true, type: true } },
        branch: { select: { arName: true, enName: true } },
        createdBy: { select: { arFullname: true, enFullname: true } },
        // سند سلفة/مرتب: للعرض بس هنا
        employeeMovement: { select: { id: true } },
        payrollPayment: { select: { id: true } },
        payrollPayment2: { select: { id: true } },
      },
    }),
    prisma.voucher.aggregate({
      where,
      _sum: { amount: true },
      _count: { _all: true },
    }),
    prisma.voucher.groupBy({
      by: ["expenseCategoryId"],
      where,
      _sum: { amount: true },
      _count: { _all: true },
    }),
    prisma.voucher.groupBy({
      by: ["paymentMethodId"],
      where,
      _sum: { amount: true },
      _count: { _all: true },
    }),
  ]);
  const catIds = byCategory.map((g) => g.expenseCategoryId).filter(Boolean);
  const methodIds = byMethod.map((g) => g.paymentMethodId).filter(Boolean);
  const [cats, methods] = await Promise.all([
    catIds.length
      ? prisma.expenseCategory.findMany({
          where: { id: { in: catIds } },
          select: { id: true, arName: true, enName: true },
        })
      : [],
    methodIds.length
      ? prisma.paymentMethod.findMany({
          where: { id: { in: methodIds } },
          select: { id: true, arName: true, enName: true, type: true },
        })
      : [],
  ]);
  const catMap = new Map(cats.map((c) => [c.id, c]));
  const methodMap = new Map(methods.map((m) => [m.id, m]));
  const out = rows.map((r) => ({
    ...r,
    amount: Number(r.amount),
    day: dayOf(r.date),
    payrollLinked: Boolean(r.employeeMovement || r.payrollPayment || r.payrollPayment2),
    employeeMovement: undefined,
    payrollPayment: undefined,
    payrollPayment2: undefined,
  }));
  return {
    rows: out,
    // الإجمالي والعدد من قاعدة البيانات لكل الفترة (مش من الصفوف المعروضة بس)
    total: Number(agg._sum.amount ?? 0),
    count: agg._count._all,
    byCategory: byCategory
      .map((g) => ({
        category: catMap.get(g.expenseCategoryId) ?? null,
        total: Number(g._sum.amount ?? 0),
        count: g._count._all,
      }))
      .sort((a, b) => b.total - a.total),
    byMethod: byMethod
      .map((g) => ({
        method: methodMap.get(g.paymentMethodId) ?? null,
        total: Number(g._sum.amount ?? 0),
        count: g._count._all,
      }))
      .sort((a, b) => b.total - a.total),
  };
}
