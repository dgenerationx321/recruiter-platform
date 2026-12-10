-- CreateTable
CREATE TABLE `voice_interviews` (
    `id` CHAR(26) NOT NULL,
    `org_id` CHAR(26) NOT NULL,
    `application_id` CHAR(26) NOT NULL,
    `token_hash` CHAR(64) NOT NULL,
    `token_enc` VARCHAR(255) NOT NULL,
    `status` VARCHAR(20) NOT NULL DEFAULT 'sent',
    `questions` JSON NOT NULL,
    `expires_at` DATETIME(3) NOT NULL,
    `started_at` DATETIME(3) NULL,
    `completed_at` DATETIME(3) NULL,
    `assessment` JSON NULL,
    `assessment_mode` VARCHAR(10) NULL,
    `created_by` CHAR(26) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `voice_interviews_token_hash_key`(`token_hash`),
    INDEX `voice_interviews_application_id_created_at_idx`(`application_id`, `created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `voice_answers` (
    `id` CHAR(26) NOT NULL,
    `voice_interview_id` CHAR(26) NOT NULL,
    `question_no` TINYINT UNSIGNED NOT NULL,
    `file_id` CHAR(26) NOT NULL,
    `duration_sec` SMALLINT UNSIGNED NOT NULL,
    `transcript` TEXT NULL,
    `transcript_status` VARCHAR(20) NOT NULL DEFAULT 'pending',
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `voice_answers_file_id_key`(`file_id`),
    UNIQUE INDEX `voice_answers_voice_interview_id_question_no_key`(`voice_interview_id`, `question_no`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `voice_answers` ADD CONSTRAINT `voice_answers_voice_interview_id_fkey` FOREIGN KEY (`voice_interview_id`) REFERENCES `voice_interviews`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

