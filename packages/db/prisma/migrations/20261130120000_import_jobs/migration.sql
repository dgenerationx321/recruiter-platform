-- CreateTable
CREATE TABLE `import_jobs` (
    `id` CHAR(26) NOT NULL,
    `org_id` CHAR(26) NOT NULL,
    `kind` VARCHAR(20) NOT NULL,
    `file_id` CHAR(26) NOT NULL,
    `status` VARCHAR(20) NOT NULL DEFAULT 'queued',
    `total_rows` INTEGER UNSIGNED NULL,
    `processed_rows` INTEGER UNSIGNED NOT NULL DEFAULT 0,
    `created_count` INTEGER UNSIGNED NOT NULL DEFAULT 0,
    `duplicate_count` INTEGER UNSIGNED NOT NULL DEFAULT 0,
    `failed_count` INTEGER UNSIGNED NOT NULL DEFAULT 0,
    `skipped_count` INTEGER UNSIGNED NOT NULL DEFAULT 0,
    `error` VARCHAR(500) NULL,
    `created_by` CHAR(26) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `started_at` DATETIME(3) NULL,
    `finished_at` DATETIME(3) NULL,
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `import_jobs_org_id_created_at_idx`(`org_id`, `created_at`),
    UNIQUE INDEX `import_jobs_file_id_key`(`file_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `import_rows` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `import_job_id` CHAR(26) NOT NULL,
    `row_no` INTEGER UNSIGNED NOT NULL,
    `label` VARCHAR(255) NOT NULL,
    `outcome` VARCHAR(20) NOT NULL,
    `candidate_id` CHAR(26) NULL,
    `message` VARCHAR(500) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `import_rows_import_job_id_outcome_row_no_idx`(`import_job_id`, `outcome`, `row_no`),
    UNIQUE INDEX `import_rows_import_job_id_row_no_key`(`import_job_id`, `row_no`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `import_jobs` ADD CONSTRAINT `import_jobs_file_id_fkey` FOREIGN KEY (`file_id`) REFERENCES `files`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `import_rows` ADD CONSTRAINT `import_rows_import_job_id_fkey` FOREIGN KEY (`import_job_id`) REFERENCES `import_jobs`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

