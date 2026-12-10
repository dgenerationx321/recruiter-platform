-- CreateTable
CREATE TABLE `client_contracts` (
    `id` CHAR(26) NOT NULL,
    `org_id` CHAR(26) NOT NULL,
    `client_org_id` CHAR(26) NOT NULL,
    `fee_type` VARCHAR(20) NOT NULL,
    `fee_percent_bp` SMALLINT UNSIGNED NULL,
    `fee_amount_paise` BIGINT UNSIGNED NULL,
    `replacement_days` SMALLINT UNSIGNED NOT NULL,
    `payment_terms_days` SMALLINT UNSIGNED NOT NULL,
    `valid_from` DATE NOT NULL,
    `valid_to` DATE NULL,
    `notes` VARCHAR(1000) NULL,
    `created_by` CHAR(26) NOT NULL,
    `updated_by` CHAR(26) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,
    `deleted_at` DATETIME(3) NULL,
    `version` INTEGER NOT NULL DEFAULT 1,

    INDEX `client_contracts_client_org_id_valid_from_idx`(`client_org_id`, `valid_from`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

