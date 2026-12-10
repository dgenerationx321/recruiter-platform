-- CreateTable
CREATE TABLE `export_jobs` (
    `id` CHAR(26) NOT NULL,
    `org_id` CHAR(26) NOT NULL,
    `kind` VARCHAR(20) NOT NULL,
    `label` VARCHAR(200) NOT NULL,
    `params` JSON NOT NULL,
    `status` VARCHAR(20) NOT NULL DEFAULT 'queued',
    `total_rows` INTEGER UNSIGNED NULL,
    `processed_rows` INTEGER UNSIGNED NOT NULL DEFAULT 0,
    `file_id` CHAR(26) NULL,
    `error` VARCHAR(500) NULL,
    `created_by` CHAR(26) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `started_at` DATETIME(3) NULL,
    `finished_at` DATETIME(3) NULL,
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `export_jobs_created_by_created_at_idx`(`created_by`, `created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

