-- CreateTable
CREATE TABLE `resume_builder_docs` (
    `id` CHAR(26) NOT NULL,
    `org_id` CHAR(26) NOT NULL,
    `candidate_id` CHAR(26) NOT NULL,
    `name` VARCHAR(80) NOT NULL,
    `template_key` VARCHAR(20) NOT NULL,
    `content` JSON NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,
    `deleted_at` DATETIME(3) NULL,
    `version` INTEGER NOT NULL DEFAULT 1,

    INDEX `resume_builder_docs_candidate_id_deleted_at_idx`(`candidate_id`, `deleted_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

