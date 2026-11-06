#!/usr/bin/env bash
# Only a disposable GitHub-hosted Linux VM; never run against the Windows host.
set -euo pipefail
umask 077
die() { printf '%s\n' "$*" >&2; exit 1; }
[[ $# == 0 ]] || die 'No arguments accepted.'
[[ ${GITHUB_ACTIONS:-} == true && ${RUNNER_ENVIRONMENT:-} == github-hosted && ${RUNNER_OS:-} == Linux && ${RUNNER_ARCH:-} == X64 ]] || die 'Only GitHub-hosted Linux x64 is supported.'
[[ ${GITHUB_RUN_ID:-} =~ ^[0-9]+$ && ${GITHUB_RUN_ATTEMPT:-} =~ ^[0-9]+$ ]] || die 'Invalid workflow run identity.'
[[ ${LAB_CI_COMMIT:-} =~ ^[0-9a-f]{40}$ ]] || die 'A full commit SHA is required.'
[[ ${LAB_CI_PUBLISH:-} == true || ${LAB_CI_PUBLISH:-} == false ]] || die 'Invalid artifact policy.'
[[ -z ${DOCKER_HOST:-} && -z ${DOCKER_TLS_VERIFY:-} ]] || die 'Remote Docker configuration refused.'
export LAB_CI_REPO
LAB_CI_REPO=$(git rev-parse --show-toplevel)
cd "$LAB_CI_REPO"
[[ $(git rev-parse HEAD) == "$LAB_CI_COMMIT" ]] || die 'Checkout and tested SHA differ.'
[[ $(docker --context default context inspect default --format '{{.Endpoints.docker.Host}}') == unix:///var/run/docker.sock ]] || die 'Only the hosted local Docker socket is allowed.'
unset COMPOSE_FILE COMPOSE_PROJECT_NAME LAB_DB_HOST LAB_DB_PUBLIC_PASSWORD_FILE LAB_OWNER_CREDENTIALS_FILE LAB_OWNER_ORIGIN LAB_LOG_SNAPSHOT
export LAB_CI_ROOT="$RUNNER_TEMP/lab-ci-$GITHUB_RUN_ID-$GITHUB_RUN_ATTEMPT"
export LAB_CI_IMAGE="lab-web:git-$LAB_CI_COMMIT"
project="lab-ci-$GITHUB_RUN_ID-$GITHUB_RUN_ATTEMPT"
[[ $LAB_CI_ROOT == "$RUNNER_TEMP"/lab-ci-* && ! -e $LAB_CI_ROOT && ! -L $LAB_CI_ROOT ]] || die 'CI temporary directory already exists or is invalid.'
mkdir -m 700 "$LAB_CI_ROOT"
compose_ready=false
compose() { docker --context default compose --project-name "$project" --file "$LAB_CI_REPO/ops/ci/compose.yaml" "$@"; }
cleanup() {
  local result=$?
  trap - EXIT
  set +e
  if [[ $compose_ready == true ]]; then
    compose --profile dev --profile smoke down --volumes --remove-orphans --timeout 15
    [[ $? == 0 ]] || result=1
  fi
  local qa_id
  qa_id=$(docker --context default ps -aq --filter "name=^${project}-owner-qa$" --filter "label=io.lab.ci.run=$GITHUB_RUN_ID")
  if [[ -n $qa_id ]]; then docker --context default rm --force "$qa_id" >/dev/null || result=1; fi
  if [[ -d $LAB_CI_ROOT/secrets ]]; then
    [[ $(realpath "$LAB_CI_ROOT/secrets") == "$(realpath "$RUNNER_TEMP")/lab-ci-$GITHUB_RUN_ID-$GITHUB_RUN_ATTEMPT/secrets" ]] || exit 1
    rm -rf -- "$LAB_CI_ROOT/secrets"
  fi
  exit "$result"
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

printf '%s\n' 'Hosted tool versions (no environment or credential dump):'
node --version
docker --context default version --format '{{.Server.Version}}'
docker --context default compose version
npm install --global npm@11.18.0 --no-audit --no-fund
npm --version
(
  cd web
  npm ci --no-audit --no-fund
  npm run typecheck
  npm run check:content
)
node --test \
  web/lib/access.test.mjs \
  web/lib/access-theme.test.mjs \
  web/lib/access-password-policy.test.mjs \
  web/lib/access-public-boundary.test.mjs \
  web/lib/github-activity.test.mjs \
  ops/ci/artifact.test.mjs

# Six unrelated disposable passwords; host directories remain 0700. Only the
# public password file is 0444 so the image's non-root UID can read its bind mount.
node --input-type=module - "$LAB_CI_ROOT" <<'NODE'
import { randomBytes } from 'node:crypto';
import { chmod, mkdir, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
for (const environment of ['dev', 'smoke']) {
  const folder = join(process.argv[2], 'secrets', environment);
  await mkdir(folder, { recursive: true, mode: 0o700 });
  for (const role of ['admin', 'public', 'editor']) {
    const password = randomBytes(32).toString('hex');
    console.log(`::add-mask::${password}`);
    const file = join(folder, `${role}-password`);
    const mode = role === 'public' ? 0o444 : 0o600;
    await writeFile(file, password, { flag: 'wx', mode });
    // Creation modes are filtered by this shell's 0077 umask. A separate chmod
    // is required for the non-root image (and root with cap_drop: ALL) to read
    // the public bind-mounted secret on a hosted Linux filesystem.
    await chmod(file, mode);
    if (((await stat(file)).mode & 0o777) !== mode) throw new Error('CI secret permissions differ');
  }
}
NODE
compose --profile dev --profile smoke config --quiet
compose_ready=true

check_web_database() {
  compose --profile "$1" exec -T "$2" node --input-type=module - "$3" <<'NODE'
import assert from 'node:assert/strict';
import { constants } from 'node:fs';
import { access, readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
const { Pool } = createRequire('/app/package.json')('pg');
let stage = 'environment';
let pool;
try {
  assert.equal(process.env.LAB_DB_HOST, process.argv[2]);
  assert.equal(process.env.LAB_DB_PUBLIC_PASSWORD_FILE, '/run/secrets/db_public_password');
  stage = 'secret-read';
  await access(process.env.LAB_DB_PUBLIC_PASSWORD_FILE, constants.R_OK);
  const password = await readFile(process.env.LAB_DB_PUBLIC_PASSWORD_FILE, 'utf8');
  assert.match(password, /^[0-9a-f]{64}$/);
  stage = 'public-role-query';
  pool = new Pool({ host: process.env.LAB_DB_HOST, port: 5432, database: 'lab', user: 'lab_public', password,
    max: 1, connectionTimeoutMillis: 3000, query_timeout: 3000, options: '-c default_transaction_read_only=on' });
  pool.on('error', () => {});
  await pool.query('SELECT 1 FROM published.projects LIMIT 1');
  console.log('PASS: web UID can read its CI secret and query the scoped DB as lab_public.');
} catch (error) {
  const code = /^[A-Z0-9_]{1,24}$/.test(error.code ?? '') ? error.code : 'CHECK_FAILED';
  console.error(`CI DB probe failed at ${stage}: ${code}`);
  process.exitCode = 1;
} finally { if (pool) await pool.end(); }
NODE
}

printf '%s\n' 'Build the development target, apply its actual DB, and check ready=200.'
compose --profile dev build dev-web
compose --profile dev up --detach --wait --wait-timeout 120 dev-db
compose --profile dev exec -T --user root dev-db sh /opt/lab-db/apply.sh
compose --profile dev exec -T --user root dev-db sh /opt/lab-db/tests/runtime-access.sh
compose --profile dev up --detach --no-deps --wait --wait-timeout 210 dev-web
check_web_database dev dev-web dev-db
compose --profile dev exec -T dev-web npm run check:http -- http://127.0.0.1:3000 ready
compose --profile dev stop --timeout 15 dev-web dev-db

printf '%s\n' 'Build the production runner target exactly once.'
docker --context default build --platform linux/amd64 --target runner \
  --label "org.opencontainers.image.revision=$LAB_CI_COMMIT" \
  --tag "$LAB_CI_IMAGE" --file web/Dockerfile web
image_id=$(docker --context default image inspect "$LAB_CI_IMAGE" --format '{{.Id}}')
[[ $image_id =~ ^sha256:[0-9a-f]{64}$ ]] || die 'Invalid built image ID.'

printf '%s\n' 'Smoke-test that exact image with a different disposable DB.'
compose --profile smoke up --detach --wait --wait-timeout 120 smoke-db
compose --profile smoke exec -T --user root smoke-db sh /opt/lab-db/apply.sh
compose --profile smoke exec -T --user root smoke-db sh /opt/lab-db/tests/runtime-access.sh
compose --profile smoke up --detach --no-deps --no-build --wait --wait-timeout 120 smoke-web
smoke_container=$(compose --profile smoke ps -q smoke-web)
[[ $(docker --context default inspect "$smoke_container" --format '{{.Image}}') == "$image_id" ]] || die 'Smoke container is not the built image.'
check_web_database smoke smoke-web smoke-db
compose --profile smoke exec -T smoke-web node /ci/check-http.mjs http://127.0.0.1:3000 ready

printf '%s\n' 'Run the existing owner HTTP QA inside the same production image.'
docker --context default run --rm --name "$project-owner-qa" --label "io.lab.ci.run=$GITHUB_RUN_ID" \
  --network none --no-healthcheck --read-only --cap-drop ALL --security-opt no-new-privileges \
  --memory 768m --pids-limit 256 --tmpfs /tmp:rw,nosuid,nodev,size=64m,mode=1777 \
  --mount "type=bind,source=$LAB_CI_REPO/ops/owner/qa-owner.mjs,target=/ci/qa-owner.mjs,readonly" \
  --entrypoint sh "$image_id" -ec '
    mkdir -p /tmp/qa/ops/owner /tmp/qa/web/.next
    cp /ci/qa-owner.mjs /tmp/qa/ops/owner/qa-owner.mjs
    ln -s /app /tmp/qa/web/.next/standalone
    node /tmp/qa/ops/owner/qa-owner.mjs
  '
[[ $(docker --context default image inspect "$LAB_CI_IMAGE" --format '{{.Id}}') == "$image_id" ]] || die 'Image tag changed during tests.'

if [[ $LAB_CI_PUBLISH == true ]]; then
  [[ $GITHUB_REPOSITORY == juhyunk0820/lab && ( $GITHUB_REF == refs/heads/main || $GITHUB_REF == refs/heads/develop ) && $GITHUB_EVENT_NAME == push ]] || die 'Artifact export is restricted to develop/main pushes in the source repository.'
  mkdir "$LAB_CI_ROOT/artifact"
  docker --context default image save --output "$LAB_CI_ROOT/image.tar" "$LAB_CI_IMAGE"
  tar -xOf "$LAB_CI_ROOT/image.tar" manifest.json | node --input-type=module -e '
    import assert from "node:assert/strict";
    let input="";for await(const chunk of process.stdin)input+=chunk;
    const value=JSON.parse(input);
    assert.equal(value.length,1);
    assert.deepEqual(value[0].RepoTags,[process.argv[1]]);
  ' "$LAB_CI_IMAGE"
  gzip -n -1 < "$LAB_CI_ROOT/image.tar" > "$LAB_CI_ROOT/artifact/lab-web.tar.gz"
  rm -- "$LAB_CI_ROOT/image.tar"
  node ops/ci/artifact.mjs "$LAB_CI_COMMIT" "$image_id" \
    "$LAB_CI_ROOT/artifact/lab-web.tar.gz" "$LAB_CI_ROOT/artifact/manifest.json"
fi
printf '%s\n' "PASS: source, dev DB/web, production DB/web and owner QA for $LAB_CI_COMMIT."
