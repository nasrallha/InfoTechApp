-- كروت الهدايا: وحدة مدة الصلاحية (day | month) - القيمة في giftCardMonths
ALTER TABLE `system_settings` ADD COLUMN `giftCardValidityUnit` VARCHAR(5) NOT NULL DEFAULT 'month';
