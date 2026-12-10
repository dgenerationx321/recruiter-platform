-- CreateTable
CREATE TABLE `saved_jobs` (
    `user_id` CHAR(26) NOT NULL,
    `job_id` CHAR(26) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `saved_jobs_user_id_created_at_idx`(`user_id`, `created_at`),
    PRIMARY KEY (`user_id`, `job_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `job_alerts` (
    `id` CHAR(26) NOT NULL,
    `user_id` CHAR(26) NOT NULL,
    `criteria` JSON NOT NULL,
    `frequency` VARCHAR(20) NOT NULL,
    `last_sent_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `job_alerts_user_id_idx`(`user_id`),
    INDEX `job_alerts_frequency_last_sent_at_idx`(`frequency`, `last_sent_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

