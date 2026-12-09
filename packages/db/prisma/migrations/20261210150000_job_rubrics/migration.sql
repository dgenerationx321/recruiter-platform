-- CreateTable
CREATE TABLE `job_rubrics` (
    `job_id` CHAR(26) NOT NULL,
    `org_id` CHAR(26) NOT NULL,
    `status` VARCHAR(20) NOT NULL DEFAULT 'draft',
    `source` VARCHAR(20) NOT NULL,
    `criteria` JSON NOT NULL,
    `generated_at` DATETIME(3) NULL,
    `locked_at` DATETIME(3) NULL,
    `locked_by` CHAR(26) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,
    `updated_by` CHAR(26) NULL,
    `version` INTEGER NOT NULL DEFAULT 1,

    INDEX `job_rubrics_org_id_status_idx`(`org_id`, `status`),
    PRIMARY KEY (`job_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `job_rubrics` ADD CONSTRAINT `job_rubrics_job_id_fkey` FOREIGN KEY (`job_id`) REFERENCES `jobs`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

