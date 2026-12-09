-- CreateTable
CREATE TABLE `applications` (
    `id` CHAR(26) NOT NULL,
    `org_id` CHAR(26) NOT NULL,
    `job_id` CHAR(26) NOT NULL,
    `candidate_id` CHAR(26) NOT NULL,
    `client_org_id` CHAR(26) NOT NULL,
    `source` VARCHAR(20) NOT NULL,
    `stage` VARCHAR(30) NOT NULL DEFAULT 'new',
    `status` VARCHAR(20) NOT NULL DEFAULT 'active',
    `owner_recruiter_id` CHAR(26) NULL,
    `knockout_failed` BOOLEAN NOT NULL DEFAULT false,
    `applied_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `last_stage_change_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,
    `created_by` CHAR(26) NULL,
    `updated_by` CHAR(26) NULL,
    `version` INTEGER NOT NULL DEFAULT 1,

    INDEX `applications_job_id_status_stage_idx`(`job_id`, `status`, `stage`),
    INDEX `applications_candidate_id_idx`(`candidate_id`),
    INDEX `applications_owner_recruiter_id_status_idx`(`owner_recruiter_id`, `status`),
    INDEX `applications_client_org_id_status_idx`(`client_org_id`, `status`),
    UNIQUE INDEX `applications_job_id_candidate_id_key`(`job_id`, `candidate_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `application_stage_history` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `application_id` CHAR(26) NOT NULL,
    `from_stage` VARCHAR(30) NULL,
    `to_stage` VARCHAR(30) NOT NULL,
    `from_status` VARCHAR(20) NULL,
    `to_status` VARCHAR(20) NOT NULL,
    `reason_code_id` BIGINT UNSIGNED NULL,
    `note` VARCHAR(1000) NULL,
    `actor_id` CHAR(26) NULL,
    `actor_type` VARCHAR(20) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `application_stage_history_application_id_id_idx`(`application_id`, `id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `screening_answers` (
    `application_id` CHAR(26) NOT NULL,
    `question_id` BIGINT UNSIGNED NOT NULL,
    `prompt` VARCHAR(500) NOT NULL,
    `answer` VARCHAR(2000) NOT NULL,
    `passed` BOOLEAN NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    PRIMARY KEY (`application_id`, `question_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `applications` ADD CONSTRAINT `applications_job_id_fkey` FOREIGN KEY (`job_id`) REFERENCES `jobs`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `applications` ADD CONSTRAINT `applications_candidate_id_fkey` FOREIGN KEY (`candidate_id`) REFERENCES `candidates`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `application_stage_history` ADD CONSTRAINT `application_stage_history_application_id_fkey` FOREIGN KEY (`application_id`) REFERENCES `applications`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `application_stage_history` ADD CONSTRAINT `application_stage_history_reason_code_id_fkey` FOREIGN KEY (`reason_code_id`) REFERENCES `reason_codes`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `screening_answers` ADD CONSTRAINT `screening_answers_application_id_fkey` FOREIGN KEY (`application_id`) REFERENCES `applications`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

