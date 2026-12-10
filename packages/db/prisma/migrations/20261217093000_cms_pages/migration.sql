-- CreateTable
CREATE TABLE `cms_pages` (
    `id` CHAR(26) NOT NULL,
    `org_id` CHAR(26) NOT NULL,
    `slug` VARCHAR(60) NOT NULL,
    `title` VARCHAR(120) NOT NULL,
    `body_html` MEDIUMTEXT NOT NULL,
    `published` BOOLEAN NOT NULL DEFAULT false,
    `show_in_footer` BOOLEAN NOT NULL DEFAULT false,
    `created_by` CHAR(26) NOT NULL,
    `updated_by` CHAR(26) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,
    `version` INTEGER NOT NULL DEFAULT 1,

    UNIQUE INDEX `cms_pages_slug_key`(`slug`),
    INDEX `cms_pages_org_id_published_idx`(`org_id`, `published`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

