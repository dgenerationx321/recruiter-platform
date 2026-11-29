-- AlterTable
ALTER TABLE `organizations` ADD COLUMN `account_manager_id` CHAR(26) NULL,
    ADD COLUMN `billing_address` JSON NULL,
    ADD COLUMN `gstin` CHAR(15) NULL,
    ADD COLUMN `legal_name` VARCHAR(200) NULL,
    ADD COLUMN `settings` JSON NULL,
    ADD COLUMN `website` VARCHAR(255) NULL;

-- CreateTable
CREATE TABLE `teams` (
    `id` CHAR(26) NOT NULL,
    `org_id` CHAR(26) NOT NULL,
    `name` VARCHAR(100) NOT NULL,
    `description` VARCHAR(500) NULL,
    `lead_user_id` CHAR(26) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,
    `created_by` CHAR(26) NULL,
    `updated_by` CHAR(26) NULL,
    `deleted_at` DATETIME(3) NULL,
    `version` INTEGER NOT NULL DEFAULT 1,

    INDEX `teams_lead_user_id_idx`(`lead_user_id`),
    UNIQUE INDEX `teams_org_id_name_key`(`org_id`, `name`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `team_members` (
    `team_id` CHAR(26) NOT NULL,
    `user_id` CHAR(26) NOT NULL,
    `added_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `added_by` CHAR(26) NULL,

    INDEX `team_members_user_id_idx`(`user_id`),
    PRIMARY KEY (`team_id`, `user_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateIndex
CREATE UNIQUE INDEX `organizations_gstin_key` ON `organizations`(`gstin`);

-- CreateIndex
CREATE INDEX `organizations_account_manager_id_idx` ON `organizations`(`account_manager_id`);

-- AddForeignKey
ALTER TABLE `organizations` ADD CONSTRAINT `organizations_account_manager_id_fkey` FOREIGN KEY (`account_manager_id`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `teams` ADD CONSTRAINT `teams_org_id_fkey` FOREIGN KEY (`org_id`) REFERENCES `organizations`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `teams` ADD CONSTRAINT `teams_lead_user_id_fkey` FOREIGN KEY (`lead_user_id`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `team_members` ADD CONSTRAINT `team_members_team_id_fkey` FOREIGN KEY (`team_id`) REFERENCES `teams`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `team_members` ADD CONSTRAINT `team_members_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

