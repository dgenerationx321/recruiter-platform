# syntax=docker/dockerfile:1.7
# A Next.js portal (standalone output). Build from the repository root:
#   docker build -f infra/docker/next-app.Dockerfile --build-arg APP=web-candidate \
#     --build-arg NEXT_PUBLIC_API_URL=https://api.example.com \
#     --build-arg NEXT_PUBLIC_SITE_URL=https://jobs.example.com -t recruit-web-candidate .
# NEXT_PUBLIC_* values are inlined at build time, so each environment builds its own image.

ARG NODE_VERSION=24.12.0

FROM node:${NODE_VERSION}-slim AS base
ENV PNPM_HOME=/pnpm PATH=/pnpm:$PATH CI=true NEXT_TELEMETRY_DISABLED=1
RUN corepack enable
WORKDIR /repo

FROM base AS build
ARG APP
ARG NEXT_PUBLIC_API_URL
ARG NEXT_PUBLIC_SITE_URL
ENV NEXT_PUBLIC_API_URL=${NEXT_PUBLIC_API_URL} NEXT_PUBLIC_SITE_URL=${NEXT_PUBLIC_SITE_URL}
COPY . .
# Install and build only the app and the workspace packages it depends on.
RUN --mount=type=cache,id=pnpm,target=/pnpm/store \
    pnpm install --frozen-lockfile --filter "@recruit/${APP}..." --filter "recruit-platform"
RUN pnpm turbo run build --filter=@recruit/${APP}...
# Standalone output has no public/ or static assets; gather them beside the server.
RUN mkdir -p /out && cp -r apps/${APP}/.next/standalone/. /out/ \
 && mkdir -p /out/apps/${APP}/.next && cp -r apps/${APP}/.next/static /out/apps/${APP}/.next/static \
 && if [ -d apps/${APP}/public ]; then cp -r apps/${APP}/public /out/apps/${APP}/public; fi \
 && printf '#!/bin/sh\nexec node apps/%s/server.js\n' "${APP}" > /out/start.sh && chmod +x /out/start.sh

FROM node:${NODE_VERSION}-slim AS runtime
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 HOSTNAME=0.0.0.0 PORT=3000
WORKDIR /app
COPY --from=build --chown=node:node /out ./
USER node
EXPOSE 3000
# /api/health answers 200 when the server is up.
CMD ["./start.sh"]
