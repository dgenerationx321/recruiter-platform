# Operations runbook

How we build, release, watch and recover the platform. Architecture context: docs/hld.md §9.

## Environments

| Environment | Where                                                 | Data                                                           |
| ----------- | ----------------------------------------------------- | -------------------------------------------------------------- |
| Local       | `pnpm infra:up` + `pnpm dev`                          | docker-compose (MySQL, Redis, Elasticsearch, MinIO, Mailpit)   |
| Staging     | One droplet, `infra/deploy/compose.prod.yml`          | Its own managed MySQL, Redis, Spaces bucket and search cluster |
| Production  | Same layout as staging, separate DigitalOcean project | Separate managed services; nothing shared with staging         |

Staging gets every release first. Production is promoted only from an image tag that has run
on staging.

## Images

Built from the repository root (CI builds all five on every pull request):

```bash
docker build -f infra/docker/node-app.Dockerfile --build-arg APP=api -t $REGISTRY/recruit-api:$RELEASE .
docker build -f infra/docker/node-app.Dockerfile --build-arg APP=worker -t $REGISTRY/recruit-worker:$RELEASE .
docker build -f infra/docker/node-app.Dockerfile --build-arg APP=api --target migrate -t $REGISTRY/recruit-migrate:$RELEASE .
for app in web-candidate web-client web-internal; do
  docker build -f infra/docker/next-app.Dockerfile --build-arg APP=$app \
    --build-arg NEXT_PUBLIC_API_URL=https://api.<domain> \
    --build-arg NEXT_PUBLIC_SITE_URL=https://jobs.<domain> \
    -t $REGISTRY/recruit-$app:$RELEASE .
done
```

`NEXT_PUBLIC_*` values are compiled into the web images, so staging and production build
their own web images.

## Releasing

1. Merge to `main` with CI green.
2. Build and push the seven images with `RELEASE=<git sha>`.
3. On the server, set `RELEASE` in `deploy/.env`. The steps follow docs/hld.md §9.3, where
   migrations must stay backward compatible:
   ```bash
   docker compose -f infra/deploy/compose.prod.yml --env-file deploy/.env run --rm migrate
   docker compose -f infra/deploy/compose.prod.yml --env-file deploy/.env run --rm api node -e "0"  # pulls images
   docker compose -f infra/deploy/compose.prod.yml --env-file deploy/.env up -d worker
   docker compose -f infra/deploy/compose.prod.yml --env-file deploy/.env up -d api
   docker compose -f infra/deploy/compose.prod.yml --env-file deploy/.env up -d web-candidate web-client web-internal nginx
   ```
4. After a release:
   - run `pnpm db:seed` against the environment (it is idempotent, and it syncs role
     permissions for new features);
   - check that `/health/ready` on the API and worker returns 200.

**Rollback.** Set `RELEASE` back to the previous sha and repeat step 3 without `migrate`.
Migrations are additive, so the old code still runs on the new schema. Never roll a migration
back by hand; write a new one.

## Configuration and secrets

- `deploy/.env` on the server: every variable in `.env.example`, with real values. Never commit
  it.
  - Generate the secrets (JWT keys, `SECRET_BOX_KEY`) per environment.
  - Set `AI_PROVIDER=anthropic` with `ANTHROPIC_API_KEY` for real parsing and scoring.
  - `AI_PROVIDER=rules` keeps everything working without a model.
- CORS origins and cookie domains must list the three web hosts.

## Health and monitoring

- **Health endpoints.**
  - `GET /health/live`: the process is up (restart policy).
  - `GET /health/ready`: MySQL, Redis, Elasticsearch and object storage all answer. The load
    balancer and compose health checks use it.
  - The API serves both on 4000 and the worker on 4001. The web apps serve `GET /api/health`.
- **Uptime checks** (DigitalOcean Monitoring or any uptime service), every minute:
  - `https://api.<domain>/health/ready`
  - `https://jobs.<domain>/api/health`
  - `https://client.<domain>/api/health`
  - `https://app.<domain>/api/health`

  Alert the on-call channel after 2 failures.

- **Logs.** Logs are structured JSON (pino) with a `requestId` carried into worker jobs.
  Follow them with `docker compose logs -f api worker`, or ship them to a log store.
- **Queues.** Failed jobs stay in Redis for 7 days (`removeOnFail`). The `outbox_events` table
  shows events not yet relayed (`published_at IS NULL`) and their last error. A growing backlog
  means the worker is down or a queue is stuck.
- **Errors.** Add Sentry (`@sentry/nestjs`, `@sentry/nextjs`) with a DSN per environment when
  we have one; the global exception filter is the hook point.
- **AI spend.** `ai_runs` records tokens and cost per call. Watch the monthly total per feature
  against the budget in docs/prd.md §6.3.

## Backups and restore

| Data                    | Backup                                                                                      | Retention                                 |
| ----------------------- | ------------------------------------------------------------------------------------------- | ----------------------------------------- |
| MySQL (managed)         | Daily automated backups and point-in-time recovery                                          | 7 days PITR; weekly snapshot kept 30 days |
| Object storage (Spaces) | Bucket versioning on; lifecycle removes old versions after 30 days                          | 30 days                                   |
| Redis                   | None needed: queues are rebuilt from `outbox_events`, sessions sign in again                | —                                         |
| Elasticsearch           | None needed: rebuilt from MySQL by re-emitting `job.updated` and `candidate.updated` events | —                                         |

**Restore drill, monthly, on staging:**

1. Restore last night's MySQL backup to a new cluster.
2. Point staging at it.
3. Run `migrate`.
4. Check that a known candidate, job and application open in each portal.
5. Record the time it took.

The targets are RPO 24 hours (minutes with PITR) and RTO 2 hours.

## Incident basics

- **The API is up but pages fail.** Check `/health/ready`, then the managed database's
  connection count.
- **No emails.** Check the SMTP provider, then the notifications queue for failed jobs, then
  `outbox_events` that are not yet relayed.
- **Search is empty or stale.** The worker re-indexes on events. Re-emit them for the affected
  rows, or recreate the index (the versioned alias in `VersionedIndex` makes this safe).
