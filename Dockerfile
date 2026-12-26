FROM node:24-bookworm-slim AS web
WORKDIR /src/web
COPY web/package.json web/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY web/ ./
RUN npm run build

FROM node:24-bookworm AS deps
WORKDIR /src/server
COPY server/package.json server/package-lock.json ./
# The text reader ships builds for browsers and larger language files that are not needed here.
RUN npm ci --omit=dev --no-audit --no-fund && find node_modules/tesseract.js-core -name '*.wasm.js' -delete && rm -rf node_modules/@tesseract.js-data/*/4.0.0 node_modules/tesseract.js/dist

FROM node:24-bookworm-slim
ARG VERSION=dev
ENV NODE_ENV=production TANK_VERSION=$VERSION TANK_DATA=/data TANK_WEB=/app/web PORT=8080 HOST=0.0.0.0 MALLOC_ARENA_MAX=2
WORKDIR /app
COPY --from=deps /src/server/node_modules ./node_modules
COPY server/package.json ./
COPY server/src ./src
COPY --from=web /src/web/dist ./web
RUN mkdir -p /data && chown node:node /data
USER node
VOLUME /data
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s CMD ["node", "-e", "fetch('http://127.0.0.1:8080/api/health').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"]
CMD ["node", "src/main.ts"]
