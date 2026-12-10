-- CreateTable
CREATE TABLE `leads` (
    `id` CHAR(26) NOT NULL,
    `org_id` CHAR(26) NOT NULL,
    `company_name` VARCHAR(200) NOT NULL,
    `contact_name` VARCHAR(120) NOT NULL,
    `email` VARCHAR(254) NOT NULL,
    `phone` VARCHAR(20) NULL,
    `city` VARCHAR(100) NULL,
    `openings` SMALLINT UNSIGNED NULL,
    `hiring_needs` TEXT NULL,
    `source` VARCHAR(20) NOT NULL,
    `stage` VARCHAR(20) NOT NULL DEFAULT 'new',
    `owner_id` CHAR(26) NULL,
    `next_follow_up_on` DATE NULL,
    `lost_reason` VARCHAR(300) NULL,
    `converted_org_id` CHAR(26) NULL,
    `created_by` CHAR(26) NULL,
    `updated_by` CHAR(26) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,
    `deleted_at` DATETIME(3) NULL,
    `version` INTEGER NOT NULL DEFAULT 1,

    UNIQUE INDEX `leads_converted_org_id_key`(`converted_org_id`),
    INDEX `leads_org_id_stage_updated_at_idx`(`org_id`, `stage`, `updated_at`),
    INDEX `leads_owner_id_stage_idx`(`owner_id`, `stage`),
    INDEX `leads_email_idx`(`email`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `lead_notes` (
    `id` CHAR(26) NOT NULL,
    `lead_id` CHAR(26) NOT NULL,
    `author_id` CHAR(26) NULL,
    `body` TEXT NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `lead_notes_lead_id_created_at_idx`(`lead_id`, `created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `lead_notes` ADD CONSTRAINT `lead_notes_lead_id_fkey` FOREIGN KEY (`lead_id`) REFERENCES `leads`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

