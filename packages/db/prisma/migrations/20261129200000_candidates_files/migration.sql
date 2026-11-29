-- CreateTable
CREATE TABLE `files` (
    `id` CHAR(26) NOT NULL,
    `org_id` CHAR(26) NOT NULL,
    `bucket` VARCHAR(63) NOT NULL,
    `key` VARCHAR(500) NOT NULL,
    `original_name` VARCHAR(255) NOT NULL,
    `mime` VARCHAR(100) NOT NULL,
    `size` INTEGER UNSIGNED NOT NULL,
    `checksum` CHAR(64) NOT NULL,
    `scan_status` VARCHAR(20) NOT NULL DEFAULT 'pending',
    `scanned_at` DATETIME(3) NULL,
    `owner_type` VARCHAR(40) NOT NULL,
    `owner_id` VARCHAR(40) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `created_by` CHAR(26) NULL,
    `deleted_at` DATETIME(3) NULL,

    INDEX `files_owner_type_owner_id_idx`(`owner_type`, `owner_id`),
    INDEX `files_checksum_idx`(`checksum`),
    UNIQUE INDEX `files_key_key`(`key`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `candidates` (
    `id` CHAR(26) NOT NULL,
    `org_id` CHAR(26) NOT NULL,
    `user_id` CHAR(26) NULL,
    `full_name` VARCHAR(150) NULL,
    `email` VARCHAR(254) NULL,
    `phone` VARCHAR(20) NULL,
    `dob` DATE NULL,
    `headline` VARCHAR(200) NULL,
    `current_title` VARCHAR(150) NULL,
    `current_company` VARCHAR(150) NULL,
    `total_exp_months` SMALLINT UNSIGNED NULL,
    `current_ctc_paise` BIGINT UNSIGNED NULL,
    `expected_ctc_paise` BIGINT UNSIGNED NULL,
    `notice_days` SMALLINT UNSIGNED NULL,
    `current_location_id` BIGINT UNSIGNED NULL,
    `work_modes` JSON NULL,
    `summary` TEXT NULL,
    `source` VARCHAR(20) NOT NULL,
    `visibility` VARCHAR(20) NOT NULL DEFAULT 'recruiters',
    `profile_score` TINYINT UNSIGNED NOT NULL DEFAULT 0,
    `dedupe_key` CHAR(64) NULL,
    `possible_duplicate_of_id` CHAR(26) NULL,
    `last_active_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,
    `created_by` CHAR(26) NULL,
    `updated_by` CHAR(26) NULL,
    `deleted_at` DATETIME(3) NULL,
    `version` INTEGER NOT NULL DEFAULT 1,

    INDEX `candidates_org_id_dedupe_key_idx`(`org_id`, `dedupe_key`),
    INDEX `candidates_org_id_updated_at_idx`(`org_id`, `updated_at`),
    UNIQUE INDEX `candidates_user_id_key`(`user_id`),
    UNIQUE INDEX `candidates_org_id_email_key`(`org_id`, `email`),
    UNIQUE INDEX `candidates_org_id_phone_key`(`org_id`, `phone`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `candidate_experiences` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `candidate_id` CHAR(26) NOT NULL,
    `position` SMALLINT UNSIGNED NOT NULL,
    `title` VARCHAR(150) NOT NULL,
    `company` VARCHAR(150) NOT NULL,
    `start_date` DATE NULL,
    `end_date` DATE NULL,
    `is_current` BOOLEAN NOT NULL DEFAULT false,
    `description` TEXT NULL,

    INDEX `candidate_experiences_candidate_id_position_idx`(`candidate_id`, `position`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `candidate_educations` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `candidate_id` CHAR(26) NOT NULL,
    `position` SMALLINT UNSIGNED NOT NULL,
    `qualification_id` BIGINT UNSIGNED NULL,
    `degree` VARCHAR(150) NOT NULL,
    `institution` VARCHAR(200) NULL,
    `specialization` VARCHAR(150) NULL,
    `start_year` SMALLINT UNSIGNED NULL,
    `end_year` SMALLINT UNSIGNED NULL,
    `grade` VARCHAR(30) NULL,

    INDEX `candidate_educations_candidate_id_position_idx`(`candidate_id`, `position`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `candidate_skills` (
    `candidate_id` CHAR(26) NOT NULL,
    `skill_id` BIGINT UNSIGNED NOT NULL,
    `years` TINYINT UNSIGNED NULL,
    `position` SMALLINT UNSIGNED NOT NULL DEFAULT 0,

    INDEX `candidate_skills_skill_id_idx`(`skill_id`),
    PRIMARY KEY (`candidate_id`, `skill_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `candidate_preferred_locations` (
    `candidate_id` CHAR(26) NOT NULL,
    `location_id` BIGINT UNSIGNED NOT NULL,
    `position` SMALLINT UNSIGNED NOT NULL DEFAULT 0,

    INDEX `candidate_preferred_locations_location_id_idx`(`location_id`),
    PRIMARY KEY (`candidate_id`, `location_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `candidate_documents` (
    `id` CHAR(26) NOT NULL,
    `candidate_id` CHAR(26) NOT NULL,
    `file_id` CHAR(26) NOT NULL,
    `doc_type` VARCHAR(20) NOT NULL DEFAULT 'resume',
    `is_primary` BOOLEAN NOT NULL DEFAULT false,
    `apply_mode` VARCHAR(10) NOT NULL,
    `parse_status` VARCHAR(20) NOT NULL DEFAULT 'queued',
    `parse_error` VARCHAR(500) NULL,
    `parsed_at` DATETIME(3) NULL,
    `parsed_data` JSON NULL,
    `text_content` MEDIUMTEXT NULL,
    `text_hash` CHAR(64) NULL,
    `reviewed_at` DATETIME(3) NULL,
    `uploaded_by` CHAR(26) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `deleted_at` DATETIME(3) NULL,

    INDEX `candidate_documents_candidate_id_created_at_idx`(`candidate_id`, `created_at`),
    INDEX `candidate_documents_text_hash_idx`(`text_hash`),
    UNIQUE INDEX `candidate_documents_file_id_key`(`file_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `ai_runs` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `org_id` CHAR(26) NULL,
    `feature` VARCHAR(40) NOT NULL,
    `provider` VARCHAR(20) NOT NULL,
    `model` VARCHAR(80) NOT NULL,
    `prompt_version` VARCHAR(40) NOT NULL,
    `input_hash` CHAR(64) NOT NULL,
    `status` VARCHAR(20) NOT NULL,
    `input_tokens` INTEGER UNSIGNED NOT NULL DEFAULT 0,
    `output_tokens` INTEGER UNSIGNED NOT NULL DEFAULT 0,
    `cost_micro_usd` BIGINT UNSIGNED NOT NULL DEFAULT 0,
    `latency_ms` INTEGER UNSIGNED NOT NULL DEFAULT 0,
    `error` VARCHAR(1000) NULL,
    `entity_type` VARCHAR(40) NULL,
    `entity_id` VARCHAR(40) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `ai_runs_feature_created_at_idx`(`feature`, `created_at`),
    INDEX `ai_runs_entity_type_entity_id_idx`(`entity_type`, `entity_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `candidates` ADD CONSTRAINT `candidates_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `candidates` ADD CONSTRAINT `candidates_current_location_id_fkey` FOREIGN KEY (`current_location_id`) REFERENCES `locations`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `candidate_experiences` ADD CONSTRAINT `candidate_experiences_candidate_id_fkey` FOREIGN KEY (`candidate_id`) REFERENCES `candidates`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `candidate_educations` ADD CONSTRAINT `candidate_educations_candidate_id_fkey` FOREIGN KEY (`candidate_id`) REFERENCES `candidates`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `candidate_educations` ADD CONSTRAINT `candidate_educations_qualification_id_fkey` FOREIGN KEY (`qualification_id`) REFERENCES `qualifications`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `candidate_skills` ADD CONSTRAINT `candidate_skills_candidate_id_fkey` FOREIGN KEY (`candidate_id`) REFERENCES `candidates`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `candidate_skills` ADD CONSTRAINT `candidate_skills_skill_id_fkey` FOREIGN KEY (`skill_id`) REFERENCES `skills`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `candidate_preferred_locations` ADD CONSTRAINT `candidate_preferred_locations_candidate_id_fkey` FOREIGN KEY (`candidate_id`) REFERENCES `candidates`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `candidate_preferred_locations` ADD CONSTRAINT `candidate_preferred_locations_location_id_fkey` FOREIGN KEY (`location_id`) REFERENCES `locations`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `candidate_documents` ADD CONSTRAINT `candidate_documents_candidate_id_fkey` FOREIGN KEY (`candidate_id`) REFERENCES `candidates`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `candidate_documents` ADD CONSTRAINT `candidate_documents_file_id_fkey` FOREIGN KEY (`file_id`) REFERENCES `files`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

