#!/usr/bin/env bash
# Runs the checks of the PR workflows (.github/workflows/<package>-verify.yml) on this machine, so
# small mistakes show up before a push. For each package: install, then the workflow's type check,
# lint (report only, no files are changed), tests and build, in the workflow's order. Steps that need
# Postgres, a ledger or a phone stay on GitHub. Stops at the first failure.
#
# Usage:
#   ./check.sh                         all packages
#   ./check.sh heka-sso-service ...    only these packages
#
# Needs Node.js 22 and Yarn through Corepack (`corepack enable`).
set -euo pipefail

cd "$(dirname "$0")"

# As on GitHub: Jest and Vitest then fail on a missing snapshot instead of writing it.
export CI=true

bold='' red='' green='' plain=''
if [ -t 1 ] && [ -z "${NO_COLOR:-}" ]; then
  bold=$'\033[1m' red=$'\033[31m' green=$'\033[32m' plain=$'\033[0m'
fi

packages=(
  heka-identity-service
  heka-sso-service
  heka-identity-service-web-ui
  heka-sso-web-ui
  heka-wallet
  heka-web-wallet
)

# The yarn scripts each workflow runs after `yarn install --immutable`.
steps() {
  case $1 in
    # On GitHub, `yarn test:coverage` also runs the e2e tests, against Postgres and Indy Besu.
    heka-identity-service) echo check-types lint-check test:unit ;;
    # On GitHub, `yarn test:e2e` also runs, against Postgres. `yarn test` needs the built login page.
    heka-sso-service) echo ui:build check-types lint-check test ;;
    heka-identity-service-web-ui) echo build:prod storybook:build lint:ts lint:scss test:coverage ;;
    heka-sso-web-ui) echo build lint-check format-check ;;
    # The Android build and the Maestro tests on an emulator stay on GitHub.
    heka-wallet) echo typecheck lint test ;;
    heka-web-wallet) echo test type-check lint build ;;
    *) return 1 ;;
  esac
}

usage() { sed -n '2,/^set -euo/p' "$0" | sed '$d' | sed 's/^# \{0,1\}//'; }

selected=()
for arg in "$@"; do
  arg=${arg%/}
  case $arg in
    -h | --help) usage; exit 0 ;;
    *) steps "$arg" >/dev/null || { echo "check.sh: unknown package '$arg', expected one of: ${packages[*]}" >&2; exit 2; } ;;
  esac
  selected+=("$arg")
done
[ ${#selected[@]} -eq 0 ] || packages=("${selected[@]}")

command -v yarn >/dev/null 2>&1 || { echo "check.sh: yarn not found, run 'corepack enable' first" >&2; exit 2; }

run() {
  local package=$1
  shift
  printf '\n%s==> %s: yarn %s%s\n' "$bold" "$package" "$*" "$plain"
  if ! (cd "$package" && yarn "$@"); then
    printf '\n%scheck.sh: %s failed at: yarn %s%s\n' "$red" "$package" "$*" "$plain" >&2
    exit 1
  fi
}

started=$SECONDS
for package in "${packages[@]}"; do
  run "$package" install --immutable
  for step in $(steps "$package"); do
    run "$package" "$step"
  done
done
printf '\n%scheck.sh: all checks passed for %s (%ss)%s\n' "$green" "${packages[*]}" $((SECONDS - started)) "$plain"
