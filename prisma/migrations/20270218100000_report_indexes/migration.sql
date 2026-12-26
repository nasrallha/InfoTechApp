-- فهارس تقارير: فلاتر الفرع/العميل/المورد/الكاشير مع الفترة، بدل فهارس مفردة
-- المبيعات: تقرير المبيعات والضريبة والأرباح وكشف العميل وتقارير الكاشير والمندوب
CREATE INDEX `sales_branchId_date_idx` ON `sales` (`branchId`, `date`);
CREATE INDEX `sales_customerId_date_idx` ON `sales` (`customerId`, `date`);
CREATE INDEX `sales_createdById_date_idx` ON `sales` (`createdById`, `date`);
CREATE INDEX `sales_salesRepId_date_idx` ON `sales` (`salesRepId`, `date`);
CREATE INDEX `sale_items_productId_saleId_idx` ON `sale_items` (`productId`, `saleId`);
CREATE INDEX `sale_payments_paymentMethodId_saleId_idx` ON `sale_payments` (`paymentMethodId`, `saleId`);

-- المشتريات: تقرير المشتريات والضريبة وكشف المورد
CREATE INDEX `purchases_branchId_date_idx` ON `purchases` (`branchId`, `date`);
CREATE INDEX `purchases_supplierId_date_idx` ON `purchases` (`supplierId`, `date`);
CREATE INDEX `purchases_createdById_date_idx` ON `purchases` (`createdById`, `date`);
CREATE INDEX `purchase_items_productId_purchaseId_idx` ON `purchase_items` (`productId`, `purchaseId`);
CREATE INDEX `purchase_payments_paymentMethodId_purchaseId_idx` ON `purchase_payments` (`paymentMethodId`, `purchaseId`);

-- عروض الأسعار
CREATE INDEX `quotations_branchId_date_idx` ON `quotations` (`branchId`, `date`);
CREATE INDEX `quotations_customerId_date_idx` ON `quotations` (`customerId`, `date`);

-- السندات وكشوف الحسابات واليومية
CREATE INDEX `vouchers_branchId_date_idx` ON `vouchers` (`branchId`, `date`);
CREATE INDEX `vouchers_customerId_date_idx` ON `vouchers` (`customerId`, `date`);
CREATE INDEX `vouchers_supplierId_date_idx` ON `vouchers` (`supplierId`, `date`);
CREATE INDEX `cash_movements_branchId_createdAt_idx` ON `cash_movements` (`branchId`, `createdAt`);

-- الورديات: قائمة الورديات والتقرير اليومي
CREATE INDEX `shifts_branchId_status_businessDay_idx` ON `shifts` (`branchId`, `status`, `businessDay`);
CREATE INDEX `shifts_userId_status_businessDay_idx` ON `shifts` (`userId`, `status`, `businessDay`);

-- المخزون: حركات مستودع في فترة مجمعة بالنوع، والسيريالات والدفعات
CREATE INDEX `stock_movements_warehouseId_date_type_idx` ON `stock_movements` (`warehouseId`, `date`, `type`);
CREATE INDEX `product_serials_productId_status_idx` ON `product_serials` (`productId`, `status`);
CREATE INDEX `batch_moves_batchId_moveDate_idx` ON `batch_moves` (`batchId`, `moveDate`);

-- المغسلة والمطعم: طلبات الفرع في يوم العمل بالحالة، والتسليمات
CREATE INDEX `laundry_orders_branchId_bizDay_status_idx` ON `laundry_orders` (`branchId`, `bizDay`, `status`);
CREATE INDEX `laundry_orders_branchId_status_deliveredAt_idx` ON `laundry_orders` (`branchId`, `status`, `deliveredAt`);
CREATE INDEX `laundry_orders_createdById_bizDay_idx` ON `laundry_orders` (`createdById`, `bizDay`);
CREATE INDEX `restaurant_orders_branchId_bizDay_status_idx` ON `restaurant_orders` (`branchId`, `bizDay`, `status`);

-- الورش والحجوزات والصيانة والخياطة والضمان
CREATE INDEX `bookings_branchId_startAt_idx` ON `bookings` (`branchId`, `startAt`);
CREATE INDEX `bookings_technicianId_startAt_idx` ON `bookings` (`technicianId`, `startAt`);
CREATE INDEX `maintenance_visits_status_dueDate_idx` ON `maintenance_visits` (`status`, `dueDate`);
CREATE INDEX `maintenance_visits_technicianId_status_dueDate_idx` ON `maintenance_visits` (`technicianId`, `status`, `dueDate`);
CREATE INDEX `tailor_orders_branchId_status_deliveryDate_idx` ON `tailor_orders` (`branchId`, `status`, `deliveryDate`);
CREATE INDEX `warranty_claims_branchId_status_createdAt_idx` ON `warranty_claims` (`branchId`, `status`, `createdAt`);
