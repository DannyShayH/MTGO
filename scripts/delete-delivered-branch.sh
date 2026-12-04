#!/usr/bin/env bash
set -euo pipefail

if [[ "${GITHUB_REF_NAME}" != ready/* ]]; then
  echo "Expected a ready/* branch" >&2
  exit 1
fi

branch="${GITHUB_REF_NAME#ready/}"
if [[ -z "$branch" || "$branch" == main ]]; then
  echo "Refusing to delete the target branch" >&2
  exit 1
fi

ref="refs/heads/$branch"
remote_ref=$(git ls-remote --refs origin "$ref")
if [[ -z "$remote_ref" ]]; then
  echo "Development branch $branch was already deleted"
  exit 0
fi

sha="${remote_ref%%[[:space:]]*}"
git push --force-with-lease="$ref:$sha" origin ":$ref"
