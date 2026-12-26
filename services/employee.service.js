import "server-only";
import { prisma } from "@/lib/prisma";
import { AppError } from "@/lib/errors";
import { can } from "@/lib/permissions";
import { dayOf, dayToDateTime, dayToDbDate, dbDateToDay, today } from "@/lib/dates";
import { calcPayroll, absenceAmount } from "@/lib/payroll-calc";
import { createVoucher, updateVoucher, deleteVoucher } from "./voucher.service";
import { logAudit } from "@/lib/audit";

// ============================================================
// الموظفون والمرتبات (وحدة employees - تُفعَّل من لوحة التحكم)
// - السلفة: فلوس بتخرج وقتها بسند صرف ببند "سلف الموظفين" (كاش/شبكة)
// - صرف المرتب: سند صرف واحد بالصافي ببند "مرتبات الموظفين"
//   الصافي خصم منه السلف أصلاً، فإجمالي الخروج = سلف + صافي، مفيش ازدواج
// - بعد صرف مرتب الشهر: حركات الشهر تتقفل (إلغاء الصرف يفتحها تاني)
// ============================================================

const n = (v) => (v == null ? 0 : Number(v));
const branchScope = (user) =>
  can(user, "allBranches.view") ? {} : { branchId: user.branch.id };
const empScope = (user) =>
  can(user, "allBranches.view") ? {} : { employee: { branchId: user.branch.id } };

// بند المصروف التلقائي (بيتنشأ أول مرة لو مش موجود)
async function payrollCategory(arName, enName) {
  const existing = await prisma.expenseCategory.findFirst({
    where: { OR: [{ arName }, { enName }] },
    select: { id: true, isActive: true },
  });
  if (existing) {
    if (!existing.isActive) {
      await prisma.expenseCategory.update({
        where: { id: existing.id },
        data: { isActive: true },
      });
    }
    return existing.id;
  }
  const created = await prisma.expenseCategory.create({
    data: { arName, enName },
    select: { id: true },
  });
  return created.id;
}
const advancesCategory = () => payrollCategory("سلف الموظفين", "Employee advances");
const salariesCategory = () => payrollCategory("مرتبات الموظفين", "Employee salaries");

// طريقة دفع كاش/شبكة/تحويل (للسلفة وجزء المرتب وصرف المرتب)
async function assertCashOrNetwork(paymentMethodId) {
  const method = await prisma.paymentMethod.findFirst({
    where: { id: paymentMethodId ?? -1, isActive: true },
    select: { id: true, type: true },
  });
  if (!method || !["cash", "card", "transfer"].includes(method.type)) {
    throw new AppError("ExpenseMethodCashNetwork", null, {
      paymentMethodId: "ExpenseMethodCashNetwork",
    });
  }
  return method;
}

export async function getPayrollOptions(user) {
  const [branches, methods] = await Promise.all([
    prisma.branch.findMany({
      where: branchScope(user),
      orderBy: { id: "asc" },
      select: { id: true, arName: true, enName: true },
    }),
    prisma.paymentMethod.findMany({
      where: { isActive: true, type: { in: ["cash", "card", "transfer"] } },
      orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
      select: { id: true, arName: true, enName: true, type: true },
    }),
  ]);
  return { branches, methods };
}

// ------------------------------------------------------------
// الموظفون
// ------------------------------------------------------------
const empSelect = {
  id: true,
  name: true,
  mobile: true,
  job: true,
  branchId: true,
  branch: { select: { arName: true, enName: true } },
  hireDate: true,
  baseSalary: true,
  allowances: true,
  isActive: true,
  notes: true,
};
const empOut = (e) => ({
  ...e,
  hireDate: e.hireDate ? dbDateToDay(e.hireDate) : null,
  baseSalary: n(e.baseSalary),
  allowances: n(e.allowances),
});

export async function listEmployees(user, { q = "", branchId } = {}) {
  const query = q.trim();
  const rows = await prisma.employee.findMany({
    where: {
      ...branchScope(user),
      ...(branchId ? { branchId } : {}),
      ...(query
        ? {
            OR: [
              { name: { contains: query } },
              { mobile: { contains: query } },
              { job: { contains: query } },
            ],
          }
        : {}),
    },
    orderBy: [{ isActive: "desc" }, { name: "asc" }],
    select: empSelect,
  });
  return rows.map(empOut);
}

export async function saveEmployee(d, user) {
  if (!can(user, "allBranches.view") && d.branchId !== user.branch.id) {
    throw new AppError("Forbidden");
  }
  const branch = await prisma.branch.findUnique({
    where: { id: d.branchId },
    select: { id: true },
  });
  if (!branch) throw new AppError("BranchNotFound");
  const data = {
    name: d.name,
    mobile: d.mobile ?? null,
    job: d.job ?? null,
    branchId: d.branchId,
    hireDate: d.hireDate ? dayToDbDate(d.hireDate) : null,
    baseSalary: d.baseSalary ?? 0,
    allowances: d.allowances ?? 0,
    isActive: d.isActive ?? true,
    notes: d.notes ?? null,
  };
  if (d.id) {
    const existing = await prisma.employee.findFirst({
      where: { id: d.id, ...branchScope(user) },
      select: { id: true },
    });
    if (!existing) throw new AppError("EmployeeNotFound");
    const updated = await prisma.employee.update({
      where: { id: d.id },
      data,
      select: empSelect,
    });
    return empOut(updated);
  }
  const created = await prisma.employee.create({ data, select: empSelect });
  return empOut(created);
}

export async function deleteEmployee(id, user) {
  const existing = await prisma.employee.findFirst({
    where: { id, ...branchScope(user) },
    select: { id: true, _count: { select: { movements: true, payments: true } } },
  });
  if (!existing) throw new AppError("EmployeeNotFound");
  if (existing._count.movements || existing._count.payments) {
    throw new AppError("EmployeeInUse");
  }
  await prisma.employee.delete({ where: { id } });
  return { deleted: 1 };
}

// ------------------------------------------------------------
// الحركات الشهرية (سلفة / خصم / إضافي / مكافأة / غياب)
// ------------------------------------------------------------
async function getEmployeeInScope(id, user) {
  const emp = await prisma.employee.findFirst({
    where: { id, ...branchScope(user) },
    select: empSelect,
  });
  if (!emp) throw new AppError("EmployeeNotFound");
  return empOut(emp);
}

async function assertMonthOpen(employeeId, month) {
  const paid = await prisma.payrollPayment.findUnique({
    where: { employeeId_month: { employeeId, month } },
    select: { id: true },
  });
  if (paid) throw new AppError("PayrollAlreadyPaid");
}

export async function listMovements(user, { month, employeeId } = {}) {
  const rows = await prisma.employeeMovement.findMany({
    where: {
      ...empScope(user),
      ...(month ? { month } : {}),
      ...(employeeId ? { employeeId } : {}),
    },
    orderBy: [{ date: "desc" }, { id: "desc" }],
    take: 2000,
    select: {
      id: true,
      employeeId: true,
      employee: { select: { name: true, branch: { select: { arName: true, enName: true } } } },
      type: true,
      month: true,
      date: true,
      amount: true,
      days: true,
      reason: true,
      voucherId: true,
      voucher: { select: { docCode: true, number: true, paymentMethodId: true } },
      createdBy: { select: { arFullname: true, enFullname: true } },
    },
  });
  // شهور اتصرف مرتبها (الحركات مقفولة)
  const paid = await prisma.payrollPayment.findMany({
    where: { ...(month ? { month } : {}), ...empScope(user) },
    select: { employeeId: true, month: true },
  });
  const paidSet = new Set(paid.map((p) => `${p.employeeId}:${p.month}`));
  return rows.map((r) => ({
    ...r,
    amount: n(r.amount),
    days: r.days == null ? null : n(r.days),
    day: dayOf(r.date),
    locked: paidSet.has(`${r.employeeId}:${r.month}`),
  }));
}

export async function saveMovement(d, user) {
  const emp = await getEmployeeInScope(d.employeeId, user);
  await assertMonthOpen(d.employeeId, d.month);
  const day = d.date ?? today();
  if (day > today()) throw new AppError("FutureDate", null, { date: "FutureDate" });

  // المبلغ: الغياب بيتحسب من الراتب اليومي، وغيره لازم مبلغ موجب
  let amount;
  if (d.type === "absence") {
    if (!d.days) throw new AppError("RequiredField", null, { days: "RequiredField" });
    amount = absenceAmount(emp.baseSalary, emp.allowances, d.days);
  } else {
    amount = Number(d.amount) || 0;
    if (!(amount > 0)) {
      throw new AppError("MustBePositive", null, { amount: "MustBePositive" });
    }
  }

  // أجزاء المرتب مينفعش تعدّي الصافي المستحق (المتبقي مينفعش يبقى سالب)
  {
    const others = await prisma.employeeMovement.findMany({
      where: {
        employeeId: d.employeeId,
        month: d.month,
        ...(d.id ? { id: { not: d.id } } : {}),
      },
      select: { type: true, amount: true },
    });
    const calc = calcPayroll(emp, [
      ...others.map((m) => ({ type: m.type, amount: n(m.amount) })),
      { type: d.type, amount },
    ]);
    if (calc.partials > Math.max(calc.net, 0) + 0.005) {
      throw new AppError("PayrollPartialExceeds", null, { amount: "PayrollPartialExceeds" });
    }
  }

  const existing = d.id
    ? await prisma.employeeMovement.findFirst({
        where: { id: d.id, ...empScope(user) },
        select: { id: true, type: true, month: true, employeeId: true, voucherId: true },
      })
    : null;
  if (d.id && !existing) throw new AppError("MovementNotFound");
  if (existing) await assertMonthOpen(existing.employeeId, existing.month);

  // السلفة/جزء المرتب: سند صرف فوري (إنشاء/تعديل/حذف مع الحركة)
  // السلفة ببند سلف الموظفين، وجزء المرتب ببند مرتبات الموظفين
  let voucherId = existing?.voucherId ?? null;
  if (d.type === "advance" || d.type === "partial") {
    await assertCashOrNetwork(d.paymentMethodId);
    const voucherData = {
      type: "payment",
      partyType: "expense",
      expenseCategoryId:
        d.type === "advance" ? await advancesCategory() : await salariesCategory(),
      paymentMethodId: d.paymentMethodId,
      amount,
      date: day,
      notes:
        d.reason ??
        (d.type === "advance" ? `سلفة - ${emp.name}` : `جزء من مرتب ${d.month} - ${emp.name}`),
    };
    if (voucherId) {
      await updateVoucher({ id: voucherId, ...voucherData }, user, null, {
        internal: true,
        allowPayroll: true,
      });
    } else {
      const created = await createVoucher(
        { ...voucherData, requestId: d.requestId },
        user,
        "expenses",
      );
      voucherId = created.id;
    }
  } else if (voucherId) {
    // كانت سلفة وبقت حركة تانية: سند السلفة يتحذف (الفلوس ترجع)
    await deleteVoucher(voucherId, user, null, { internal: true, allowPayroll: true });
    voucherId = null;
  }

  const data = {
    employeeId: d.employeeId,
    type: d.type,
    month: d.month,
    date: day === today() ? new Date() : dayToDateTime(day),
    amount,
    days: d.type === "absence" ? d.days : null,
    reason: d.reason ?? null,
    voucherId,
  };
  if (existing) {
    const updated = await prisma.employeeMovement.update({
      where: { id: existing.id },
      data,
      select: { id: true },
    });
    await logAudit(user, "update", "employeeMovement", existing.id, {
      employeeId: data.employeeId, type: data.type, month: data.month, amount,
    });
    return updated;
  }
  return prisma.employeeMovement.create({
    data: { ...data, createdById: user.id },
    select: { id: true },
  });
}

export async function deleteMovement(id, user) {
  const existing = await prisma.employeeMovement.findFirst({
    where: { id, ...empScope(user) },
    select: { id: true, employeeId: true, month: true, voucherId: true },
  });
  if (!existing) throw new AppError("MovementNotFound");
  await assertMonthOpen(existing.employeeId, existing.month);
  if (existing.voucherId) {
    await deleteVoucher(existing.voucherId, user, null, {
      internal: true,
      allowPayroll: true,
    });
  }
  await prisma.employeeMovement.delete({ where: { id } });
  await logAudit(user, "delete", "employeeMovement", id, {
    employeeId: existing.employeeId, month: existing.month, voucherId: existing.voucherId,
  });
  return { deleted: 1 };
}

// ------------------------------------------------------------
// تقرير المرتبات لشهر + الصرف
// ------------------------------------------------------------
export async function payrollReport(user, { month, branchId } = {}) {
  const employees = await prisma.employee.findMany({
    where: {
      ...branchScope(user),
      ...(branchId ? { branchId } : {}),
      // النشطين + اللي ليهم حركات/صرف في الشهر (حتى لو اتوقفوا بعدها)
      OR: [
        { isActive: true },
        { movements: { some: { month } } },
        { payments: { some: { month } } },
      ],
    },
    orderBy: [{ branchId: "asc" }, { name: "asc" }],
    select: empSelect,
  });
  const ids = employees.map((e) => e.id);
  const [movements, payments] = ids.length
    ? await Promise.all([
        prisma.employeeMovement.findMany({
          where: { month, employeeId: { in: ids } },
          select: { employeeId: true, type: true, amount: true },
        }),
        prisma.payrollPayment.findMany({
          where: { month, employeeId: { in: ids } },
          select: {
            employeeId: true,
            net: true,
            paidAt: true,
            voucher: {
              select: {
                docCode: true,
                number: true,
                paymentMethod: { select: { arName: true, enName: true, type: true } },
              },
            },
            voucher2: {
              select: {
                docCode: true,
                number: true,
                paymentMethod: { select: { arName: true, enName: true, type: true } },
              },
            },
          },
        }),
      ])
    : [[], []];
  const byEmp = new Map(ids.map((id) => [id, []]));
  for (const m of movements) byEmp.get(m.employeeId)?.push({ type: m.type, amount: n(m.amount) });
  const payMap = new Map(payments.map((p) => [p.employeeId, p]));

  const rows = employees.map((e) => {
    const emp = empOut(e);
    const calc = calcPayroll(emp, byEmp.get(e.id) ?? []);
    const payment = payMap.get(e.id) ?? null;
    return {
      employee: emp,
      ...calc,
      paid: Boolean(payment),
      paidAt: payment ? dayOf(payment.paidAt) : null,
      paidNet: payment ? n(payment.net) : null,
      voucher: payment?.voucher ?? null,
      voucher2: payment?.voucher2 ?? null,
      // المتبقي للصرف النهائي (بعد أجزاء المرتب) - صفر بعد الصرف الكامل
      remaining: payment ? 0 : calc.remaining,
      status: payment ? "paid" : calc.partials > 0 ? "partial" : "unpaid",
    };
  });
  const totals = rows.reduce(
    (t, r) => ({
      baseSalary: t.baseSalary + r.baseSalary,
      allowances: t.allowances + r.allowances,
      overtime: t.overtime + r.overtime,
      bonus: t.bonus + r.bonus,
      advances: t.advances + r.advances,
      deductions: t.deductions + r.deductions,
      absence: t.absence + r.absence,
      gross: t.gross + r.gross,
      net: t.net + r.net,
      partials: t.partials + r.partials,
      // المصروف فعلاً = أجزاء المرتب + المتبقي اللي اتصرف في الصرف النهائي
      paidNet: t.paidNet + r.partials + (r.paid ? Math.max(r.net - r.partials, 0) : 0),
      unpaidNet: t.unpaidNet + (r.paid ? 0 : Math.max(r.remaining, 0)),
    }),
    {
      baseSalary: 0, allowances: 0, overtime: 0, bonus: 0, advances: 0,
      deductions: 0, absence: 0, partials: 0, gross: 0, net: 0, paidNet: 0, unpaidNet: 0,
    },
  );
  return { month, rows, totals };
}

export async function payPayroll(d, user) {
  const emp = await getEmployeeInScope(d.employeeId, user);
  await assertMonthOpen(d.employeeId, d.month);
  const movements = await prisma.employeeMovement.findMany({
    where: { employeeId: d.employeeId, month: d.month },
    select: { type: true, amount: true },
  });
  const calc = calcPayroll(
    emp,
    movements.map((m) => ({ type: m.type, amount: n(m.amount) })),
  );
  if (calc.net < 0) throw new AppError("PayrollNetNegative");
  const remaining = Math.max(calc.remaining, 0);

  // تقسيم المتبقي: طريقة واحدة أو اتنين (كاش + تحويل/شبكة) مجموعهم = المتبقي
  const splits =
    d.splits?.length
      ? d.splits.map((x) => ({ paymentMethodId: x.paymentMethodId, amount: Math.round(x.amount * 100) / 100 }))
      : remaining > 0
        ? [{ paymentMethodId: d.paymentMethodId, amount: remaining }]
        : [];
  const splitTotal = Math.round(splits.reduce((t, x) => t + x.amount, 0) * 100) / 100;
  if (Math.abs(splitTotal - remaining) > 0.005) {
    throw new AppError("PayrollSplitMismatch");
  }
  for (const x of splits) await assertCashOrNetwork(x.paymentMethodId);

  const voucherIds = [];
  try {
    for (const [i, x] of splits.entries()) {
      const created = await createVoucher(
        {
          requestId: i === 0 ? d.requestId : crypto.randomUUID(),
          type: "payment",
          partyType: "expense",
          expenseCategoryId: await salariesCategory(),
          paymentMethodId: x.paymentMethodId,
          amount: x.amount,
          notes: `مرتب ${d.month} - ${emp.name}`,
        },
        user,
        "expenses",
      );
      voucherIds.push(created.id);
    }
    return await prisma.payrollPayment.create({
      data: {
        employeeId: d.employeeId,
        month: d.month,
        baseSalary: calc.baseSalary,
        allowances: calc.allowances,
        overtime: calc.overtime,
        bonus: calc.bonus,
        advances: calc.advances,
        deductions: calc.deductions,
        absence: calc.absence,
        partials: calc.partials,
        net: calc.net,
        paidAt: new Date(),
        voucherId: voucherIds[0] ?? null,
        voucher2Id: voucherIds[1] ?? null,
        createdById: user.id,
      },
      select: { id: true, net: true },
    });
  } catch (e) {
    for (const id of voucherIds) {
      await deleteVoucher(id, user, null, { internal: true, allowPayroll: true }).catch(() => {});
    }
    if (e?.code === "P2002") throw new AppError("PayrollAlreadyPaid");
    throw e;
  }
}

// إلغاء صرف مرتب: سند الصرف يتحذف (الفلوس ترجع) وحركات الشهر تتفتح
export async function unpayPayroll({ employeeId, month }, user) {
  const payment = await prisma.payrollPayment.findFirst({
    where: { employeeId, month, ...empScope(user) },
    select: { id: true, voucherId: true, voucher2Id: true },
  });
  if (!payment) throw new AppError("PayrollNotPaid");
  for (const id of [payment.voucherId, payment.voucher2Id]) {
    if (id) {
      await deleteVoucher(id, user, null, { internal: true, allowPayroll: true });
    }
  }
  await prisma.payrollPayment.delete({ where: { id: payment.id } });
  return { deleted: 1 };
}
