# syntax=docker/dockerfile:1
FROM node:24-bookworm-slim AS build

WORKDIR /workspace
RUN corepack enable

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps ./apps
COPY packages ./packages
COPY scripts ./scripts
COPY tsconfig.json tsconfig.base.json vitest.config.ts eslint.config.mjs ./
COPY deployment/vite.config.mts ./deployment/vite.config.mts

RUN pnpm install --frozen-lockfile
RUN pnpm exec vite build --config deployment/vite.config.mts
RUN pnpm --dir apps/web exec vite build

FROM node:24-bookworm-slim AS server

WORKDIR /app
ENV NODE_ENV=production

RUN groupadd --gid 10001 terrarium \
  && useradd --uid 10001 --gid terrarium --create-home --shell /usr/sbin/nologin terrarium

COPY --from=build --chown=terrarium:terrarium /workspace/deployment/dist/server ./server

USER terrarium
EXPOSE 2567

CMD ["node", "server/server.mjs"]

FROM nginx:1.29-alpine AS proxy

COPY deployment/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /workspace/apps/web/dist /usr/share/nginx/html
