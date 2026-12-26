-- أداء الأصناف الكتير (بقالات 30-35 ألف صنف): فهارس الاسم والفلترة بالقسم
CREATE INDEX `products_arName_idx` ON `products` (`arName`);
CREATE INDEX `products_enName_idx` ON `products` (`enName`);
CREATE INDEX `products_isActive_categoryId_idx` ON `products` (`isActive`, `categoryId`);

-- إعداد عام: تحديث سعر شراء/تكلفة الصنف من فواتير المشتريات (الافتراضي: مفعّل = السلوك الحالي)
ALTER TABLE `system_settings` ADD COLUMN `updateCostFromPurchases` BOOLEAN NOT NULL DEFAULT true;
