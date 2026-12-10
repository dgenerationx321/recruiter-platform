-- CreateTable
CREATE TABLE `calendar_connections` (
    `id` CHAR(26) NOT NULL,
    `user_id` CHAR(26) NOT NULL,
    `provider` VARCHAR(20) NOT NULL,
    `account_email` VARCHAR(254) NULL,
    `refresh_token_enc` TEXT NOT NULL,
    `access_token_enc` TEXT NULL,
    `access_expires_at` DATETIME(3) NULL,
    `status` VARCHAR(20) NOT NULL DEFAULT 'active',
    `last_error` VARCHAR(500) NULL,
    `last_synced_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `calendar_connections_user_id_provider_key`(`user_id`, `provider`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `calendar_event_links` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `connection_id` CHAR(26) NOT NULL,
    `interview_id` CHAR(26) NOT NULL,
    `external_id` VARCHAR(255) NOT NULL,
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `calendar_event_links_interview_id_idx`(`interview_id`),
    UNIQUE INDEX `calendar_event_links_connection_id_interview_id_key`(`connection_id`, `interview_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `calendar_event_links` ADD CONSTRAINT `calendar_event_links_connection_id_fkey` FOREIGN KEY (`connection_id`) REFERENCES `calendar_connections`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

