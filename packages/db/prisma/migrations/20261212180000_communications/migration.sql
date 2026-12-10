-- CreateTable
CREATE TABLE `message_templates` (
    `id` CHAR(26) NOT NULL,
    `org_id` CHAR(26) NOT NULL,
    `name` VARCHAR(80) NOT NULL,
    `channel` VARCHAR(20) NOT NULL,
    `subject` VARCHAR(150) NULL,
    `body` TEXT NOT NULL,
    `is_active` BOOLEAN NOT NULL DEFAULT true,
    `created_by` CHAR(26) NOT NULL,
    `updated_by` CHAR(26) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `message_templates_org_id_channel_is_active_idx`(`org_id`, `channel`, `is_active`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `messages` (
    `id` CHAR(26) NOT NULL,
    `org_id` CHAR(26) NOT NULL,
    `channel` VARCHAR(20) NOT NULL,
    `template_id` CHAR(26) NULL,
    `candidate_id` CHAR(26) NOT NULL,
    `application_id` CHAR(26) NULL,
    `to_address` VARCHAR(191) NULL,
    `subject` VARCHAR(200) NULL,
    `body` TEXT NOT NULL,
    `status` VARCHAR(20) NOT NULL DEFAULT 'queued',
    `provider_message_id` VARCHAR(191) NULL,
    `error` VARCHAR(500) NULL,
    `sent_by` CHAR(26) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `sent_at` DATETIME(3) NULL,
    `delivered_at` DATETIME(3) NULL,

    INDEX `messages_application_id_created_at_idx`(`application_id`, `created_at`),
    INDEX `messages_candidate_id_created_at_idx`(`candidate_id`, `created_at`),
    INDEX `messages_status_created_at_idx`(`status`, `created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `notification_preferences` (
    `user_id` CHAR(26) NOT NULL,
    `email` BOOLEAN NOT NULL DEFAULT true,
    `whatsapp` BOOLEAN NOT NULL DEFAULT true,
    `sms` BOOLEAN NOT NULL DEFAULT false,
    `updated_at` DATETIME(3) NOT NULL,

    PRIMARY KEY (`user_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `messages` ADD CONSTRAINT `messages_template_id_fkey` FOREIGN KEY (`template_id`) REFERENCES `message_templates`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

