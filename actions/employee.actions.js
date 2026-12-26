"use server";

// البوابة بين شاشات الموظفين والمرتبات والسيرفر (وحدة employees)

import { runAction } from "@/lib/action";
import { AppError } from "@/lib/errors";
import { can } from "@/lib/permissions";
import { idField } from "@/validations/common.schema";
import {
  employeeSchema,
  movementSchema,
  payPayrollSchema,
} from "@/validations/employee.schema";
import {
  saveEmployee,
  deleteEmployee,
  saveMovement,
  deleteMovement,
  payPayroll,
  unpayPayroll,
} from "@/services/employee.service";

export async function saveEmployeeAction(input) {
  return runAction(
    employeeSchema,
    input,
    (d, user) => {
      if (!can(user, d.id ? "employees.update" : "employees.create")) {
        throw new AppError("Forbidden");
      }
      return saveEmployee(d, user);
    },
    { refresh: true },
  );
}

export async function deleteEmployeeAction(id) {
  return runAction(idField, id, (d, user) => deleteEmployee(d, user), {
    permission: "employees.delete",
    refresh: true,
  });
}

export async function saveMovementAction(input) {
  return runAction(
    movementSchema,
    input,
    (d, user) => {
      // الإضافة بصلاحية الحركات، والتعديل بصلاحية مستقلة
      if (!can(user, d.id ? "employees.movementUpdate" : "employees.movements")) {
        throw new AppError("Forbidden");
      }
      return saveMovement(d, user);
    },
    { refresh: true },
  );
}

export async function deleteMovementAction(id) {
  return runAction(idField, id, (d, user) => deleteMovement(d, user), {
    permission: "employees.movementDelete",
    refresh: true,
  });
}

export async function payPayrollAction(input) {
  return runAction(payPayrollSchema, input, (d, user) => payPayroll(d, user), {
    permission: "employees.pay",
    refresh: true,
  });
}

export async function unpayPayrollAction(input) {
  return runAction(
    payPayrollSchema.omit({ requestId: true, paymentMethodId: true, splits: true }),
    input,
    (d, user) => unpayPayroll(d, user),
    { permission: "employees.pay", refresh: true },
  );
}
