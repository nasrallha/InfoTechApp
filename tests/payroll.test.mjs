// اختبارات حساب المرتبات (lib/payroll-calc.js)
import { test } from "node:test";
import assert from "node:assert/strict";
import { calcPayroll, absenceAmount } from "../lib/payroll-calc.js";

test("مرتب بدون حركات: الأساسي + البدلات", () => {
  const p = calcPayroll({ baseSalary: 3000, allowances: 500 }, []);
  assert.equal(p.gross, 3500);
  assert.equal(p.net, 3500);
});

test("إضافي ومكافأة يزودوا، سلفة وخصم وغياب ينقصوا", () => {
  const p = calcPayroll({ baseSalary: 3000, allowances: 500 }, [
    { type: "overtime", amount: 200 },
    { type: "bonus", amount: 100 },
    { type: "advance", amount: 1000 },
    { type: "deduction", amount: 50 },
    { type: "absence", amount: 116.67 },
  ]);
  assert.equal(p.gross, 3800);
  assert.equal(p.net, 2633.33);
});

test("حركات متعددة من نفس النوع تتجمع", () => {
  const p = calcPayroll({ baseSalary: 2000, allowances: 0 }, [
    { type: "advance", amount: 300 },
    { type: "advance", amount: 200.5 },
    { type: "deduction", amount: 25 },
    { type: "deduction", amount: 25 },
  ]);
  assert.equal(p.advances, 500.5);
  assert.equal(p.deductions, 50);
  assert.equal(p.net, 1449.5);
});

test("السلف أكبر من المرتب: الصافي سالب (بيظهر في التقرير ومبيتصرفش)", () => {
  const p = calcPayroll({ baseSalary: 1000, allowances: 0 }, [
    { type: "advance", amount: 1500 },
  ]);
  assert.equal(p.net, -500);
});

test("قيمة الغياب: اليوم = (الأساسي + البدلات) / 30", () => {
  assert.equal(absenceAmount(3000, 0, 1), 100);
  assert.equal(absenceAmount(3000, 600, 2), 240);
  assert.equal(absenceAmount(2500, 0, 0.5), 41.67);
  assert.equal(absenceAmount(0, 0, 3), 0);
});

test("قيم فاضية/نصية من قاعدة البيانات (Decimal) تتحسب صح", () => {
  const p = calcPayroll({ baseSalary: "3000.00", allowances: null }, [
    { type: "overtime", amount: "150.25" },
  ]);
  assert.equal(p.net, 3150.25);
});

test("جزء من المرتب: يتخصم من المتبقي مش من الصافي المستحق", () => {
  const p = calcPayroll({ baseSalary: 3000, allowances: 0 }, [
    { type: "advance", amount: 200 },
    { type: "partial", amount: 1000 },
    { type: "partial", amount: 500 },
  ]);
  assert.equal(p.net, 2800);
  assert.equal(p.partials, 1500);
  assert.equal(p.remaining, 1300);
});

test("أجزاء المرتب تساوي الصافي: المتبقي صفر", () => {
  const p = calcPayroll({ baseSalary: 2000, allowances: 0 }, [
    { type: "partial", amount: 2000 },
  ]);
  assert.equal(p.remaining, 0);
});
