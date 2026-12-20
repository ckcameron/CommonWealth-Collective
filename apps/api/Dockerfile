FROM node:22-trixie-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY tsconfig.json ./
COPY src ./src
RUN npm run build && npm prune --omit=dev
# Use the official AWS RDS CA bundle; the runtime enforces certificate checks.
RUN node --input-type=module -e "import {writeFileSync} from 'node:fs'; const r=await fetch('https://truststore.pki.rds.amazonaws.com/global/global-bundle.pem'); if(!r.ok) throw Error('RDS CA download failed'); const data=await r.text(); if(!data.includes('-----BEGIN CERTIFICATE-----')) throw Error('Invalid CA bundle'); writeFileSync('/tmp/rds-global-bundle.pem',data)"

FROM gcr.io/distroless/nodejs22-debian13:nonroot
ENV NODE_ENV=production DATABASE_SSL_CA=/app/rds-global-bundle.pem
WORKDIR /app
COPY --from=build --chown=65532:65532 /app/package.json ./
COPY --from=build --chown=65532:65532 /app/node_modules ./node_modules
COPY --from=build --chown=65532:65532 /app/dist ./dist
COPY --from=build --chown=65532:65532 /tmp/rds-global-bundle.pem ./rds-global-bundle.pem
USER 65532:65532
EXPOSE 8080
CMD ["/app/dist/server.js"]
