FROM node:24-alpine
WORKDIR /app
ENV NODE_ENV=production PORT=3001 DATA_DIR=/app/data
COPY package*.json ./
RUN npm ci --omit=dev || npm install --omit=dev
COPY src ./src
# Si el contexto de build incluye el frontend compilado en ./frontend/dist, se sirve.
# En el despliegue en un solo contenedor se copia junto al backend (ver README).
COPY . .
RUN mkdir -p /app/data/uploads && chown -R node:node /app
USER node
VOLUME ["/app/data"]
EXPOSE 3001
HEALTHCHECK --interval=30s --timeout=5s --retries=3 \
  CMD wget -qO- http://127.0.0.1:3001/api/health || exit 1
CMD ["node", "src/server.js"]
