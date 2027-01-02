-- إظهار تاريخ التوريد في فواتير المبيعات (إعداد عام، الافتراضي مقفول)
ALTER TABLE `system_settings` ADD COLUMN `showDeliveryDate` BOOLEAN NOT NULL DEFAULT false;
