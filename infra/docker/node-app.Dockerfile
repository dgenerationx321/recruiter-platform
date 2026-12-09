# syntax=docker/dockerfile:1.7
# The API or the worker (NestJS). Build from the repository root:
#   docker build -f infra/docker/node-app.Dockerfile --build-arg APP=api -t recruit-api .
#   docker build -f infra/docker/node-app.Dockerfile --build-arg APP=worker -t recruit-worker .
# The `migrate` target runs `prisma migrate deploy` once per release, before the apps start.

ARG NODE_VERSION=24.12.0

FROM node:${NODE_VERSION}-slim AS base
ENV PNPM_HOME=/pnpm PATH=/pnpm:$PATH CI=true
RUN corepack enable
WORKDIR /repo

FROM base AS build
ARG APP
COPY . .
# Install and build only the app and the workspace packages it depends on.
RUN --mount=type=cache,id=pnpm,target=/pnpm/store \
    pnpm install --frozen-lockfile --filter "@recruit/${APP}..." --filter "recruit-platform"
RUN pnpm turbo run build --filter=@recruit/${APP}...
# A self-contained production tree: the app, its built workspace packages, prod dependencies.
RUN --mount=type=cache,id=pnpm,target=/pnpm/store \
    pnpm --filter @recruit/${APP} deploy --prod --legacy /out

# One-shot schema migration for a release (docs/hld.md §9.3: migrations first).
FROM build AS migrate
WORKDIR /repo/packages/db
CMD ["pnpm", "exec", "prisma", "migrate", "deploy"]

FROM node:${NODE_VERSION}-slim AS runtime
ENV NODE_ENV=production
WORKDIR /app
COPY --from=build --chown=node:node /out ./
USER node
# API_PORT (4000) or WORKER_PORT (4001); both serve /health/live and /health/ready.
EXPOSE 4000 4001
CMD ["node", "dist/main.js"]
