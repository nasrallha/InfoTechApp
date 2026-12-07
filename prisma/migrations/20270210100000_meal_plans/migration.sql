-- الأكل الصحي والرجيم (وحدة mealPlans): الباقات والاشتراكات والاستهلاك والملف الصحي

-- القيم الغذائية للصنف (لكل وحدة بيع): السعرات والبروتين والكربوهيدرات والدهون
ALTER TABLE `products` ADD COLUMN `calories` INTEGER NULL;
ALTER TABLE `products` ADD COLUMN `protein` DECIMAL(8, 2) NULL;
ALTER TABLE `products` ADD COLUMN `carbs` DECIMAL(8, 2) NULL;
ALTER TABLE `products` ADD COLUMN `fat` DECIMAL(8, 2) NULL;

-- سياسة انتهاء الباقة: end تنتهي في تاريخها | grace تكمل أيام سماح بعده | balance تفضل لحد ما الرصيد يخلص
ALTER TABLE `system_settings` ADD COLUMN `mealPlanExpiry` VARCHAR(10) NOT NULL DEFAULT 'end';
ALTER TABLE `system_settings` ADD COLUMN `mealPlanGraceDays` INTEGER NOT NULL DEFAULT 0;

-- الباقة: صنف خدمة بيتباع بفاتورة (السعر والضريبة من الصنف) + مدتها
CREATE TABLE IF NOT EXISTS `meal_plans` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `arName` VARCHAR(150) NOT NULL,
    `enName` VARCHAR(150) NOT NULL,
    `productId` INTEGER NOT NULL,
    `validDays` INTEGER NOT NULL DEFAULT 30,
    `isActive` BOOLEAN NOT NULL DEFAULT true,
    `sortOrder` INTEGER NOT NULL DEFAULT 0,
    `notes` VARCHAR(500) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `meal_plans_productId_key`(`productId`),
    PRIMARY KEY (`id`),
    CONSTRAINT `meal_plans_productId_fkey` FOREIGN KEY (`productId`) REFERENCES `products`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- بنود الباقة: عدد (20 وجبة) على أقسام و/أو أصناف محددة (الاتنين فاضيين = أي صنف)
CREATE TABLE IF NOT EXISTS `meal_plan_buckets` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `planId` INTEGER NOT NULL,
    `arName` VARCHAR(150) NOT NULL,
    `enName` VARCHAR(150) NOT NULL,
    `qty` INTEGER NOT NULL,
    `categoryIds` JSON NULL,
    `productIds` JSON NULL,
    `sortOrder` INTEGER NOT NULL DEFAULT 0,

    INDEX `meal_plan_buckets_planId_idx`(`planId`),
    PRIMARY KEY (`id`),
    CONSTRAINT `meal_plan_buckets_planId_fkey` FOREIGN KEY (`planId`) REFERENCES `meal_plans`(`id`) ON DELETE CASCADE ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- اشتراك العميل: بيتعمل من سطر الباقة في فاتورة البيع
-- planStatus: active شغال | frozen مجمّد | cancelled ملغي (مرتجع)
CREATE TABLE IF NOT EXISTS `customer_plans` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `planId` INTEGER NOT NULL,
    `customerId` INTEGER NOT NULL,
    `saleId` INTEGER NOT NULL,
    `branchId` INTEGER NOT NULL,
    `startDate` DATE NOT NULL,
    `endDate` DATE NOT NULL,
    `planStatus` VARCHAR(10) NOT NULL DEFAULT 'active',
    `frozenAt` DATE NULL,
    `frozenDays` INTEGER NOT NULL DEFAULT 0,
    `extendDays` INTEGER NOT NULL DEFAULT 0,
    `netValue` DECIMAL(18, 4) NOT NULL DEFAULT 0,
    `totalQty` INTEGER NOT NULL DEFAULT 0,
    `unitValue` DECIMAL(18, 6) NOT NULL DEFAULT 0,
    `returnId` INTEGER NULL,
    `notes` VARCHAR(500) NULL,
    `createdById` INTEGER NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `customer_plans_customerId_planStatus_idx`(`customerId`, `planStatus`),
    INDEX `customer_plans_planId_idx`(`planId`),
    INDEX `customer_plans_saleId_idx`(`saleId`),
    INDEX `customer_plans_endDate_idx`(`endDate`),
    INDEX `customer_plans_returnId_idx`(`returnId`),
    PRIMARY KEY (`id`),
    CONSTRAINT `customer_plans_planId_fkey` FOREIGN KEY (`planId`) REFERENCES `meal_plans`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT `customer_plans_customerId_fkey` FOREIGN KEY (`customerId`) REFERENCES `customers`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT `customer_plans_saleId_fkey` FOREIGN KEY (`saleId`) REFERENCES `sales`(`id`) ON DELETE CASCADE ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- رصيد الاشتراك: نسخة من بنود الباقة وقت البيع (تعديل الباقة بعدين مايأثرش)
CREATE TABLE IF NOT EXISTS `customer_plan_balances` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `customerPlanId` INTEGER NOT NULL,
    `arName` VARCHAR(150) NOT NULL,
    `enName` VARCHAR(150) NOT NULL,
    `qty` INTEGER NOT NULL,
    `used` INTEGER NOT NULL DEFAULT 0,
    `categoryIds` JSON NULL,
    `productIds` JSON NULL,
    `sortOrder` INTEGER NOT NULL DEFAULT 0,

    INDEX `customer_plan_balances_customerPlanId_idx`(`customerPlanId`),
    PRIMARY KEY (`id`),
    CONSTRAINT `customer_plan_balances_customerPlanId_fkey` FOREIGN KEY (`customerPlanId`) REFERENCES `customer_plans`(`id`) ON DELETE CASCADE ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- سجل الاشتراك: تجميد / فك تجميد / تمديد
CREATE TABLE IF NOT EXISTS `customer_plan_logs` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `customerPlanId` INTEGER NOT NULL,
    `logAction` VARCHAR(12) NOT NULL,
    `days` INTEGER NULL,
    `note` VARCHAR(500) NULL,
    `createdById` INTEGER NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `customer_plan_logs_customerPlanId_idx`(`customerPlanId`),
    PRIMARY KEY (`id`),
    CONSTRAINT `customer_plan_logs_customerPlanId_fkey` FOREIGN KEY (`customerPlanId`) REFERENCES `customer_plans`(`id`) ON DELETE CASCADE ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- إيصال الاستهلاك من الباقة (مش فاتورة ضريبية): مسلسل لكل فرع
-- saleId: فاتورة الإضافات اللي معاه (لو فيه) | isCancelled: اتلغى والرصيد رجع
CREATE TABLE IF NOT EXISTS `plan_usages` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `number` INTEGER NOT NULL,
    `docCode` VARCHAR(10) NULL,
    `branchId` INTEGER NOT NULL,
    `customerId` INTEGER NOT NULL,
    `saleId` INTEGER NULL,
    `restaurantOrderId` INTEGER NULL,
    `usageDate` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `isCancelled` BOOLEAN NOT NULL DEFAULT false,
    `requestId` VARCHAR(36) NULL,
    `createdById` INTEGER NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `plan_usages_branchId_docCode_number_key`(`branchId`, `docCode`, `number`),
    UNIQUE INDEX `plan_usages_requestId_key`(`requestId`),
    INDEX `plan_usages_customerId_idx`(`customerId`),
    INDEX `plan_usages_saleId_idx`(`saleId`),
    INDEX `plan_usages_usageDate_idx`(`usageDate`),
    PRIMARY KEY (`id`),
    CONSTRAINT `plan_usages_customerId_fkey` FOREIGN KEY (`customerId`) REFERENCES `customers`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT `plan_usages_saleId_fkey` FOREIGN KEY (`saleId`) REFERENCES `sales`(`id`) ON DELETE SET NULL ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- سطور الاستهلاك: الصنف والكمية والبند اللي اتخصم منه وقيمته (للإيراد المؤجل)
CREATE TABLE IF NOT EXISTS `plan_usage_lines` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `usageId` INTEGER NOT NULL,
    `customerPlanId` INTEGER NOT NULL,
    `balanceId` INTEGER NOT NULL,
    `productId` INTEGER NOT NULL,
    `arName` VARCHAR(255) NOT NULL,
    `enName` VARCHAR(255) NOT NULL,
    `note` VARCHAR(500) NULL,
    `qty` INTEGER NOT NULL,
    `lineValue` DECIMAL(18, 4) NOT NULL DEFAULT 0,
    `calories` INTEGER NULL,

    INDEX `plan_usage_lines_usageId_idx`(`usageId`),
    INDEX `plan_usage_lines_customerPlanId_idx`(`customerPlanId`),
    INDEX `plan_usage_lines_balanceId_idx`(`balanceId`),
    PRIMARY KEY (`id`),
    CONSTRAINT `plan_usage_lines_usageId_fkey` FOREIGN KEY (`usageId`) REFERENCES `plan_usages`(`id`) ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT `plan_usage_lines_customerPlanId_fkey` FOREIGN KEY (`customerPlanId`) REFERENCES `customer_plans`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT `plan_usage_lines_balanceId_fkey` FOREIGN KEY (`balanceId`) REFERENCES `customer_plan_balances`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- الملف الصحي للعميل
-- goal: lose خسارة وزن | maintain ثبات | gain زيادة
-- activityLevel: sedentary | light | moderate | active | veryActive
CREATE TABLE IF NOT EXISTS `customer_health` (
    `customerId` INTEGER NOT NULL,
    `gender` VARCHAR(6) NULL,
    `birthDate` DATE NULL,
    `heightCm` DECIMAL(5, 1) NULL,
    `goal` VARCHAR(10) NULL,
    `activityLevel` VARCHAR(12) NULL,
    `targetCalories` INTEGER NULL,
    `excludedProductIds` JSON NULL,
    `excludedCategoryIds` JSON NULL,
    `allergies` VARCHAR(500) NULL,
    `notes` VARCHAR(1000) NULL,
    `updatedAt` DATETIME(3) NOT NULL,

    PRIMARY KEY (`customerId`),
    CONSTRAINT `customer_health_customerId_fkey` FOREIGN KEY (`customerId`) REFERENCES `customers`(`id`) ON DELETE CASCADE ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- متابعة الوزن (سجل)
CREATE TABLE IF NOT EXISTS `customer_weights` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `customerId` INTEGER NOT NULL,
    `weighDate` DATE NOT NULL,
    `weightKg` DECIMAL(6, 2) NOT NULL,
    `bodyFat` DECIMAL(5, 2) NULL,
    `waistCm` DECIMAL(6, 1) NULL,
    `note` VARCHAR(500) NULL,
    `createdById` INTEGER NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `customer_weights_customerId_weighDate_idx`(`customerId`, `weighDate`),
    PRIMARY KEY (`id`),
    CONSTRAINT `customer_weights_customerId_fkey` FOREIGN KEY (`customerId`) REFERENCES `customers`(`id`) ON DELETE CASCADE ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
