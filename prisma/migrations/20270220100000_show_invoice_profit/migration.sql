-- إعداد عام: إظهار ربح الفاتورة في شاشة البيع (الافتراضي: مقفول)
ALTER TABLE `system_settings` ADD COLUMN `showInvoiceProfit` BOOLEAN NOT NULL DEFAULT false;
