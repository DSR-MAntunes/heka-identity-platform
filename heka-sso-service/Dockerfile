FROM node:22-bookworm@sha256:a9d1a8d55c021ed343f07bf360b214da01a663c00e1ea1ab925e64b296611a31 AS packages

SHELL ["/bin/bash", "-o", "pipefail", "-c"]

RUN mkdir -p /opt/heka-sso-service
WORKDIR /opt/heka-sso-service

COPY package*.json yarn.lock .yarnrc.yml ./
COPY .yarn ./.yarn
# ui is a yarn workspace — its manifest must be present at install time
COPY ui/package.json ./ui/

# The cache mount keeps the downloaded packages between builds, so a dependency change
# only downloads what is new.
RUN --mount=type=cache,target=/root/.yarn/berry/cache yarn install --immutable

# The build output is the same on every platform, so it runs once on the build machine instead of
# under emulation for arm64. The install repeats the one above; when both platforms are the same,
# BuildKit runs it only once.
FROM --platform=$BUILDPLATFORM node:22-bookworm@sha256:a9d1a8d55c021ed343f07bf360b214da01a663c00e1ea1ab925e64b296611a31 AS builder

SHELL ["/bin/bash", "-o", "pipefail", "-c"]

RUN mkdir -p /opt/heka-sso-service
WORKDIR /opt/heka-sso-service

COPY package*.json yarn.lock .yarnrc.yml ./
COPY .yarn ./.yarn
COPY ui/package.json ./ui/
RUN --mount=type=cache,target=/root/.yarn/berry/cache yarn install --immutable

COPY . .
# `yarn build` chains the login-page UI build (vite → dist/oidc/pages/ui) and
# the nest build, which copies the hand-authored pages into dist/oidc/pages
RUN yarn build

FROM node:22-bookworm-slim@sha256:bb1bfa8eeb0ecbb463fc52f1b689d147b73f53cc57ab6cf0d22eb27504e27070

# curl is used by the Compose health check, tini runs as PID 1
RUN apt-get update \
  && apt-get install -y --no-install-recommends ca-certificates curl tini \
  && rm -rf /var/lib/apt/lists/*

ENV NODE_ENV=production
# `npx mikro-orm` would otherwise ask the npm registry for a newer npm at every start
ENV NPM_CONFIG_UPDATE_NOTIFIER=false

# node:22-bookworm-slim ships an unprivileged 'node' user; the service needs no root privilege.
RUN mkdir -p /opt/heka-sso-service && chown node:node /opt/heka-sso-service
WORKDIR /opt/heka-sso-service

# The packages (built for the target platform) first, then the build output: a code change only
# replaces the small layers below.
COPY --from=packages --chown=node:node /opt/heka-sso-service/node_modules ./node_modules
COPY --from=packages --chown=node:node /opt/heka-sso-service/package*.json ./
COPY --from=packages --chown=node:node /opt/heka-sso-service/yarn.lock ./
COPY --from=packages --chown=node:node /opt/heka-sso-service/.yarn ./.yarn
COPY --from=packages --chown=node:node /opt/heka-sso-service/.yarnrc.yml ./
COPY --from=builder --chown=node:node /opt/heka-sso-service/tsconfig*.json ./
COPY --from=builder --chown=node:node /opt/heka-sso-service/migrations ./migrations
COPY --from=builder --chown=node:node /opt/heka-sso-service/dist ./dist

USER node

# NestJS sends the stop signal to itself again after its shutdown hooks, and PID 1 ignores it, so
# node must not be PID 1. tini passes the stop signal on, and `exec` lets it reach node.
ENTRYPOINT ["/usr/bin/tini", "--"]

# Starts the compiled dist/ instead of compiling again at every start like `yarn start`.
CMD ["sh", "-c", "yarn migration:up && exec node dist/main"]
