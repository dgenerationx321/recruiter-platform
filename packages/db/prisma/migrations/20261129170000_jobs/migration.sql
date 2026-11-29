-- CreateTable
CREATE TABLE `jobs` (
    `id` CHAR(26) NOT NULL,
    `org_id` CHAR(26) NOT NULL,
    `client_org_id` CHAR(26) NOT NULL,
    `source` VARCHAR(20) NOT NULL,
    `title` VARCHAR(200) NOT NULL,
    `description` MEDIUMTEXT NOT NULL,
    `min_exp_months` SMALLINT UNSIGNED NOT NULL,
    `max_exp_months` SMALLINT UNSIGNED NOT NULL,
    `min_ctc_paise` BIGINT UNSIGNED NULL,
    `max_ctc_paise` BIGINT UNSIGNED NULL,
    `openings` SMALLINT UNSIGNED NOT NULL DEFAULT 1,
    `work_mode` VARCHAR(20) NOT NULL,
    `employment_type` VARCHAR(20) NOT NULL,
    `status` VARCHAR(30) NOT NULL DEFAULT 'draft',
    `visibility` VARCHAR(20) NOT NULL DEFAULT 'public',
    `priority` VARCHAR(10) NOT NULL DEFAULT 'normal',
    `sla_hours` SMALLINT UNSIGNED NULL,
    `closes_at` DATETIME(3) NULL,
    `slug` VARCHAR(220) NOT NULL,
    `submitted_at` DATETIME(3) NULL,
    `approved_by` CHAR(26) NULL,
    `approved_at` DATETIME(3) NULL,
    `published_at` DATETIME(3) NULL,
    `closed_at` DATETIME(3) NULL,
    `close_reason_id` BIGINT UNSIGNED NULL,
    `cloned_from_id` CHAR(26) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,
    `created_by` CHAR(26) NULL,
    `updated_by` CHAR(26) NULL,
    `deleted_at` DATETIME(3) NULL,
    `version` INTEGER NOT NULL DEFAULT 1,

    INDEX `jobs_client_org_id_status_idx`(`client_org_id`, `status`),
    INDEX `jobs_status_published_at_idx`(`status`, `published_at`),
    INDEX `jobs_org_id_status_idx`(`org_id`, `status`),
    UNIQUE INDEX `jobs_slug_key`(`slug`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `job_skills` (
    `job_id` CHAR(26) NOT NULL,
    `skill_id` BIGINT UNSIGNED NOT NULL,
    `is_must_have` BOOLEAN NOT NULL DEFAULT false,
    `weight` TINYINT UNSIGNED NOT NULL DEFAULT 3,
    `position` SMALLINT UNSIGNED NOT NULL DEFAULT 0,

    INDEX `job_skills_skill_id_idx`(`skill_id`),
    PRIMARY KEY (`job_id`, `skill_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `job_locations` (
    `job_id` CHAR(26) NOT NULL,
    `location_id` BIGINT UNSIGNED NOT NULL,
    `position` SMALLINT UNSIGNED NOT NULL DEFAULT 0,

    INDEX `job_locations_location_id_idx`(`location_id`),
    PRIMARY KEY (`job_id`, `location_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `job_screening_questions` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `job_id` CHAR(26) NOT NULL,
    `position` SMALLINT UNSIGNED NOT NULL,
    `prompt` VARCHAR(500) NOT NULL,
    `type` VARCHAR(20) NOT NULL,
    `options` JSON NULL,
    `is_required` BOOLEAN NOT NULL DEFAULT true,
    `is_knockout` BOOLEAN NOT NULL DEFAULT false,
    `expected_answer` VARCHAR(1000) NULL,

    INDEX `job_screening_questions_job_id_position_idx`(`job_id`, `position`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `job_assignments` (
    `job_id` CHAR(26) NOT NULL,
    `user_id` CHAR(26) NOT NULL,
    `role` VARCHAR(20) NOT NULL,
    `assigned_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `assigned_by` CHAR(26) NULL,

    INDEX `job_assignments_user_id_role_idx`(`user_id`, `role`),
    PRIMARY KEY (`job_id`, `user_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `job_status_history` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `job_id` CHAR(26) NOT NULL,
    `action` VARCHAR(30) NOT NULL,
    `from_status` VARCHAR(30) NULL,
    `to_status` VARCHAR(30) NOT NULL,
    `reason_code_id` BIGINT UNSIGNED NULL,
    `note` VARCHAR(1000) NULL,
    `actor_id` CHAR(26) NULL,
    `actor_type` VARCHAR(20) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `job_status_history_job_id_id_idx`(`job_id`, `id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `jobs` ADD CONSTRAINT `jobs_client_org_id_fkey` FOREIGN KEY (`client_org_id`) REFERENCES `organizations`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `jobs` ADD CONSTRAINT `jobs_close_reason_id_fkey` FOREIGN KEY (`close_reason_id`) REFERENCES `reason_codes`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `job_skills` ADD CONSTRAINT `job_skills_job_id_fkey` FOREIGN KEY (`job_id`) REFERENCES `jobs`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `job_skills` ADD CONSTRAINT `job_skills_skill_id_fkey` FOREIGN KEY (`skill_id`) REFERENCES `skills`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `job_locations` ADD CONSTRAINT `job_locations_job_id_fkey` FOREIGN KEY (`job_id`) REFERENCES `jobs`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `job_locations` ADD CONSTRAINT `job_locations_location_id_fkey` FOREIGN KEY (`location_id`) REFERENCES `locations`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `job_screening_questions` ADD CONSTRAINT `job_screening_questions_job_id_fkey` FOREIGN KEY (`job_id`) REFERENCES `jobs`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `job_assignments` ADD CONSTRAINT `job_assignments_job_id_fkey` FOREIGN KEY (`job_id`) REFERENCES `jobs`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `job_assignments` ADD CONSTRAINT `job_assignments_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `job_status_history` ADD CONSTRAINT `job_status_history_job_id_fkey` FOREIGN KEY (`job_id`) REFERENCES `jobs`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `job_status_history` ADD CONSTRAINT `job_status_history_reason_code_id_fkey` FOREIGN KEY (`reason_code_id`) REFERENCES `reason_codes`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

