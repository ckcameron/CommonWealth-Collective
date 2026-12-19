FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY tsconfig.json ./
COPY src ./src
RUN npm run build && npm prune --omit=dev
# Use the official AWS RDS CA bundle; the runtime enforces certificate checks.
RUN wget -q -O /tmp/rds-global-bundle.pem https://truststore.pki.rds.amazonaws.com/global/global-bundle.pem \
    && test -s /tmp/rds-global-bundle.pem

FROM node:22-alpine
ENV NODE_ENV=production DATABASE_SSL_CA=/app/rds-global-bundle.pem
WORKDIR /app
COPY --from=build --chown=node:node /app/package.json ./
COPY --from=build --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/dist ./dist
COPY --from=build --chown=node:node /tmp/rds-global-bundle.pem ./rds-global-bundle.pem
USER node
EXPOSE 8080
CMD ["node", "dist/server.js"]
