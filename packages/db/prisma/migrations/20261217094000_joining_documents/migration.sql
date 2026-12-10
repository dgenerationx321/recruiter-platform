-- CreateTable
CREATE TABLE `joining_documents` (
    `id` CHAR(26) NOT NULL,
    `org_id` CHAR(26) NOT NULL,
    `offer_id` CHAR(26) NOT NULL,
    `application_id` CHAR(26) NOT NULL,
    `candidate_id` CHAR(26) NOT NULL,
    `file_id` CHAR(26) NOT NULL,
    `doc_type` VARCHAR(20) NOT NULL,
    `uploaded_by` CHAR(26) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `deleted_at` DATETIME(3) NULL,

    UNIQUE INDEX `joining_documents_file_id_key`(`file_id`),
    INDEX `joining_documents_offer_id_deleted_at_idx`(`offer_id`, `deleted_at`),
    INDEX `joining_documents_candidate_id_idx`(`candidate_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

