# syntax=docker/dockerfile:1.7

# TICKETFARSI production image.
# Targets:
#   runner   -> Next.js standalone server (non-root)
#   migrator -> Prisma CLI + seed, used as a one-shot Compose job

FROM node:24-alpine AS base
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1

FROM base AS deps
COPY package.json package-lock.json ./
# The project's postinstall runs `prisma generate`, but the schema is not copied yet.
RUN npm ci --ignore-scripts

FROM base AS builder
COPY --from=deps /app/node_modules ./node_modules
COPY . .

# Module-level env validation runs during `next build`. These values are build-only
# placeholders and are never present in the runtime image.
ENV DATABASE_URL=postgresql://build:build@localhost:5432/build?schema=public
ENV AUTH_SECRET=build-only-auth-secret-build-only-auth-secret
ENV OTP_PEPPER=build-only-otp-pepper-build-only-otp-pepper

RUN npm run db:generate
RUN npm run build

FROM base AS migrator
COPY package.json package-lock.json ./
COPY prisma ./prisma
COPY prisma.config.ts tsconfig.json ./
# Phase 5 bootstrap: allow `docker compose run --rm migrate npm run admin:create`
# without shipping the full application source in the migrator image.
# create-admin imports these modules at runtime, so they must be copied too.
COPY scripts ./scripts
COPY src/lib/auth/password.ts ./src/lib/auth/password.ts
COPY src/lib/auth/authorization.ts ./src/lib/auth/authorization.ts
COPY src/lib/auth/permissions.ts ./src/lib/auth/permissions.ts
# postinstall generates the Prisma client now that the schema exists.
RUN npm ci

FROM base AS runner
ENV NODE_ENV=production
ENV PORT=3000
ENV HOSTNAME=0.0.0.0
ENV ATTACHMENT_STORAGE_DIR=/var/lib/ticketfarsi/uploads

RUN addgroup --system --gid 1001 nodejs \
  && adduser --system --uid 1001 --ingroup nodejs nextjs \
  && mkdir -p /var/lib/ticketfarsi/uploads \
  && chown -R nextjs:nodejs /var/lib/ticketfarsi/uploads \
  && chmod 700 /var/lib/ticketfarsi/uploads

COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/.next/static ./.next/static

USER nextjs

EXPOSE 3000

HEALTHCHECK --interval=10s --timeout=5s --start-period=30s --retries=5 \
  CMD node -e "fetch('http://127.0.0.1:3000/api/health').then((r) => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["node", "server.js"]
