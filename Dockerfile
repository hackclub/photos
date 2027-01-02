# syntax=docker/dockerfile:1.7
FROM oven/bun:1.4.5 AS base
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1

FROM base AS builder
COPY package.json bun.lock ./
RUN --mount=type=cache,target=/root/.bun/install/cache \
    bun install --frozen-lockfile --production=false
COPY . .
RUN bun run build \
  && bun build scripts/migrate.ts --target=bun --outfile=.next/standalone/migrate.js

FROM base
ENV PORT=3000 HOSTNAME=0.0.0.0
COPY --from=builder --chown=bun:bun /app/.next/standalone ./
COPY --from=builder --chown=bun:bun /app/.next/static ./.next/static
COPY --from=builder --chown=bun:bun /app/public ./public
COPY --from=builder --chown=bun:bun /app/drizzle ./drizzle
USER bun
EXPOSE 3000
CMD ["sh", "-c", "bun migrate.js && exec bun server.js"]
