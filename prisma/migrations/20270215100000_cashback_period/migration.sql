-- الكاش باك: فترة الاكتساب (من / إلى، فاضي = مفتوح) - برا الفترة مفيش كسب جديد والرصيد القديم بيتصرف عادي
ALTER TABLE `system_settings` ADD COLUMN `cashbackFrom` DATE NULL, ADD COLUMN `cashbackTo` DATE NULL;
