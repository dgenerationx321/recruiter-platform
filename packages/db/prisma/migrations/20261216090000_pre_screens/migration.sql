-- CreateTable
CREATE TABLE `pre_screens` (
    `id` CHAR(26) NOT NULL,
    `org_id` CHAR(26) NOT NULL,
    `application_id` CHAR(26) NOT NULL,
    `token_hash` CHAR(64) NOT NULL,
    `token_enc` VARCHAR(255) NOT NULL,
    `status` VARCHAR(20) NOT NULL DEFAULT 'sent',
    `expires_at` DATETIME(3) NOT NULL,
    `started_at` DATETIME(3) NULL,
    `completed_at` DATETIME(3) NULL,
    `summary` JSON NULL,
    `summary_mode` VARCHAR(10) NULL,
    `created_by` CHAR(26) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `pre_screens_token_hash_key`(`token_hash`),
    INDEX `pre_screens_application_id_created_at_idx`(`application_id`, `created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `pre_screen_turns` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `pre_screen_id` CHAR(26) NOT NULL,
    `role` VARCHAR(10) NOT NULL,
    `question_id` BIGINT UNSIGNED NULL,
    `text` VARCHAR(2000) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `pre_screen_turns_pre_screen_id_id_idx`(`pre_screen_id`, `id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `pre_screen_turns` ADD CONSTRAINT `pre_screen_turns_pre_screen_id_fkey` FOREIGN KEY (`pre_screen_id`) REFERENCES `pre_screens`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

