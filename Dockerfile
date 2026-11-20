FROM node:22-alpine

RUN apk add --no-cache ca-certificates tzdata

WORKDIR /app

# Copia manifestos de dependência
COPY package.json package-lock.json ./

# Instala apenas dependências de produção para manter a imagem leve
RUN npm ci --omit=dev && npm cache clean --force

# Copia código-fonte estritamente necessário ao runtime da aplicação
COPY index.html manifest.webmanifest asbuildo.ico sw.js sw-precache.js ./
COPY css/ ./css/
COPY js/ ./js/
COPY assets/ ./assets/
COPY scripts/dev-server.mjs \
     scripts/check-health.mjs \
     scripts/ensure-mongo.mjs \
     scripts/measurement-assets.mjs \
     scripts/measurement-media-chunks.mjs \
     scripts/measurement-photo-jobs.mjs \
     scripts/mongo-client.mjs \
     scripts/mongo-documents.mjs \
     scripts/mongo-store.mjs \
     scripts/sync-store.mjs \
     ./scripts/

# Garante diretórios persistentes com propriedade do usuário sem privilégios
RUN mkdir -p /app/.asbuildo-data /app/tools/tuya-recon && \
    chown -R node:node /app/.asbuildo-data /app/tools/tuya-recon

USER node

EXPOSE 5173

ENV NODE_ENV=production
ENV PORT=5173
ENV HOST=127.0.0.1
ENV ASBUILDO_TAILSCALE_SERVE=0

HEALTHCHECK --interval=30s --timeout=15s --start-period=45s --retries=3 \
  CMD node scripts/check-health.mjs 5173 127.0.0.1 || exit 1

ENTRYPOINT ["node", "--max-old-space-size=256", "scripts/dev-server.mjs"]
