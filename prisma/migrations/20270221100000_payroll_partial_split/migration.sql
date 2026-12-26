-- جزء من المرتب قبل آخر الشهر + تقسيم الصرف النهائي على سندين
ALTER TABLE `payroll_payments`
  ADD COLUMN `partials` DECIMAL(18, 4) NOT NULL DEFAULT 0,
  ADD COLUMN `voucher2Id` INT NULL;
CREATE UNIQUE INDEX `payroll_payments_voucher2Id_key` ON `payroll_payments`(`voucher2Id`);
ALTER TABLE `payroll_payments`
  ADD CONSTRAINT `payroll_payments_voucher2Id_fkey`
  FOREIGN KEY (`voucher2Id`) REFERENCES `vouchers`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
