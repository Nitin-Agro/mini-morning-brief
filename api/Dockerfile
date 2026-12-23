FROM node:24-alpine AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build && npm prune --omit=dev

FROM node:24-alpine
ENV NODE_ENV=production
WORKDIR /app
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY --from=build /app/package.json ./
COPY migrations ./migrations
COPY scripts ./scripts
USER node
EXPOSE 4000
# Migrations are idempotent and lock-protected, so running them on every start is safe.
CMD ["sh", "-c", "node scripts/migrate.ts && node dist/main.js"]
