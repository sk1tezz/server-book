FROM node:22-bookworm-slim AS base
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*
FROM base AS deps
COPY package*.json ./
RUN npm ci --no-audit
FROM deps AS build
COPY . .
RUN npx prisma generate && npm run build && npm prune --omit=dev --ignore-scripts
FROM base AS runner
ENV NODE_ENV=production HOSTNAME=0.0.0.0 PORT=3000
COPY --from=build /app/.next/standalone ./
COPY --from=build /app/.next/static ./.next/static
COPY --from=build /app/public ./public
COPY --from=build /app/node_modules ./node_modules
COPY prisma ./prisma
COPY scripts ./scripts
COPY src/server ./src/server
COPY src/lib ./src/lib
COPY src/messages ./src/messages
COPY prisma.config.ts tsconfig.json package.json ./
USER node
HEALTHCHECK --interval=10s --timeout=5s --start-period=45s CMD node -e "fetch('http://127.0.0.1:'+process.env.PORT+'/api/health').then(r=>process.exit(r.ok?0:1))"
CMD ["sh","-c","./node_modules/.bin/prisma migrate deploy && npm run bootstrap && exec node server.js"]

