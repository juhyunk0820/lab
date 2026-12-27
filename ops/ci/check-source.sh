#!/usr/bin/env bash
# Source adapter only; never starts Docker or contacts the home server.
set -euo pipefail
die() { printf '%s\n' "$*" >&2; exit 1; }
[[ $# == 0 ]] || die 'No arguments accepted.'
[[ ${GITHUB_ACTIONS:-} == true && ${RUNNER_ENVIRONMENT:-} == github-hosted && ${RUNNER_OS:-} == Linux && ${RUNNER_ARCH:-} == X64 ]] || die 'Only GitHub-hosted Linux x64 is supported.'
[[ ${LAB_CI_COMMIT:-} =~ ^[0-9a-f]{40}$ && $(git rev-parse HEAD) == "$LAB_CI_COMMIT" ]] || die 'Checkout and tested SHA differ.'
[[ ${LAB_CI_VALIDATION:-} == docs || ${LAB_CI_VALIDATION:-} == source || ${LAB_CI_VALIDATION:-} == full ]] || die 'Missing validation plan.'
IFS=$'\t' read -r project_id image_name platform context artifact_prefix repository development production adapter < <(node ops/pipeline/profile.mjs "${LAB_CI_PROJECT:-}")
[[ $adapter == lab-desktop && $context == web ]] || die 'This source adapter supports the Lab web context only.'
node --test ops/pipeline/plan.test.mjs ops/ci/artifact.test.mjs
node ops/changelog/generate.mjs --check
node --test ops/changelog/generate.test.mjs
if [[ $LAB_CI_VALIDATION == docs ]]; then
  printf '%s\n' 'PASS: documentation-only change; no application install, Docker/DB build or image deployment is required.'
  exit 0
fi
node --version
npm install --global npm@11.18.0 --no-audit --no-fund
npm --version
(
  cd "$context"
  npm ci --no-audit --no-fund
  npm run typecheck
  npm run check:content
)
node --test \
  "$context/lib/access.test.mjs" \
  "$context/lib/access-theme.test.mjs" \
  "$context/lib/access-password-policy.test.mjs" \
  "$context/lib/access-public-boundary.test.mjs" \
  "$context/lib/access-origins.test.mjs" \
  "$context/lib/studio-menu.test.mjs" \
  "$context/lib/github-activity.test.mjs" \
  "$context/lib/github-contributions.test.mjs" \
  "$context/lib/owner-console-data.test.mjs" \
  "$context/lib/owner-console-ui.test.mjs" \
  "$context/lib/public-db.test.mjs" \
  "$context/lib/release-notes.test.mjs" \
  "$context/lib/kis-desk.test.mjs" \
  "$context/lib/kis-showcase.test.mjs" \
  "$context/lib/project-tile.test.mjs" \
  "$context/lib/markdown.test.mjs" \
  "$context/lib/readme-import.test.mjs" \
  "$context/lib/kis-desk-node.test.mjs" \
  "$context/lib/project-tags.test.mjs" \
  "$context/lib/service-alert.test.mjs" \
  "$context/lib/editor-watch.test.mjs" \
  "$context/lib/lab-graph.test.mjs" \
  "$context/lib/lab-usage.test.mjs" \
  "$context/lib/owner-home.test.mjs" \
  ops/trading/refresh-performance.test.mjs
printf '%s\n' 'PASS: application source checks; container checks are a separate planned job.'
