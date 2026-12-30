#!/usr/bin/env bash
# One-time, read-only export. Use trusted libpq settings and a private directory.
set -euo pipefail
umask 077
: "${PGHOST:?set PGHOST for the old database}"
: "${PGUSER:?set PGUSER for the old database}"
: "${PGDATABASE:?set PGDATABASE for the old database}"
[[ ${PGSSLMODE:-} == verify-full ]] || { echo 'Set PGSSLMODE=verify-full and the source CA certificate.'; exit 1; }
dir=${1:?Pass a NEW private destination directory}
mkdir -m 700 "$dir"
psql -X -v ON_ERROR_STOP=1 -Atc 'SELECT filename FROM public.schema_migrations ORDER BY filename' > "$dir/migrations.txt"
if grep -qvFxf <(cd "$(dirname "$0")/../../database/migrations" && printf '%s\n' *.sql) "$dir/migrations.txt"; then
  echo 'Source has migrations outside this release. Reconcile versions before moving data.'; exit 1
fi
psql -X -v ON_ERROR_STOP=1 -Atc 'SELECT slug FROM jr_control.clients ORDER BY slug' > "$dir/campuses.txt"
grep -qx main "$dir/campuses.txt" || { echo 'Missing main campus. Check the source.'; exit 1; }
psql -X -v ON_ERROR_STOP=1 -At -f "$(dirname "$0")/counts.sql" > "$dir/counts.txt"
pg_dump --format=custom --no-acl --no-owner --no-publications --no-subscriptions --no-comments \
  --schema=public --schema='jr_*' --file="$dir/jobready.dump"
(cd "$dir" && pg_restore --list jobready.dump > contents.txt && sha256sum jobready.dump counts.txt > SHA256SUMS)
echo 'Review the archive inventory and keep this directory private. External media needs a separate copy.'
