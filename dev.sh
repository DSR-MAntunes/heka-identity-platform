#!/usr/bin/env bash
# Sets up and runs the Compose project at the repository root, following steps 3-8 of Getting Started
# in README.md. The Compose profile is IDENTITY_WEBUI_AUTH_PROVIDER in .env.
#
# Usage: ./dev.sh <command> [--published] [--indybesu] [--yes]
#
# Commands:
#   setup   copy .env.example to .env and the SSO service's OIDC client example if they are missing
#           (steps 3-4), build and start the stack and wait until it is healthy (step 6), prepare the
#           SSO verifier wallet and restart the SSO service with its DID (steps 7-8). Safe to repeat.
#   up      build and start the stack, and wait until it is healthy
#   down    stop the stack; the database and the wallets keep their data, Keycloak starts again from
#           its realm files
#   reset   delete the containers and all their data (down -v), then run setup again; asks first
#   logs    follow the logs of all services, or of the ones named: ./dev.sh logs heka-sso-service
#
# Options:
#   --published   run heka-identity-service and heka-sso-service from the images published on
#                 ghcr.io (docker-compose.published.yml) instead of building them
#   --indybesu    with setup and up, also start the local Indy Besu network (docker/indy-besu)
#   -y, --yes     with reset, delete without asking; needed when there is no terminal to ask in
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
indybesu=false
yes=false
services=()
for arg in "$@"; do
  case $arg in
    --published) files+=(-f docker-compose.published.yml); published=true ;;
    --indybesu) indybesu=true ;;
    -y | --yes) yes=true ;;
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

# The profiles setup and up start: the identity provider's, and indybesu with --indybesu.
start_profiles=()
set_start_profiles() {
  local profile
  profile=$(provider)
  start_profiles=(--profile "$profile")
  if $indybesu; then start_profiles+=(--profile indybesu); fi
}

up() {
  set_start_profiles
  if $published; then
    compose pull heka-identity-service heka-sso-service
  fi
  compose "${start_profiles[@]}" up -d --build --wait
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
  bash docker/prepare-sso-verifier.sh --provider "$(provider)"
  echo 'Restarting heka-sso-service with the new DID'
  # Compose recreates the container only when the DID in .env changed.
  compose "${start_profiles[@]}" up -d --wait heka-sso-service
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
  if ! $yes; then
    [ -t 0 ] || die 'reset deletes all data; run it in a terminal or add --yes'
    read -r -p 'Delete the containers and all their data (database, wallets, uploaded files, Keycloak)? [y/N] ' answer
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
