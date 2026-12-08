-- الكاش باك: خصم يدوي من رصيد العميل (حركة من غير فاتورة + السبب ومين عملها)
ALTER TABLE `cashback_uses`
    MODIFY `saleId` INTEGER NULL,
    ADD COLUMN `notes` VARCHAR(255) NULL,
    ADD COLUMN `createdById` INTEGER NULL;
