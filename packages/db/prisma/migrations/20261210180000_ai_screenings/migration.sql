-- AlterTable
ALTER TABLE `applications` ADD COLUMN `ai_bucket` VARCHAR(20) NULL,
    ADD COLUMN `ai_score` TINYINT UNSIGNED NULL;

-- CreateTable
CREATE TABLE `ai_screenings` (
    `application_id` CHAR(26) NOT NULL,
    `org_id` CHAR(26) NOT NULL,
    `job_id` CHAR(26) NOT NULL,
    `status` VARCHAR(20) NOT NULL,
    `rubric_version` INTEGER NULL,
    `rubric_score` TINYINT UNSIGNED NULL,
    `rule_score` TINYINT UNSIGNED NULL,
    `final_score` TINYINT UNSIGNED NULL,
    `breakdown` JSON NULL,
    `rules` JSON NULL,
    `summary` TEXT NULL,
    `red_flags` JSON NULL,
    `suggested_questions` JSON NULL,
    `input_hash` CHAR(64) NULL,
    `error` VARCHAR(1000) NULL,
    `scored_at` DATETIME(3) NULL,
    `override_score` TINYINT UNSIGNED NULL,
    `override_reason` VARCHAR(500) NULL,
    `overridden_by` CHAR(26) NULL,
    `overridden_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,
    `version` INTEGER NOT NULL DEFAULT 1,

    INDEX `ai_screenings_job_id_status_idx`(`job_id`, `status`),
    PRIMARY KEY (`application_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateIndex
CREATE INDEX `applications_job_id_status_ai_score_idx` ON `applications`(`job_id`, `status`, `ai_score`);

-- AddForeignKey
ALTER TABLE `ai_screenings` ADD CONSTRAINT `ai_screenings_application_id_fkey` FOREIGN KEY (`application_id`) REFERENCES `applications`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

