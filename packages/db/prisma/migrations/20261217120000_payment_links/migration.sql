-- CreateTable
CREATE TABLE `payment_links` (
    `id` CHAR(26) NOT NULL,
    `invoice_id` CHAR(26) NOT NULL,
    `provider` VARCHAR(20) NOT NULL DEFAULT 'razorpay',
    `external_id` VARCHAR(64) NOT NULL,
    `url` VARCHAR(500) NOT NULL,
    `amount_paise` BIGINT UNSIGNED NOT NULL,
    `status` VARCHAR(20) NOT NULL DEFAULT 'created',
    `paid_at` DATETIME(3) NULL,
    `created_by` CHAR(26) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `payment_links_external_id_key`(`external_id`),
    INDEX `payment_links_invoice_id_created_at_idx`(`invoice_id`, `created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

