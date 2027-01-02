-- تاريخ التوريد الاختياري على فاتورة البيع (يُرسل للزكاة ActualDeliveryDate عند تعبئته)
ALTER TABLE `sales` ADD COLUMN `deliveryDate` DATE NULL;
