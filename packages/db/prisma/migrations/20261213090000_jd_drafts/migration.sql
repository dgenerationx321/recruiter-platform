-- CreateTable
CREATE TABLE `jd_drafts` (
    `id` CHAR(26) NOT NULL,
    `org_id` CHAR(26) NOT NULL,
    `requested_by` CHAR(26) NOT NULL,
    `requester_org_id` CHAR(26) NOT NULL,
    `input` JSON NOT NULL,
    `status` VARCHAR(20) NOT NULL DEFAULT 'pending',
    `mode` VARCHAR(20) NULL,
    `output` JSON NULL,
    `error` VARCHAR(500) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `completed_at` DATETIME(3) NULL,

    INDEX `jd_drafts_requested_by_created_at_idx`(`requested_by`, `created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

