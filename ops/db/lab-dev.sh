#!/bin/sh
# Local Docker development only. No production environment argument is accepted.
set -eu
umask 077

die() { printf '%s\n' "$*" >&2; exit 1; }
[ "$#" -le 1 ] || die 'Usage: sh ops/db/lab-dev.sh init|up|check|watch|stop|status|config'
action=${1:-up}
case "$action" in init|up|check|watch|stop|status|config) ;; *) die 'Only init, up, check, watch, stop, status and config are supported.' ;; esac
case "$(uname -s)" in Darwin|Linux) ;; *) die 'Use Initialize-LabDatabase.ps1 on Windows.' ;; esac
script_dir=$(CDPATH= cd -P "$(dirname "$0")" && pwd -P)
repo_root=$(CDPATH= cd -P "$script_dir/../.." && pwd -P)
runtime_root=${LAB_DEV_RUNTIME_ROOT:-${HOME:?HOME is required}/.lab-server/database/lab-dev}
newline='
'
case "$runtime_root" in
  /*/lab-dev) ;;
  *) die 'LAB_DEV_RUNTIME_ROOT must be an absolute directory ending in /lab-dev.' ;;
esac
case "$runtime_root" in
  *"$newline"*|*\"*|*\'*|*\\*|*\$*|*/lab-prod/*|"$repo_root"|"$repo_root"/*|*/OneDrive/*|*/Library/CloudStorage/*)
    die 'Use a local lab-dev runtime directory outside the checkout, cloud storage and lab-prod.' ;;
esac
[ -z "${DOCKER_HOST:-}" ] || die 'DOCKER_HOST override refused; choose a local Unix-socket Docker context.'
command -v docker >/dev/null 2>&1 || die 'Docker CLI with Compose is required.'
local_context=$(docker context show)
endpoint=$(docker context inspect "$local_context" --format '{{.Endpoints.docker.Host}}')
case "$endpoint" in unix://*) ;; *) die 'Only a local Unix-socket Docker context is allowed.' ;; esac
docker --context "$local_context" info --format '{{.ServerVersion}}' >/dev/null
# An inherited shell variable must not replace the generated development paths/image.
unset LAB_DB_SECRET_DIR LAB_DB_TOOLS_DIR LAB_DB_IMAGE COMPOSE_FILE COMPOSE_PROJECT_NAME
docker_local() { docker --context "$local_context" "$@"; }

if [ "$action" = init ]; then
  [ ! -L "$runtime_root" ] || die 'A symlink runtime directory is refused.'
  mkdir -p "$runtime_root"
fi
[ -d "$runtime_root" ] || die 'Run init first; other commands never generate credentials.'
runtime_root=$(CDPATH= cd -P "$runtime_root" && pwd -P)
case "$runtime_root" in */lab-dev) ;; *) die 'Resolved runtime directory must end in /lab-dev.' ;; esac
case "$runtime_root" in "$repo_root"|"$repo_root"/*|*/lab-prod/*|*/OneDrive/*|*/Library/CloudStorage/*) die 'Resolved runtime directory is not a safe local development path.' ;; esac
secret_dir=$runtime_root/secrets
env_file=$runtime_root/compose.db.env
compose() {
  docker_local compose --env-file "$env_file" -p lab-dev \
    -f "$repo_root/compose.dev.yaml" -f "$repo_root/compose.db.yaml" -f "$repo_root/compose.db-web.yaml" "$@"
}
validate_secrets() {
  [ ! -L "$secret_dir" ] || die 'A symlink secrets directory is refused.'
  for secret_name in admin-password public-password editor-password; do
    secret_file=$secret_dir/$secret_name
    [ -f "$secret_file" ] && [ ! -L "$secret_file" ] || die "Missing/invalid $secret_name; existing state preserved."
    [ "$(wc -c < "$secret_file" | tr -d ' ')" = 64 ] && LC_ALL=C grep -Eq '^[0-9a-f]{64}$' "$secret_file" || die "Invalid $secret_name; existing state preserved."
  done
}

if [ "$action" = init ]; then
  chmod 700 "$runtime_root"
  work_dir=$(mktemp -d "$runtime_root/.prepare.XXXXXX")
  cleanup() { case "${work_dir:-}" in "$runtime_root"/.prepare.*) rm -rf "$work_dir" ;; esac; }
  trap cleanup EXIT HUP INT TERM
  if [ -e "$secret_dir" ]; then
    validate_secrets
  else
    [ ! -f "$env_file" ] || die 'Existing env with missing secrets: refuse to regenerate credentials.'
    existing_volumes=$(docker_local volume ls --filter label=com.docker.compose.project=lab-dev --format '{{.Name}}')
    [ -z "$existing_volumes" ] || die 'Existing lab-dev volumes with missing secrets: restore the original credentials first.'
    mkdir "$work_dir/secrets"
    for secret_name in admin-password public-password editor-password; do
      od -An -N 32 -t x1 /dev/urandom | tr -d ' \n' > "$work_dir/secrets/$secret_name"
      [ "$(wc -c < "$work_dir/secrets/$secret_name" | tr -d ' ')" = 64 ] || die 'Secure random generation failed.'
    done
    mv "$work_dir/secrets" "$secret_dir"
    validate_secrets
  fi
  chmod 700 "$secret_dir"
  chmod 600 "$secret_dir/admin-password" "$secret_dir/public-password" "$secret_dir/editor-password"
  if command -v sha256sum >/dev/null 2>&1; then
    hash_stream() { sha256sum | awk '{print $1}'; }
  elif command -v shasum >/dev/null 2>&1; then
    hash_stream() { shasum -a 256 | awk '{print $1}'; }
  else die 'sha256sum or shasum is required.'; fi
  find "$script_dir" -type f \( -name '*.sh' -o -name '*.sql' \) | LC_ALL=C sort > "$work_dir/files"
  cr=$(printf '\r')
  while IFS= read -r source_file; do
    printf '%s ' "${source_file#"$script_dir"/}"
    sed "s/${cr}\$//" "$source_file" | hash_stream
  done < "$work_dir/files" > "$work_dir/manifest"
  snapshot_id=$(hash_stream < "$work_dir/manifest" | cut -c 1-16)
  tools_dir=$runtime_root/artifacts/$snapshot_id
  if [ ! -d "$tools_dir" ]; then
    mkdir -p "$work_dir/tools" "$runtime_root/artifacts"
    while IFS= read -r source_file; do
      relative_file=${source_file#"$script_dir"/}
      mkdir -p "$work_dir/tools/$(dirname "$relative_file")"
      sed "s/${cr}\$//" "$source_file" > "$work_dir/tools/$relative_file"
    done < "$work_dir/files"
    mv "$work_dir/tools" "$tools_dir"
  fi
  {
    printf 'LAB_DB_SECRET_DIR="%s"\n' "$secret_dir"
    printf 'LAB_DB_TOOLS_DIR="%s"\n' "$tools_dir"
    printf 'LAB_DB_IMAGE=postgres:18.6-bookworm@sha256:f1ea2a1a4fb7b68d4836be1fdcb8a6466a89b072158bf9d97663600538c294c5\n'
  } > "$work_dir/compose.db.env"
  mv "$work_dir/compose.db.env" "$env_file"
  chmod 600 "$env_file"
  compose config --quiet
  printf 'Prepared lab-dev. Credentials preserved or created once; values not displayed.\nEnv file: %s\n' "$env_file"
  exit 0
fi
validate_secrets
[ -f "$env_file" ] || die 'Run init first to prepare the development env file.'
grep -Fxq "LAB_DB_SECRET_DIR=\"$secret_dir\"" "$env_file" || die 'Dev env secret path differs from the prepared runtime; rerun init.'
prepared_tools=$(sed -n 's/^LAB_DB_TOOLS_DIR="\(.*\)"$/\1/p' "$env_file")
case "$prepared_tools" in "$runtime_root"/artifacts/*) ;; *) die 'Dev env tool snapshot must stay inside this development runtime.' ;; esac
case "$prepared_tools" in */../*|*"$newline"*) die 'Invalid tool snapshot path.' ;; esac
case "$action" in
  up)
    compose build web
    compose up -d --wait --no-deps db
    # Host files stay 0600. The administrative shell reads them as container root;
    # apply.sh still connects over the local socket as SQL role postgres.
    compose exec -T --user root db sh /opt/lab-db/apply.sh
    compose up -d --no-deps --wait web
    compose exec -T web node -e 'const until=Date.now()+90000;(async()=>{while(Date.now()<until){try{const r=await fetch("http://127.0.0.1:3000/health/ready",{signal:AbortSignal.timeout(2500)});const b=await r.json();if(r.status===200&&b.status==="ready"&&b.service==="lab-web"){console.log("PASS: lab-dev DB readiness");return}}catch{}await new Promise(r=>setTimeout(r,1000))}process.exit(1)})()'
    printf 'Development site: http://127.0.0.1:%s\n' "${LAB_DEV_PORT:-13181}"
    ;;
  check)
    compose exec -T --user root db sh /opt/lab-db/tests/runtime-access.sh
    compose exec -T web npm run check:http -- http://127.0.0.1:3000 ready
    ;;
  watch) compose watch --no-up ;;
  stop) compose stop web db ;;
  status) compose ps ;;
  config) compose config --quiet ;;
esac
