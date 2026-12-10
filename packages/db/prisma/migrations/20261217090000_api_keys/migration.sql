-- CreateTable
CREATE TABLE `api_keys` (
    `id` CHAR(26) NOT NULL,
    `org_id` CHAR(26) NOT NULL,
    `name` VARCHAR(80) NOT NULL,
    `prefix` CHAR(10) NOT NULL,
    `secret_hash` CHAR(64) NOT NULL,
    `scopes` JSON NOT NULL,
    `last_used_at` DATETIME(3) NULL,
    `expires_at` DATETIME(3) NULL,
    `revoked_at` DATETIME(3) NULL,
    `created_by` CHAR(26) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `api_keys_prefix_key`(`prefix`),
    INDEX `api_keys_org_id_created_at_idx`(`org_id`, `created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateIndex
CREATE INDEX `jobs_updated_at_id_idx` ON `jobs`(`updated_at`, `id`);

-- CreateIndex
CREATE INDEX `leads_updated_at_id_idx` ON `leads`(`updated_at`, `id`);

