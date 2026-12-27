-- شاشة العميل الخلفية الصغيرة (LED8 / VFD): الإجمالي فقط، إعداد JSON واحد
ALTER TABLE `system_settings` ADD COLUMN `customerDisplay` JSON NULL;
