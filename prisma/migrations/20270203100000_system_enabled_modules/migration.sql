-- وضع القاعدة الواحدة (من غير لوحة التحكم): وحدات النشاط المفعّلة من إعدادات النظام
ALTER TABLE `system_settings` ADD COLUMN `enabledModules` JSON NULL;
