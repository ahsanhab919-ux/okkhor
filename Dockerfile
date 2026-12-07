# syntax=docker/dockerfile:1

FROM node:22-alpine AS base
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1

FROM base AS deps
COPY package.json package-lock.json ./
RUN npm ci

FROM base AS builder
# `NEXT_PUBLIC_*` values are inlined into the client bundle at build time, so they must arrive as
# build args (docker-compose.prod.yml passes them). `.dockerignore` keeps local `.env*` files out of
# the context, so these args are the only source of the public origin and CDN base.
ARG NEXT_PUBLIC_SITE_URL
ARG NEXT_PUBLIC_CDN_BASE_URL
ENV NEXT_PUBLIC_SITE_URL=$NEXT_PUBLIC_SITE_URL
ENV NEXT_PUBLIC_CDN_BASE_URL=$NEXT_PUBLIC_CDN_BASE_URL
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npm run build

FROM base AS prod-deps
COPY package.json package-lock.json ./
RUN npm ci --omit=dev

# Off-site DR backup runner (Phase P3): a one-shot `pg_dump -Fc` of the managed Postgres, uploaded to
# the `okkhor-db-dr` R2 bucket. It is its own stage so the runtime (`runner`) image never carries the
# owner-connection tooling. The VPS systemd timer runs this target on a schedule — see
# docs/runbooks/backup-restore.md. Keep this stage *before* `runner`: compose builds `runner` as the
# last stage by default.
FROM base AS backup
# The target is PostgreSQL 17; the matching client makes pg_dump speak the v17 wire format.
RUN apk add --no-cache postgresql17-client
COPY package.json package-lock.json ./
RUN npm ci
COPY scripts/backup-supabase-to-r2.ts ./scripts/backup-supabase-to-r2.ts
COPY src/modules/media/infrastructure/sigv4.ts ./src/modules/media/infrastructure/sigv4.ts
COPY src/modules/platform/infrastructure/backup-object-key.ts ./src/modules/platform/infrastructure/backup-object-key.ts
ENTRYPOINT ["node", "--import", "tsx", "./scripts/backup-supabase-to-r2.ts"]

# One-shot migration applier for the self-hosted compose stack. The schema lives in
# `supabase/migrations` and is applied with `supabase db push --remote=<owner url>`
# (scripts/db-migrate.mjs) — the same applier CI and the hosted projects use, recorded in
# `supabase_migrations.schema_migrations`. Kept as its own stage so the runtime `runner` image never
# carries the Supabase CLI or the migration sources. Like `backup`, keep it *before* `runner`.
FROM base AS migrate
COPY package.json package-lock.json ./
RUN npm ci
COPY supabase ./supabase
COPY scripts/db-migrate.mjs ./scripts/db-migrate.mjs
ENTRYPOINT ["node", "./scripts/db-migrate.mjs"]

FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
ENV PORT=3000
ENV HOSTNAME=0.0.0.0

RUN addgroup --system --gid 1001 nodejs \
  && adduser --system --uid 1001 nextjs

# ffmpeg powers the self-hosted HLS transcode runner (`§4.3`); it is the only consumer.
RUN apk add --no-cache ffmpeg

# Copy full production node_modules first (Next.js standalone does not trace every runtime
# dependency), then overlay the standalone output.
COPY --from=prod-deps --chown=nextjs:nodejs /app/node_modules ./node_modules
COPY --from=builder /app/public ./public
COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/.next/static ./.next/static

USER nextjs
EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:3000/api/health/ready').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["node", "server.js"]
