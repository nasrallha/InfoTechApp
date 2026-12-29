-- إعداد عام: إظهار رصيد الصنف في شاشة البيع (الافتراضي: مفعّل)
ALTER TABLE `system_settings` ADD COLUMN `showItemStock` BOOLEAN NOT NULL DEFAULT true;
