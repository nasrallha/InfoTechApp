-- الولاء والقسائم (وحدات cashback / coupons / giftCards): الكاش باك وكوبونات الخصم وكروت الهدايا

-- إعدادات الكاش باك: نسبة الاكتساب وأقل فاتورة والتفعيل والانتهاء بالأيام وأقصى نسبة صرف من الفاتورة
ALTER TABLE `system_settings` ADD COLUMN `cashbackPercent` DECIMAL(8, 4) NOT NULL DEFAULT 0;
ALTER TABLE `system_settings` ADD COLUMN `cashbackMinInvoice` DECIMAL(18, 4) NOT NULL DEFAULT 0;
ALTER TABLE `system_settings` ADD COLUMN `cashbackActivationDays` INTEGER NOT NULL DEFAULT 0;
ALTER TABLE `system_settings` ADD COLUMN `cashbackExpiryDays` INTEGER NOT NULL DEFAULT 0;
ALTER TABLE `system_settings` ADD COLUMN `cashbackMaxUsePercent` DECIMAL(8, 4) NOT NULL DEFAULT 100;
-- صلاحية كرت الهدية بالشهور (0 = مابينتهيش)
ALTER TABLE `system_settings` ADD COLUMN `giftCardMonths` INTEGER NOT NULL DEFAULT 12;

-- كوبونات الخصم
CREATE TABLE IF NOT EXISTS `coupons` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `code` VARCHAR(30) NOT NULL,
    `arName` VARCHAR(150) NOT NULL,
    `enName` VARCHAR(150) NOT NULL,
    `discountType` VARCHAR(10) NOT NULL,
    `value` DECIMAL(18, 4) NOT NULL,
    `maxDiscount` DECIMAL(18, 4) NULL,
    `minInvoice` DECIMAL(18, 4) NULL,
    `startDate` DATE NOT NULL,
    `endDate` DATE NOT NULL,
    `maxUses` INTEGER NULL,
    `perCustomer` INTEGER NULL,
    `usedCount` INTEGER NOT NULL DEFAULT 0,
    `isActive` BOOLEAN NOT NULL DEFAULT true,
    `notes` VARCHAR(500) NULL,
    `createdById` INTEGER NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `coupons_code_key`(`code`),
    INDEX `coupons_endDate_idx`(`endDate`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- الفاتورة: الكوبون وخصمه + الكاش باك المصروف والمكتسب
ALTER TABLE `sales` ADD COLUMN `couponId` INTEGER NULL;
ALTER TABLE `sales` ADD COLUMN `couponCode` VARCHAR(30) NULL;
ALTER TABLE `sales` ADD COLUMN `couponDiscount` DECIMAL(18, 4) NOT NULL DEFAULT 0;
ALTER TABLE `sales` ADD COLUMN `cashbackUsed` DECIMAL(18, 4) NOT NULL DEFAULT 0;
ALTER TABLE `sales` ADD COLUMN `cashbackEarned` DECIMAL(18, 4) NOT NULL DEFAULT 0;
CREATE INDEX `sales_couponId_idx` ON `sales`(`couponId`);
ALTER TABLE `sales` ADD CONSTRAINT `sales_couponId_fkey` FOREIGN KEY (`couponId`) REFERENCES `coupons`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- أرصدة الكاش باك
CREATE TABLE IF NOT EXISTS `cashback_credits` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `customerId` INTEGER NOT NULL,
    `branchId` INTEGER NOT NULL,
    `creditKind` VARCHAR(10) NOT NULL,
    `saleId` INTEGER NULL,
    `amount` DECIMAL(18, 4) NOT NULL,
    `remaining` DECIMAL(18, 4) NOT NULL,
    `availableAt` DATE NOT NULL,
    `expiresAt` DATE NULL,
    `creditStatus` VARCHAR(10) NOT NULL DEFAULT 'active',
    `notes` VARCHAR(255) NULL,
    `createdById` INTEGER NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `cashback_credits_customerId_creditStatus_idx`(`customerId`, `creditStatus`),
    INDEX `cashback_credits_saleId_idx`(`saleId`),
    INDEX `cashback_credits_expiresAt_idx`(`expiresAt`),
    PRIMARY KEY (`id`),
    CONSTRAINT `cashback_credits_customerId_fkey` FOREIGN KEY (`customerId`) REFERENCES `customers`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- الصرف من الكاش باك (use) أو الخصم منه بمرتجع (reversal)
CREATE TABLE IF NOT EXISTS `cashback_uses` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `creditId` INTEGER NOT NULL,
    `saleId` INTEGER NOT NULL,
    `useKind` VARCHAR(10) NOT NULL DEFAULT 'use',
    `amount` DECIMAL(18, 4) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `cashback_uses_creditId_idx`(`creditId`),
    INDEX `cashback_uses_saleId_idx`(`saleId`),
    PRIMARY KEY (`id`),
    CONSTRAINT `cashback_uses_creditId_fkey` FOREIGN KEY (`creditId`) REFERENCES `cashback_credits`(`id`) ON DELETE CASCADE ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- كروت الهدايا
CREATE TABLE IF NOT EXISTS `gift_cards` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `code` VARCHAR(20) NOT NULL,
    `amount` DECIMAL(18, 4) NOT NULL,
    `remaining` DECIMAL(18, 4) NOT NULL,
    `cardStatus` VARCHAR(10) NOT NULL DEFAULT 'active',
    `expiresAt` DATE NULL,
    `branchId` INTEGER NOT NULL,
    `customerId` INTEGER NULL,
    `buyerName` VARCHAR(150) NULL,
    `recipientName` VARCHAR(150) NULL,
    `voucherId` INTEGER NULL,
    `notes` VARCHAR(255) NULL,
    `createdById` INTEGER NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `gift_cards_code_key`(`code`),
    UNIQUE INDEX `gift_cards_voucherId_key`(`voucherId`),
    INDEX `gift_cards_cardStatus_idx`(`cardStatus`),
    INDEX `gift_cards_customerId_idx`(`customerId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- الصرف من كرت الهدية (موجب = دفع، سالب = رجع بمرتجع)
CREATE TABLE IF NOT EXISTS `gift_card_uses` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `giftCardId` INTEGER NOT NULL,
    `saleId` INTEGER NOT NULL,
    `amount` DECIMAL(18, 4) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `gift_card_uses_giftCardId_idx`(`giftCardId`),
    INDEX `gift_card_uses_saleId_idx`(`saleId`),
    PRIMARY KEY (`id`),
    CONSTRAINT `gift_card_uses_giftCardId_fkey` FOREIGN KEY (`giftCardId`) REFERENCES `gift_cards`(`id`) ON DELETE CASCADE ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
