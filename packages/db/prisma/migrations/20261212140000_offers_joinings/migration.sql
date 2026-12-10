-- CreateTable
CREATE TABLE `offers` (
    `id` CHAR(26) NOT NULL,
    `org_id` CHAR(26) NOT NULL,
    `application_id` CHAR(26) NOT NULL,
    `job_id` CHAR(26) NOT NULL,
    `candidate_id` CHAR(26) NOT NULL,
    `client_org_id` CHAR(26) NOT NULL,
    `offered_ctc_paise` BIGINT UNSIGNED NOT NULL,
    `offer_date` DATE NOT NULL,
    `expected_joining_date` DATE NULL,
    `status` VARCHAR(20) NOT NULL DEFAULT 'made',
    `reason_code_id` BIGINT UNSIGNED NULL,
    `notes` VARCHAR(1000) NULL,
    `responded_at` DATETIME(3) NULL,
    `created_by` CHAR(26) NOT NULL,
    `created_by_type` VARCHAR(20) NOT NULL,
    `updated_by` CHAR(26) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,
    `version` INTEGER NOT NULL DEFAULT 1,

    UNIQUE INDEX `offers_application_id_key`(`application_id`),
    INDEX `offers_client_org_id_status_idx`(`client_org_id`, `status`),
    INDEX `offers_org_id_status_expected_joining_date_idx`(`org_id`, `status`, `expected_joining_date`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `joinings` (
    `id` CHAR(26) NOT NULL,
    `org_id` CHAR(26) NOT NULL,
    `application_id` CHAR(26) NOT NULL,
    `offer_id` CHAR(26) NOT NULL,
    `job_id` CHAR(26) NOT NULL,
    `candidate_id` CHAR(26) NOT NULL,
    `client_org_id` CHAR(26) NOT NULL,
    `status` VARCHAR(20) NOT NULL,
    `joined_on` DATE NULL,
    `replacement_days` SMALLINT UNSIGNED NOT NULL,
    `replacement_due_by` DATE NULL,
    `exit_date` DATE NULL,
    `exit_reason` VARCHAR(500) NULL,
    `replacement_owed` BOOLEAN NULL,
    `reason_code_id` BIGINT UNSIGNED NULL,
    `note` VARCHAR(500) NULL,
    `created_by` CHAR(26) NOT NULL,
    `updated_by` CHAR(26) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,
    `version` INTEGER NOT NULL DEFAULT 1,

    UNIQUE INDEX `joinings_application_id_key`(`application_id`),
    UNIQUE INDEX `joinings_offer_id_key`(`offer_id`),
    INDEX `joinings_client_org_id_status_joined_on_idx`(`client_org_id`, `status`, `joined_on`),
    INDEX `joinings_org_id_status_replacement_due_by_idx`(`org_id`, `status`, `replacement_due_by`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `joining_follow_ups` (
    `id` CHAR(26) NOT NULL,
    `joining_id` CHAR(26) NOT NULL,
    `day` SMALLINT UNSIGNED NOT NULL,
    `due_on` DATE NOT NULL,
    `outcome` VARCHAR(20) NULL,
    `note` VARCHAR(1000) NULL,
    `done_by` CHAR(26) NULL,
    `done_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `joining_follow_ups_done_at_due_on_idx`(`done_at`, `due_on`),
    UNIQUE INDEX `joining_follow_ups_joining_id_day_key`(`joining_id`, `day`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `offers` ADD CONSTRAINT `offers_application_id_fkey` FOREIGN KEY (`application_id`) REFERENCES `applications`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `joinings` ADD CONSTRAINT `joinings_application_id_fkey` FOREIGN KEY (`application_id`) REFERENCES `applications`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `joinings` ADD CONSTRAINT `joinings_offer_id_fkey` FOREIGN KEY (`offer_id`) REFERENCES `offers`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `joining_follow_ups` ADD CONSTRAINT `joining_follow_ups_joining_id_fkey` FOREIGN KEY (`joining_id`) REFERENCES `joinings`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

