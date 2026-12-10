-- CreateTable
CREATE TABLE `interviews` (
    `id` CHAR(26) NOT NULL,
    `org_id` CHAR(26) NOT NULL,
    `application_id` CHAR(26) NOT NULL,
    `job_id` CHAR(26) NOT NULL,
    `candidate_id` CHAR(26) NOT NULL,
    `client_org_id` CHAR(26) NOT NULL,
    `round_no` TINYINT UNSIGNED NOT NULL,
    `title` VARCHAR(80) NOT NULL,
    `mode` VARCHAR(20) NOT NULL,
    `status` VARCHAR(20) NOT NULL DEFAULT 'proposed',
    `proposed_slots` JSON NULL,
    `scheduled_start` DATETIME(3) NULL,
    `scheduled_end` DATETIME(3) NULL,
    `meeting_link` VARCHAR(500) NULL,
    `location` VARCHAR(300) NULL,
    `notes` VARCHAR(1000) NULL,
    `reschedule_note` VARCHAR(500) NULL,
    `reschedule_requested_at` DATETIME(3) NULL,
    `cancel_reason` VARCHAR(500) NULL,
    `outcome_at` DATETIME(3) NULL,
    `created_by` CHAR(26) NOT NULL,
    `created_by_type` VARCHAR(20) NOT NULL,
    `updated_by` CHAR(26) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,
    `version` INTEGER NOT NULL DEFAULT 1,

    INDEX `interviews_client_org_id_status_scheduled_start_idx`(`client_org_id`, `status`, `scheduled_start`),
    INDEX `interviews_org_id_status_scheduled_start_idx`(`org_id`, `status`, `scheduled_start`),
    UNIQUE INDEX `interviews_application_id_round_no_key`(`application_id`, `round_no`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `interview_participants` (
    `interview_id` CHAR(26) NOT NULL,
    `user_id` CHAR(26) NOT NULL,
    `role` VARCHAR(20) NOT NULL DEFAULT 'interviewer',
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `interview_participants_user_id_idx`(`user_id`),
    PRIMARY KEY (`interview_id`, `user_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `interview_feedback` (
    `id` CHAR(26) NOT NULL,
    `interview_id` CHAR(26) NOT NULL,
    `user_id` CHAR(26) NOT NULL,
    `rating` TINYINT UNSIGNED NOT NULL,
    `recommendation` VARCHAR(20) NOT NULL,
    `scorecard` JSON NOT NULL,
    `comments` TEXT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `interview_feedback_interview_id_user_id_key`(`interview_id`, `user_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `interviews` ADD CONSTRAINT `interviews_application_id_fkey` FOREIGN KEY (`application_id`) REFERENCES `applications`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `interview_participants` ADD CONSTRAINT `interview_participants_interview_id_fkey` FOREIGN KEY (`interview_id`) REFERENCES `interviews`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `interview_feedback` ADD CONSTRAINT `interview_feedback_interview_id_fkey` FOREIGN KEY (`interview_id`) REFERENCES `interviews`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

