-- الموظفون والمرتبات (وحدة employees تُفعَّل من لوحة التحكم)
-- السلفة وصرف المرتب سندات صرف ببنود مصروفات (مفيش جدول فلوس موازي)
CREATE TABLE `employees` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `name` VARCHAR(100) NOT NULL,
    `mobile` VARCHAR(30) NULL,
    `job` VARCHAR(100) NULL,
    `branchId` INTEGER NOT NULL,
    `hireDate` DATE NULL,
    `baseSalary` DECIMAL(18, 4) NOT NULL DEFAULT 0,
    `allowances` DECIMAL(18, 4) NOT NULL DEFAULT 0,
    `isActive` BOOLEAN NOT NULL DEFAULT true,
    `notes` VARCHAR(500) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `employees_branchId_isActive_idx`(`branchId`, `isActive`),
    INDEX `employees_name_idx`(`name`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `employee_movements` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `employeeId` INTEGER NOT NULL,
    `type` VARCHAR(20) NOT NULL,
    `month` VARCHAR(7) NOT NULL,
    `date` DATETIME(3) NOT NULL,
    `amount` DECIMAL(18, 4) NOT NULL,
    `days` DECIMAL(6, 2) NULL,
    `reason` VARCHAR(500) NULL,
    `voucherId` INTEGER NULL,
    `createdById` INTEGER NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `employee_movements_voucherId_key`(`voucherId`),
    INDEX `employee_movements_employeeId_month_idx`(`employeeId`, `month`),
    INDEX `employee_movements_month_type_idx`(`month`, `type`),
    INDEX `employee_movements_date_idx`(`date`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `payroll_payments` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `employeeId` INTEGER NOT NULL,
    `month` VARCHAR(7) NOT NULL,
    `baseSalary` DECIMAL(18, 4) NOT NULL,
    `allowances` DECIMAL(18, 4) NOT NULL,
    `overtime` DECIMAL(18, 4) NOT NULL,
    `bonus` DECIMAL(18, 4) NOT NULL,
    `advances` DECIMAL(18, 4) NOT NULL,
    `deductions` DECIMAL(18, 4) NOT NULL,
    `absence` DECIMAL(18, 4) NOT NULL,
    `net` DECIMAL(18, 4) NOT NULL,
    `paidAt` DATETIME(3) NOT NULL,
    `voucherId` INTEGER NULL,
    `createdById` INTEGER NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `payroll_payments_voucherId_key`(`voucherId`),
    UNIQUE INDEX `payroll_payments_employeeId_month_key`(`employeeId`, `month`),
    INDEX `payroll_payments_month_idx`(`month`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `employees` ADD CONSTRAINT `employees_branchId_fkey` FOREIGN KEY (`branchId`) REFERENCES `branches`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE `employee_movements` ADD CONSTRAINT `employee_movements_employeeId_fkey` FOREIGN KEY (`employeeId`) REFERENCES `employees`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE `employee_movements` ADD CONSTRAINT `employee_movements_voucherId_fkey` FOREIGN KEY (`voucherId`) REFERENCES `vouchers`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE `employee_movements` ADD CONSTRAINT `employee_movements_createdById_fkey` FOREIGN KEY (`createdById`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE `payroll_payments` ADD CONSTRAINT `payroll_payments_employeeId_fkey` FOREIGN KEY (`employeeId`) REFERENCES `employees`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE `payroll_payments` ADD CONSTRAINT `payroll_payments_voucherId_fkey` FOREIGN KEY (`voucherId`) REFERENCES `vouchers`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE `payroll_payments` ADD CONSTRAINT `payroll_payments_createdById_fkey` FOREIGN KEY (`createdById`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
