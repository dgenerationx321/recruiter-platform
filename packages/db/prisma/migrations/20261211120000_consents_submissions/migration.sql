-- CreateTable
CREATE TABLE `consents` (
    `id` CHAR(26) NOT NULL,
    `org_id` CHAR(26) NOT NULL,
    `candidate_id` CHAR(26) NOT NULL,
    `application_id` CHAR(26) NOT NULL,
    `client_org_id` CHAR(26) NOT NULL,
    `job_id` CHAR(26) NOT NULL,
    `purpose` VARCHAR(30) NOT NULL DEFAULT 'share_with_client',
    `status` VARCHAR(20) NOT NULL DEFAULT 'pending',
    `notice_version` VARCHAR(40) NOT NULL,
    `channel` VARCHAR(20) NOT NULL DEFAULT 'portal',
    `requested_by` CHAR(26) NOT NULL,
    `requested_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `responded_at` DATETIME(3) NULL,

    INDEX `consents_application_id_requested_at_idx`(`application_id`, `requested_at`),
    INDEX `consents_candidate_id_client_org_id_status_idx`(`candidate_id`, `client_org_id`, `status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `candidate_ownerships` (
    `id` CHAR(26) NOT NULL,
    `org_id` CHAR(26) NOT NULL,
    `candidate_id` CHAR(26) NOT NULL,
    `client_org_id` CHAR(26) NOT NULL,
    `recruiter_id` CHAR(26) NOT NULL,
    `starts_at` DATETIME(3) NOT NULL,
    `expires_at` DATETIME(3) NOT NULL,

    INDEX `candidate_ownerships_candidate_id_client_org_id_expires_at_idx`(`candidate_id`, `client_org_id`, `expires_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `submissions` (
    `id` CHAR(26) NOT NULL,
    `org_id` CHAR(26) NOT NULL,
    `application_id` CHAR(26) NOT NULL,
    `client_org_id` CHAR(26) NOT NULL,
    `job_id` CHAR(26) NOT NULL,
    `candidate_id` CHAR(26) NOT NULL,
    `submitted_by` CHAR(26) NOT NULL,
    `consent_id` CHAR(26) NOT NULL,
    `summary` TEXT NOT NULL,
    `key_points` JSON NOT NULL,
    `client_status` VARCHAR(20) NOT NULL DEFAULT 'pending',
    `client_reason_code_id` BIGINT UNSIGNED NULL,
    `client_feedback` VARCHAR(2000) NULL,
    `decided_by` CHAR(26) NULL,
    `decided_at` DATETIME(3) NULL,
    `contact_revealed_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,
    `version` INTEGER NOT NULL DEFAULT 1,

    UNIQUE INDEX `submissions_application_id_key`(`application_id`),
    INDEX `submissions_client_org_id_client_status_created_at_idx`(`client_org_id`, `client_status`, `created_at`),
    INDEX `submissions_candidate_id_client_org_id_created_at_idx`(`candidate_id`, `client_org_id`, `created_at`),
    INDEX `submissions_job_id_client_status_idx`(`job_id`, `client_status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `consents` ADD CONSTRAINT `consents_application_id_fkey` FOREIGN KEY (`application_id`) REFERENCES `applications`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `submissions` ADD CONSTRAINT `submissions_application_id_fkey` FOREIGN KEY (`application_id`) REFERENCES `applications`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

