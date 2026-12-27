-- ورديات لكل فرع: إعدادات/جدول مستقل لكل فرع + انتقال تلقائي اختياري
-- الإعدادات القديمة على مستوى الشركة تفضل زي ما هي، والفرع اللي مالوش
-- إعدادات خاصة بيرثها (مفيش تغيير سلوك لحد ما الفرع يتظبط من شاشة الورديات)
ALTER TABLE `branches` ADD COLUMN `shiftSettings` JSON NULL;

ALTER TABLE `branch_shifts`
  ADD COLUMN `scheduledStartAt` DATETIME(3) NULL,
  ADD COLUMN `scheduledEndAt` DATETIME(3) NULL,
  ADD COLUMN `autoClosed` BOOLEAN NOT NULL DEFAULT false;
CREATE INDEX `branch_shifts_branchId_status_scheduledEndAt_idx`
  ON `branch_shifts`(`branchId`, `status`, `scheduledEndAt`);

-- القفل التلقائي: العدّ ما اتعملش، فالوردية مستنية عدّ/اعتماد بعدين
ALTER TABLE `shifts`
  ADD COLUMN `autoClosed` BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN `reconciliationStatus` VARCHAR(15) NOT NULL DEFAULT 'reconciled',
  ADD COLUMN `reconciledAt` DATETIME(3) NULL;
