-- طباعة تذكرة التحضير تلقائياً على طابعة الجهاز (المتصفح) بعد الطلب - مفعّلة افتراضياً
ALTER TABLE `invoice_print_settings`
  ADD COLUMN `kitchenTicket` BOOLEAN NOT NULL DEFAULT true;
