# Local infrastructure

`docker-compose.yml` runs the data services for local development (docs/hld.md §9.3). It is not used for staging or production.

```bash
pnpm infra:up      # start and wait until healthy, then create the bucket
pnpm infra:down    # stop (data is kept)
pnpm infra:reset   # stop and delete all data volumes
```

## Services

| Service       | Image                          | Host port                  | Credentials                          |
| ------------- | ------------------------------ | -------------------------- | ------------------------------------ |
| MySQL 8.4     | `mysql:8.4`                    | 3307                       | `recruit` / `recruit` (root: `root`) |
| Redis 7.4     | `redis:7.4-alpine`             | 6380                       | none                                 |
| Elasticsearch | `elasticsearch:8.19.26`        | 9200                       | security disabled                    |
| MinIO         | `pgsty/minio` (pinned release) | 9010 (S3), 9011 (console)  | `recruit` / `recruit-secret`         |
| Mailpit       | `axllent/mailpit:v1.34.0`      | 1026 (SMTP), 8026 (web UI) | any                                  |

Host ports are offset from the usual defaults so they do not clash with a native MySQL or other projects' containers.
Override any of them with `MYSQL_PORT`, `REDIS_PORT`, `ELASTICSEARCH_PORT`, `MINIO_PORT`, `MINIO_CONSOLE_PORT`,
`SMTP_PORT` or `MAILPIT_UI_PORT` in your shell, and update `.env` to match.

## Databases

Created on the first start of an empty MySQL volume (`mysql/init/01-databases.sql`):

- `recruit`: local development
- `recruit_test`: e2e tests (`TEST_DATABASE_URL`)
- `recruit_shadow`: Prisma `migrate dev` shadow database

Changed the init script? Run `pnpm infra:reset` so it runs again.

## Object storage

`minio-init` creates the private bucket `recruit-files` (`S3_BUCKET`). The official MinIO images are no longer
published, so this uses the community-maintained `pgsty/minio` build; see docs/adr/0001-foundation-tooling.md.
