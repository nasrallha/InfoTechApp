-- تأجير السيارات (وحدة carRental)

-- مدة الإيجار للوحدة: hour ساعة | day يوم | week أسبوع | month شهر (فاضي = مش وحدة إيجار)
ALTER TABLE `units` ADD COLUMN `rentPeriod` VARCHAR(10) NULL;
UPDATE `units` SET `rentPeriod` = 'hour' WHERE `rentPeriod` IS NULL AND (`enName` IN ('Hour', 'Hours') OR `arName` = 'ساعة');
UPDATE `units` SET `rentPeriod` = 'day' WHERE `rentPeriod` IS NULL AND (`enName` IN ('Day', 'Days') OR `arName` = 'يوم');
UPDATE `units` SET `rentPeriod` = 'week' WHERE `rentPeriod` IS NULL AND (`enName` IN ('Week', 'Weeks') OR `arName` = 'أسبوع');
UPDATE `units` SET `rentPeriod` = 'month' WHERE `rentPeriod` IS NULL AND (`enName` IN ('Month', 'Months') OR `arName` = 'شهر');

-- بيانات السيارة (صنف خدمة واحد لكل سيارة)
-- carStatus: available متاحة | rented مؤجرة | maintenance صيانة
CREATE TABLE IF NOT EXISTS `rental_cars` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `productId` INTEGER NOT NULL,
    `plateNo` VARCHAR(30) NULL,
    `make` VARCHAR(60) NULL,
    `modelName` VARCHAR(60) NULL,
    `modelYear` INTEGER NULL,
    `color` VARCHAR(40) NULL,
    `odometer` INTEGER NULL,
    `carStatus` VARCHAR(12) NOT NULL DEFAULT 'available',
    `notes` VARCHAR(500) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `rental_cars_productId_key`(`productId`),
    INDEX `rental_cars_carStatus_idx`(`carStatus`),
    PRIMARY KEY (`id`),
    CONSTRAINT `rental_cars_productId_fkey` FOREIGN KEY (`productId`) REFERENCES `products`(`id`) ON DELETE CASCADE ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- عقود التأجير: بتتعمل مع فاتورة البيع، وبتتقفل بـ «تم الاستلام» يدوي
-- rentalStatus: active مؤجرة | returned اتسلمت
CREATE TABLE IF NOT EXISTS `car_rentals` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `carId` INTEGER NOT NULL,
    `saleId` INTEGER NOT NULL,
    `unitId` INTEGER NOT NULL,
    `qty` DECIMAL(18, 3) NOT NULL,
    `startAt` DATETIME(3) NOT NULL,
    `endAt` DATETIME(3) NOT NULL,
    `rentalStatus` VARCHAR(10) NOT NULL DEFAULT 'active',
    `returnedAt` DATETIME(3) NULL,
    `returnedById` INTEGER NULL,
    `odometerIn` INTEGER NULL,
    `returnNote` VARCHAR(500) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `car_rentals_carId_rentalStatus_idx`(`carId`, `rentalStatus`),
    INDEX `car_rentals_saleId_idx`(`saleId`),
    INDEX `car_rentals_unitId_idx`(`unitId`),
    INDEX `car_rentals_startAt_idx`(`startAt`),
    PRIMARY KEY (`id`),
    CONSTRAINT `car_rentals_carId_fkey` FOREIGN KEY (`carId`) REFERENCES `rental_cars`(`id`) ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT `car_rentals_saleId_fkey` FOREIGN KEY (`saleId`) REFERENCES `sales`(`id`) ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT `car_rentals_unitId_fkey` FOREIGN KEY (`unitId`) REFERENCES `units`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
