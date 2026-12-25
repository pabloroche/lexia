# Lexia en un solo contenedor: compila el frontend y lo sirve junto a la API.
# La arquitectura sigue siendo frontend/ + backend/ separados; para desplegarlos
# como servicios independientes usa docker-compose.yml.
FROM node:24-alpine AS frontend
WORKDIR /build/frontend
COPY frontend/package*.json ./
RUN npm ci || npm install
COPY frontend/ ./
RUN npm run build

FROM node:24-alpine AS backend-deps
WORKDIR /build/backend
COPY backend/package*.json ./
RUN npm ci --omit=dev || npm install --omit=dev

FROM node:24-alpine
WORKDIR /app/backend
ENV NODE_ENV=production \
    PORT=3001 \
    DATA_DIR=/app/data \
    FRONTEND_DIST=/app/frontend/dist
COPY --from=backend-deps /build/backend/node_modules ./node_modules
COPY backend/package.json ./
COPY backend/src ./src
COPY --from=frontend /build/frontend/dist /app/frontend/dist
RUN mkdir -p /app/data/uploads && chown -R node:node /app
USER node
VOLUME ["/app/data"]
EXPOSE 3001
HEALTHCHECK --interval=30s --timeout=5s --retries=3 \
  CMD wget -qO- http://127.0.0.1:3001/api/health || exit 1
CMD ["node", "src/server.js"]
