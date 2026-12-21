# Rapport CRM: ein Container für API und Web-App.
# Start:     docker run ... rapport-crm              (Server auf Port 3001)
# Migration: docker run ... rapport-crm migrate      (mit DATABASE_URL_OWNER, vor jedem Start einer neuen Version)
# Secrets (DATABASE_URL, DATABASE_URL_OWNER, SESSION_SECRET, DATA_KEY) kommen aus dem Secret-Speicher des Anbieters.

FROM node:22-slim AS quellen
WORKDIR /app
COPY package.json package-lock.json ./
COPY shared/package.json shared/
COPY api/package.json api/
COPY web/package.json web/
# Optional: CA eines Firmen-Proxys als Build-Secret (docker build --secret id=npm_ca,src=ca.crt)
RUN --mount=type=secret,id=npm_ca,required=false \
    if [ -f /run/secrets/npm_ca ]; then export NODE_EXTRA_CA_CERTS=/run/secrets/npm_ca; fi; npm ci
COPY tsconfig.base.json ./
COPY shared shared
COPY web web

# Live-Demo (docker-compose.live.yml): Quellcode kommt vom Computer, Änderungen sind nach einem Refresh da
FROM quellen AS live
COPY api api
COPY docker-start.sh ./
RUN sed -i 's/\r$//' docker-start.sh
ENTRYPOINT ["sh", "docker-start.sh"]

FROM quellen AS build
# Demo: --build-arg VITE_NOTIZEN=1 baut die Test-Notizen (Pins) ein. In Produktion leer lassen.
ARG VITE_NOTIZEN=
RUN VITE_NOTIZEN=$VITE_NOTIZEN npm run build -w web && npm prune --omit=dev

FROM node:22-slim
ENV NODE_ENV=production HOST=0.0.0.0 PORT=3001 WEB_DIST=/app/web/dist
WORKDIR /app
COPY package.json package-lock.json tsconfig.base.json ./
COPY --from=build /app/node_modules node_modules
COPY shared/package.json shared/
COPY api/package.json api/
COPY shared shared
COPY api/src api/src
COPY api/drizzle api/drizzle
COPY api/data api/data
COPY api/tsconfig.json api/
COPY --from=build /app/web/dist web/dist
COPY docker-start.sh ./
# Windows-Zeilenenden (CRLF) entfernen, sonst bricht sh ab
RUN sed -i 's/\r$//' docker-start.sh
USER node
EXPOSE 3001
HEALTHCHECK --interval=30s --timeout=5s CMD node -e "fetch('http://127.0.0.1:'+process.env.PORT+'/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
ENTRYPOINT ["sh", "docker-start.sh"]
