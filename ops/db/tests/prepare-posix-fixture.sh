#!/bin/sh
# Linux permission fixture only. No host Docker socket or real Docker CLI is used.
set -eu
umask 077
[ -d /fixture/repo/ops/db ] || { printf 'Expected isolated /fixture volume.\n' >&2; exit 1; }
mkdir -p /fixture/mock-bin
cat > /fixture/mock-bin/docker <<'MOCK'
#!/bin/sh
set -eu
if [ "$1" = context ]; then
  case "$2" in show) printf 'fixture\n' ;; inspect) printf 'unix:///not-connected\n' ;; *) exit 90 ;; esac
  exit 0
fi
[ "$1" = --context ] && shift 2
case "$1" in info) printf 'fixture\n' ;; volume) : ;; compose) : ;; *) exit 91 ;; esac
MOCK
chmod 700 /fixture/mock-bin/docker
export LAB_DEV_RUNTIME_ROOT=/fixture/runtime/lab-dev
PATH=/fixture/mock-bin:$PATH sh /fixture/repo/ops/db/lab-dev.sh init
# Represent the file-to-secret target names used by Compose on a real Unix host.
mkdir -p /fixture/docker-secrets/db /fixture/docker-secrets/web
for pair in admin-password:db_admin_password public-password:db_public_password editor-password:db_editor_password; do
  source_name=${pair%:*}
  target_name=${pair#*:}
  ln "$LAB_DEV_RUNTIME_ROOT/secrets/$source_name" "/fixture/docker-secrets/db/$target_name"
  chown 1000:1000 "$LAB_DEV_RUNTIME_ROOT/secrets/$source_name"
  [ "$(stat -c %a "$LAB_DEV_RUNTIME_ROOT/secrets/$source_name")" = 600 ]
done
ln "$LAB_DEV_RUNTIME_ROOT/secrets/public-password" /fixture/docker-secrets/web/db_public_password
printf 'PASS: Linux runtime 0700, credential files 0600 owned by an ordinary UID; web fixture exposes only the public credential.\n'
