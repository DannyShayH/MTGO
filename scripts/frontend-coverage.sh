#!/usr/bin/env bash
set -euo pipefail

# Runs the storefront, partner app and shared package tests with Node's
# built-in coverage for SonarQube Cloud (#336). Each workspace's
# test:coverage writes coverage/lcov.info with paths relative to the
# workspace. This prefixes them with the workspace, so they are relative to the
# repository root, where the scanner runs. packages/charts has no tests yet.
workspaces=(
  apps/storefront
  apps/partner
  packages/i18n
  packages/logging
  packages/next-react
  packages/ui
)

root=$(git rev-parse --show-toplevel)

for workspace in "${workspaces[@]}"; do
  echo "Coverage of ${workspace}"
  report="${root}/${workspace}/coverage/lcov.info"
  rm -f "$report"
  (cd "${root}/${workspace}" && npm run --silent test:coverage)
  if [[ ! -s "$report" ]]; then
    echo "::error::${workspace} wrote no coverage report" >&2
    exit 1
  fi
  if grep -qE '^SF:(/|\.\./)' "$report"; then
    echo "::error::${workspace} reported a file outside the workspace" >&2
    exit 1
  fi
  sed -i "s|^SF:|SF:${workspace}/|" "$report"
done
