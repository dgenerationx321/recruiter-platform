-- CreateTable
CREATE TABLE `calendar_feeds` (
    `user_id` CHAR(26) NOT NULL,
    `token_hash` CHAR(64) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `last_fetched_at` DATETIME(3) NULL,

    UNIQUE INDEX `calendar_feeds_token_hash_key`(`token_hash`),
    PRIMARY KEY (`user_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

