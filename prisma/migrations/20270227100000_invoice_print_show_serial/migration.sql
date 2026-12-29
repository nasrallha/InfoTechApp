-- إظهار الرقم التسلسلي تحت الصنف في الفاتورة المطبوعة (افتراضي شغال)
ALTER TABLE `invoice_print_settings` ADD COLUMN `showSerial` BOOLEAN NOT NULL DEFAULT true;
