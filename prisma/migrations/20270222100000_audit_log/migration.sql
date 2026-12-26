CREATE TABLE `audit_logs` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `userId` INT NOT NULL,
  `branchId` INT NULL,
  `action` VARCHAR(40) NOT NULL,
  `entity` VARCHAR(40) NOT NULL,
  `entityId` INT NULL,
  `details` JSON NULL,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  INDEX `audit_logs_entity_entityId_idx` (`entity`, `entityId`),
  INDEX `audit_logs_userId_createdAt_idx` (`userId`, `createdAt`),
  INDEX `audit_logs_branchId_createdAt_idx` (`branchId`, `createdAt`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
