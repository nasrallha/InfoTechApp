-- شاشة الكاشير: عرض الأصناف (الإيقاف ← وضع الباركود: السلة بالعرض كله) + الأصناف السريعة
ALTER TABLE `system_settings` ADD COLUMN `posShowCatalog` BOOLEAN NOT NULL DEFAULT true;
-- الأصناف السريعة: أرقام الأصناف بالترتيب [12, 5, 40]
ALTER TABLE `system_settings` ADD COLUMN `posQuickItems` JSON NULL;
