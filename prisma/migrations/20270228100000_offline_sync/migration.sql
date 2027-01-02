-- مزامنة الأوفلاين: بصمة فريدة لكل عملية اتعملت على الجهاز من غير نت
CREATE TABLE `offline_sync` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `uuid` VARCHAR(36) NOT NULL,
  `kind` VARCHAR(20) NOT NULL,
  `entityId` INT NOT NULL,
  `tempId` INT NULL,
  `deviceId` VARCHAR(64) NULL,
  `branchId` INT NULL,
  `userId` INT NOT NULL,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  UNIQUE INDEX `offline_sync_uuid_key`(`uuid`),
  INDEX `offline_sync_kind_entityId_idx`(`kind`, `entityId`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- تنبيه نقص المخزون في الإعدادات العامة
ALTER TABLE `system_settings`
  ADD COLUMN `lowStockAlertEnabled` BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN `lowStockThreshold` INT NOT NULL DEFAULT 5;
