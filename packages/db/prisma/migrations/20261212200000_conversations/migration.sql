-- CreateTable
CREATE TABLE `conversation_messages` (
    `id` CHAR(26) NOT NULL,
    `org_id` CHAR(26) NOT NULL,
    `application_id` CHAR(26) NOT NULL,
    `candidate_id` CHAR(26) NOT NULL,
    `author_id` CHAR(26) NOT NULL,
    `author_type` VARCHAR(20) NOT NULL,
    `body` TEXT NOT NULL,
    `file_id` CHAR(26) NULL,
    `read_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `conversation_messages_application_id_created_at_idx`(`application_id`, `created_at`),
    INDEX `conversation_messages_candidate_id_created_at_idx`(`candidate_id`, `created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

