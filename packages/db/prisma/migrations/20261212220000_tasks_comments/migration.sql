-- AlterTable
ALTER TABLE `interviews` ADD COLUMN `reminder_sent_at` DATETIME(3) NULL;

-- CreateTable
CREATE TABLE `tasks` (
    `id` CHAR(26) NOT NULL,
    `org_id` CHAR(26) NOT NULL,
    `title` VARCHAR(160) NOT NULL,
    `kind` VARCHAR(20) NOT NULL DEFAULT 'other',
    `status` VARCHAR(20) NOT NULL DEFAULT 'open',
    `due_at` DATETIME(3) NOT NULL,
    `note` VARCHAR(1000) NULL,
    `assignee_id` CHAR(26) NOT NULL,
    `created_by` CHAR(26) NULL,
    `subject_type` VARCHAR(20) NULL,
    `subject_id` CHAR(26) NULL,
    `source_key` VARCHAR(120) NULL,
    `reminded_at` DATETIME(3) NULL,
    `done_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `tasks_source_key_key`(`source_key`),
    INDEX `tasks_assignee_id_status_due_at_idx`(`assignee_id`, `status`, `due_at`),
    INDEX `tasks_status_reminded_at_due_at_idx`(`status`, `reminded_at`, `due_at`),
    INDEX `tasks_subject_type_subject_id_idx`(`subject_type`, `subject_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `comments` (
    `id` CHAR(26) NOT NULL,
    `org_id` CHAR(26) NOT NULL,
    `subject_type` VARCHAR(20) NOT NULL,
    `subject_id` CHAR(26) NOT NULL,
    `client_org_id` CHAR(26) NULL,
    `visibility` VARCHAR(20) NOT NULL DEFAULT 'internal',
    `body` TEXT NOT NULL,
    `mentions` JSON NOT NULL,
    `author_id` CHAR(26) NOT NULL,
    `author_type` VARCHAR(20) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `deleted_at` DATETIME(3) NULL,

    INDEX `comments_subject_type_subject_id_created_at_idx`(`subject_type`, `subject_id`, `created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

