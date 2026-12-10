-- الاسم التجاري للفرع في الفواتير والمستندات (فاضي = اسم الشركة)
ALTER TABLE `branches` ADD COLUMN `arTradeName` VARCHAR(150) NULL, ADD COLUMN `enTradeName` VARCHAR(150) NULL;
