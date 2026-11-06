#!/bin/sh
set -eu
umask 077
script_dir=$(CDPATH= cd -P "$(dirname "$0")" && pwd -P)
entry=$script_dir/../lab-dev.sh
work_dir=$(mktemp -d /tmp/lab-posix-unit.XXXXXX)
cleanup() { case "$work_dir" in /tmp/lab-posix-unit.*) rm -rf "$work_dir" ;; esac; }
trap cleanup EXIT HUP INT TERM
mkdir "$work_dir/bin"
cat > "$work_dir/bin/docker" <<'MOCK'
#!/bin/sh
set -eu
if [ "$1" = context ]; then
  case "$2" in show) printf 'local-test\n' ;; inspect) printf '%s\n' "${LAB_TEST_ENDPOINT:-unix:///var/run/docker.sock}" ;; *) exit 91 ;; esac
  exit 0
fi
[ "$1" = --context ] && shift 2
case "$1" in
  info) printf '29.6.1\n' ;;
  volume) [ "${LAB_TEST_EXISTING_VOLUME:-0}" = 0 ] || printf 'lab-dev_pgdata\n' ;;
  compose)
    found_project=0
    previous=''
    for arg in "$@"; do
      [ "$arg" != lab-prod ] || exit 92
      if [ "$previous" = -p ]; then [ "$arg" = lab-dev ] || exit 93; found_project=1; fi
      previous=$arg
    done
    [ "$found_project" = 1 ] || exit 94
    ;;
  *) exit 95 ;;
esac
MOCK
chmod 700 "$work_dir/bin/docker"
PATH=$work_dir/bin:$PATH
export PATH
LAB_DEV_RUNTIME_ROOT=$work_dir/new/lab-dev
export LAB_DEV_RUNTIME_ROOT
expect_failure() { if "$@" > "$work_dir/expected-output" 2>&1; then printf 'Expected failure was accepted.\n' >&2; exit 1; fi; }
sh -n "$entry"
sh "$entry" init > "$work_dir/init-output"
[ "$(stat -c %a "$LAB_DEV_RUNTIME_ROOT")" = 700 ]
[ "$(stat -c %a "$LAB_DEV_RUNTIME_ROOT/secrets")" = 700 ]
for name in admin-password public-password editor-password; do [ "$(stat -c %a "$LAB_DEV_RUNTIME_ROOT/secrets/$name")" = 600 ]; done
before=$(sha256sum "$LAB_DEV_RUNTIME_ROOT"/secrets/* | sha256sum)
sh "$entry" init > "$work_dir/repeat-output"
after=$(sha256sum "$LAB_DEV_RUNTIME_ROOT"/secrets/* | sha256sum)
[ "$before" = "$after" ]
mv "$LAB_DEV_RUNTIME_ROOT/secrets/editor-password" "$work_dir/saved-editor"
expect_failure sh "$entry" init
[ ! -f "$LAB_DEV_RUNTIME_ROOT/secrets/editor-password" ]
mv "$work_dir/saved-editor" "$LAB_DEV_RUNTIME_ROOT/secrets/editor-password"
expect_failure sh "$entry" prod
expect_failure env DOCKER_HOST=ssh://remote sh "$entry" init
expect_failure env LAB_TEST_ENDPOINT=ssh://remote sh "$entry" init
expect_failure env LAB_DEV_RUNTIME_ROOT="$work_dir/lab-prod/lab-dev" sh "$entry" init
expect_failure env LAB_DEV_RUNTIME_ROOT="$work_dir/existing/lab-dev" LAB_TEST_EXISTING_VOLUME=1 sh "$entry" init
[ ! -d "$work_dir/existing/lab-dev/secrets" ]
cp "$LAB_DEV_RUNTIME_ROOT/compose.db.env" "$work_dir/saved-env"
sed "s|^LAB_DB_SECRET_DIR=.*|LAB_DB_SECRET_DIR=\"$work_dir/lab-prod/secrets\"|" "$work_dir/saved-env" > "$LAB_DEV_RUNTIME_ROOT/compose.db.env"
expect_failure sh "$entry" config
cp "$work_dir/saved-env" "$LAB_DEV_RUNTIME_ROOT/compose.db.env"
sh "$entry" config
printf 'PASS: POSIX syntax, 0700/0600, repeat preserves credentials, partial/missing secrets and existing volumes refused, dev-only/local-context/env-path guards.\n'
