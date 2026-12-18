#!/usr/bin/env bash
# Runs the Compose project at the repository root: the Getting Started steps of README.md as a few
# commands. The identity provider, and so the Compose profile, is IDENTITY_WEBUI_AUTH_PROVIDER in .env.
#
# Usage: ./dev.sh <command> [--published]
#
# Commands:
#   setup   copy .env.example to .env and the SSO service's OIDC client example if they are missing
#           (steps 3-4), build and start the stack and wait until it is healthy (step 6), prepare the
#           SSO verifier wallet and restart the SSO service with its DID (steps 7-8). Safe to repeat.
#   up      build and start the stack, and wait until it is healthy
#   down    stop the stack; the database, the wallets and Keycloak keep their data
#   reset   delete the containers and all their data (down -v), then run setup again
#   logs    follow the logs of all services, or of the ones named: ./dev.sh logs heka-sso-service
#
# Options:
#   --published   run heka-identity-service and heka-sso-service from the images published on
#                 ghcr.io (docker-compose.published.yml) instead of building them
#
# Needs Docker with Compose 2.24 or later, curl and jq. On Windows, follow the steps in README.md.
set -euo pipefail

cd "$(dirname "$0")"

die() { echo "dev.sh: $*" >&2; exit 1; }
usage() { sed -n '2,/^set -euo/p' "$0" | sed '$d' | sed 's/^# \{0,1\}//'; }

command=${1:-}
[ $# -eq 0 ] || shift
files=(-f docker-compose.yml)
published=false
services=()
for arg in "$@"; do
  case $arg in
    --published) files+=(-f docker-compose.published.yml); published=true ;;
    -*) die "unknown option: $arg (see --help)" ;;
    *) services+=("$arg") ;;
  esac
done

compose() { docker compose "${files[@]}" "$@"; }
# down and logs include every profile, so they also reach Keycloak and Indy Besu.
all_profiles=(--profile keycloak --profile indybesu)

provider() {
  [ -f .env ] || die '.env not found, run ./dev.sh setup first'
  local value
  value=$(sed -n 's/^IDENTITY_WEBUI_AUTH_PROVIDER=//p' .env | tail -n 1 | sed 's/[[:space:]]#.*//' | tr -d "\"' \r")
  case $value in
    keycloak | auth0) echo "$value" ;;
    *) die "IDENTITY_WEBUI_AUTH_PROVIDER in .env is '$value', expected keycloak or auth0" ;;
  esac
}

up() {
  local profile
  profile=$(provider)
  if $published; then
    compose pull heka-identity-service heka-sso-service
  fi
  compose --profile "$profile" up -d --build --wait
}

setup() {
  if [ ! -f .env ]; then
    cp .env.example .env
    echo 'Created .env from .env.example (Keycloak, no tunnel)'
  fi
  if [ ! -f heka-sso-service/env/oidc-clients.json ]; then
    cp heka-sso-service/env/oidc-clients.example.json heka-sso-service/env/oidc-clients.json
    echo 'Created heka-sso-service/env/oidc-clients.json from oidc-clients.example.json'
  fi
  up
  local profile
  profile=$(provider)
  bash docker/prepare-sso-verifier.sh --provider "$profile"
  # Recreates the SSO service only when the DID in .env changed.
  compose --profile "$profile" up -d --wait heka-sso-service
  cat <<'EOF'

Heka is running:
  Identity Service Web UI  http://localhost:8000
  SSO Web UI               http://localhost:5173
  Identity Service API     http://localhost:3000
  SSO Service              http://localhost:3005
  Keycloak                 http://localhost:8080 (keycloak profile; admin / admin)
EOF
}

reset() {
  if [ -t 0 ]; then
    read -r -p 'Delete the containers, the database, the wallets and Keycloak data? [y/N] ' answer
    case $answer in y | Y | yes) ;; *) die 'cancelled' ;; esac
  fi
  compose "${all_profiles[@]}" down -v --remove-orphans
  setup
}

case $command in
  setup | up | down | reset | logs) ;;
  -h | --help | help) usage; exit 0 ;;
  '') usage >&2; exit 2 ;;
  *) die "unknown command: $command (see --help)" ;;
esac
if [ "$command" != logs ] && [ ${#services[@]} -gt 0 ]; then
  die "$command takes no service names"
fi

case $command in
  setup) setup ;;
  up) up ;;
  down) compose "${all_profiles[@]}" down ;;
  reset) reset ;;
  logs) compose "${all_profiles[@]}" logs -f ${services[@]+"${services[@]}"} ;;
esac
