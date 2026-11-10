# syntax=docker/dockerfile:1
FROM node:24-alpine AS base
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1

FROM base AS deps
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund

FROM deps AS dev
COPY . .
EXPOSE 3000
CMD ["npm", "run", "dev"]

FROM deps AS builder
COPY . .
RUN npm run build

FROM base AS runner
LABEL io.lab.catalog.contract="1"
ENV NODE_ENV=production \
    PORT=3000 \
    HOSTNAME=0.0.0.0
RUN addgroup --system --gid 1001 lab \
    && adduser --system --uid 1001 --ingroup lab lab
COPY --from=builder --chown=lab:lab /app/.next/standalone ./
COPY --from=builder --chown=lab:lab /app/.next/static ./.next/static
COPY --from=builder --chown=lab:lab /app/public ./public
USER lab
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:3000/health/live',{signal:AbortSignal.timeout(3000)}).then(async r=>{const b=await r.json();if(!r.ok||b.status!=='ok'||b.service!=='lab-web')process.exit(1)}).catch(()=>process.exit(1))"
CMD ["node", "server.js"]
