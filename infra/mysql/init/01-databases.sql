-- Runs once, on first start of an empty MySQL volume.
-- recruit        : local dev database (created by MYSQL_DATABASE)
-- recruit_test   : e2e tests
-- recruit_shadow : Prisma migrate dev shadow database
CREATE DATABASE IF NOT EXISTS recruit_test CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;
CREATE DATABASE IF NOT EXISTS recruit_shadow CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;
GRANT ALL PRIVILEGES ON recruit_test.* TO 'recruit'@'%';
GRANT ALL PRIVILEGES ON recruit_shadow.* TO 'recruit'@'%';
FLUSH PRIVILEGES;
