-- CreateTable
CREATE TABLE `screening_calls` (
    `id` CHAR(26) NOT NULL,
    `org_id` CHAR(26) NOT NULL,
    `application_id` CHAR(26) NOT NULL,
    `recruiter_id` CHAR(26) NOT NULL,
    `outcome` VARCHAR(20) NOT NULL,
    `current_ctc_paise` BIGINT UNSIGNED NULL,
    `expected_ctc_paise` BIGINT UNSIGNED NULL,
    `notice_days` SMALLINT UNSIGNED NULL,
    `reason_for_change` VARCHAR(500) NULL,
    `communication_rating` TINYINT UNSIGNED NULL,
    `notes` TEXT NULL,
    `called_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `screening_calls_application_id_called_at_idx`(`application_id`, `called_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `qc_reviews` (
    `id` CHAR(26) NOT NULL,
    `org_id` CHAR(26) NOT NULL,
    `application_id` CHAR(26) NOT NULL,
    `job_id` CHAR(26) NOT NULL,
    `status` VARCHAR(20) NOT NULL DEFAULT 'pending',
    `note` VARCHAR(1000) NULL,
    `requested_by` CHAR(26) NOT NULL,
    `requested_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `checklist` JSON NULL,
    `comment` VARCHAR(1000) NULL,
    `reason_code_id` BIGINT UNSIGNED NULL,
    `screener_id` CHAR(26) NULL,
    `decided_at` DATETIME(3) NULL,

    INDEX `qc_reviews_application_id_requested_at_idx`(`application_id`, `requested_at`),
    INDEX `qc_reviews_job_id_status_idx`(`job_id`, `status`),
    INDEX `qc_reviews_org_id_status_requested_at_idx`(`org_id`, `status`, `requested_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `screening_calls` ADD CONSTRAINT `screening_calls_application_id_fkey` FOREIGN KEY (`application_id`) REFERENCES `applications`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `qc_reviews` ADD CONSTRAINT `qc_reviews_application_id_fkey` FOREIGN KEY (`application_id`) REFERENCES `applications`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `qc_reviews` ADD CONSTRAINT `qc_reviews_reason_code_id_fkey` FOREIGN KEY (`reason_code_id`) REFERENCES `reason_codes`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

