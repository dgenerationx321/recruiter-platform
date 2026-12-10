-- CreateTable
CREATE TABLE `invoices` (
    `id` CHAR(26) NOT NULL,
    `org_id` CHAR(26) NOT NULL,
    `client_org_id` CHAR(26) NOT NULL,
    `invoice_no` VARCHAR(20) NULL,
    `kind` VARCHAR(20) NOT NULL,
    `status` VARCHAR(20) NOT NULL DEFAULT 'draft',
    `joining_id` CHAR(26) NULL,
    `contract_id` CHAR(26) NULL,
    `issue_date` DATE NULL,
    `due_date` DATE NULL,
    `supplier_state` VARCHAR(100) NULL,
    `place_of_supply` VARCHAR(100) NULL,
    `subtotal_paise` BIGINT UNSIGNED NOT NULL,
    `cgst_paise` BIGINT UNSIGNED NOT NULL,
    `sgst_paise` BIGINT UNSIGNED NOT NULL,
    `igst_paise` BIGINT UNSIGNED NOT NULL,
    `total_paise` BIGINT UNSIGNED NOT NULL,
    `paid_paise` BIGINT UNSIGNED NOT NULL DEFAULT 0,
    `credited_paise` BIGINT UNSIGNED NOT NULL DEFAULT 0,
    `snapshot` JSON NULL,
    `placement` JSON NULL,
    `notes` VARCHAR(1000) NULL,
    `created_by` CHAR(26) NOT NULL,
    `updated_by` CHAR(26) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,
    `version` INTEGER NOT NULL DEFAULT 1,

    UNIQUE INDEX `invoices_invoice_no_key`(`invoice_no`),
    UNIQUE INDEX `invoices_joining_id_key`(`joining_id`),
    INDEX `invoices_client_org_id_status_idx`(`client_org_id`, `status`),
    INDEX `invoices_status_due_date_idx`(`status`, `due_date`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `invoice_items` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `invoice_id` CHAR(26) NOT NULL,
    `position` SMALLINT UNSIGNED NOT NULL,
    `description` VARCHAR(300) NOT NULL,
    `sac` CHAR(6) NOT NULL,
    `amount_paise` BIGINT UNSIGNED NOT NULL,

    INDEX `invoice_items_invoice_id_position_idx`(`invoice_id`, `position`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `payments` (
    `id` CHAR(26) NOT NULL,
    `org_id` CHAR(26) NOT NULL,
    `invoice_id` CHAR(26) NOT NULL,
    `amount_paise` BIGINT UNSIGNED NOT NULL,
    `received_on` DATE NOT NULL,
    `method` VARCHAR(20) NOT NULL,
    `reference` VARCHAR(100) NULL,
    `created_by` CHAR(26) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `payments_invoice_id_idx`(`invoice_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `credit_notes` (
    `id` CHAR(26) NOT NULL,
    `org_id` CHAR(26) NOT NULL,
    `invoice_id` CHAR(26) NOT NULL,
    `credit_no` VARCHAR(20) NOT NULL,
    `amount_paise` BIGINT UNSIGNED NOT NULL,
    `cgst_paise` BIGINT UNSIGNED NOT NULL,
    `sgst_paise` BIGINT UNSIGNED NOT NULL,
    `igst_paise` BIGINT UNSIGNED NOT NULL,
    `total_paise` BIGINT UNSIGNED NOT NULL,
    `reason` VARCHAR(300) NOT NULL,
    `issued_on` DATE NOT NULL,
    `created_by` CHAR(26) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `credit_notes_credit_no_key`(`credit_no`),
    INDEX `credit_notes_invoice_id_idx`(`invoice_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `document_sequences` (
    `series` VARCHAR(20) NOT NULL,
    `last` INTEGER UNSIGNED NOT NULL,

    PRIMARY KEY (`series`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `invoice_items` ADD CONSTRAINT `invoice_items_invoice_id_fkey` FOREIGN KEY (`invoice_id`) REFERENCES `invoices`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `payments` ADD CONSTRAINT `payments_invoice_id_fkey` FOREIGN KEY (`invoice_id`) REFERENCES `invoices`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `credit_notes` ADD CONSTRAINT `credit_notes_invoice_id_fkey` FOREIGN KEY (`invoice_id`) REFERENCES `invoices`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

