FROM node:22-bookworm@sha256:a9d1a8d55c021ed343f07bf360b214da01a663c00e1ea1ab925e64b296611a31 AS packages

WORKDIR /opt/heka-identity-service

# Install the packages before the sources are copied, so a code change reuses this layer.
COPY package.json yarn.lock .yarnrc.yml ./
COPY .yarn ./.yarn
# indybesu-vdr is a `portal:` dependency, so its folder must be present at install time
COPY indy-besu-vdr-pkg ./indy-besu-vdr-pkg

# The cache mount keeps the downloaded packages between builds, so a dependency change
# only downloads what is new.
RUN --mount=type=cache,target=/root/.yarn/berry/cache yarn install --immutable

# tsc gives the same output on every platform, so it runs once on the build machine instead of
# under emulation for arm64. The install repeats the one above; when both platforms are the same,
# BuildKit runs it only once.
FROM --platform=$BUILDPLATFORM node:22-bookworm@sha256:a9d1a8d55c021ed343f07bf360b214da01a663c00e1ea1ab925e64b296611a31 AS build

WORKDIR /opt/heka-identity-service
COPY package.json yarn.lock .yarnrc.yml ./
COPY .yarn ./.yarn
COPY indy-besu-vdr-pkg ./indy-besu-vdr-pkg
RUN --mount=type=cache,target=/root/.yarn/berry/cache yarn install --immutable

COPY . .
RUN yarn build

FROM node:22-bookworm-slim@sha256:bb1bfa8eeb0ecbb463fc52f1b689d147b73f53cc57ab6cf0d22eb27504e27070

# curl is used by the Compose health check, tini runs as PID 1
RUN apt-get update \
  && apt-get install -y --no-install-recommends ca-certificates curl tini \
  && rm -rf /var/lib/apt/lists/*

# With `production` the service refuses the publicly known development defaults
# (src/config/insecure-defaults.ts); the Compose files set `development` for local use.
ENV NODE_ENV=production
# `npx mikro-orm` would otherwise ask the npm registry for a newer npm at every start
ENV NPM_CONFIG_UPDATE_NOTIFIER=false

# node:22-bookworm-slim ships an unprivileged 'node' user. The service saves uploads in files/ and
# rewrites docs/swagger-spec.yaml at every start, so 'node' owns the whole app directory.
RUN mkdir -p /opt/heka-identity-service/files && chown -R node:node /opt/heka-identity-service
WORKDIR /opt/heka-identity-service

# The packages first, then the sources: a code change only replaces the small layers below.
COPY --from=packages --chown=node:node /opt/heka-identity-service/node_modules ./node_modules
# The sources stay in the image: `yarn migration:up` loads mikro-orm.config.ts, src/ and migrations/ with tsx.
COPY --chown=node:node . .
COPY --from=packages --chown=node:node /opt/heka-identity-service/.yarn/install-state.gz ./.yarn/
COPY --from=build --chown=node:node /opt/heka-identity-service/dist ./dist

USER node

# NestJS sends the stop signal to itself again after its shutdown hooks, and PID 1 ignores it, so
# node must not be PID 1. tini passes the stop signal on, and `exec` lets it reach node.
ENTRYPOINT ["/usr/bin/tini", "--"]

# tsconfig-paths resolves the short imports (e.g. 'common/auth') against dist/, as `yarn start` does against src/.
CMD ["sh", "-c", "yarn migration:up && TS_NODE_BASEURL=./dist exec node -r tsconfig-paths/register -r @openwallet-foundation/askar-nodejs dist/main.js"]
