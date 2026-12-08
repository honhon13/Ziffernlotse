# Der Produktdienst (Website, Download, Update-Auskunft, KI-Frage, /admin) als Container.
#
# Ein Bild für Prod UND Staging: Alles, was sich unterscheidet, kommt beim Start
# aus der Umgebung (deploy/prod.env, deploy/staging.env). Beim Bau sind keine
# Geheimnisse nötig und keine im Bild. Gebaut wird bei GitHub
# (.github/workflows/dienst.yml), betrieben auf dem Server (deploy/, docs/betrieb.md).

FROM node:22-alpine AS abhaengigkeiten
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund

FROM node:22-alpine AS bau
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
COPY --from=abhaengigkeiten /app/node_modules ./node_modules
COPY . .
RUN npm run build

FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3000 \
    HOSTNAME=0.0.0.0
RUN addgroup -S -g 1001 dienst && adduser -S -u 1001 -G dienst dienst
COPY --from=bau --chown=dienst:dienst /app/.next/standalone ./
COPY --from=bau --chown=dienst:dienst /app/.next/static ./.next/static
COPY --from=bau --chown=dienst:dienst /app/public ./public
USER dienst
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD wget -q -O /dev/null http://127.0.0.1:3000/api/gesund || exit 1
CMD ["node", "server.js"]
