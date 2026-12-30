#!/usr/bin/env bash
# Run as ubuntu on the new EC2 host before activation. Never clear or overwrite an existing schema.
set -euo pipefail
dir=${1:?Pass the transferred private export directory}
here=$(cd "$(dirname "$0")" && pwd)
cd "$dir"
sha256sum -c SHA256SUMS
db() { sudo -u jobready psql -h /var/run/postgresql -p 5432 -U jobready -X -d jobready -At -v ON_ERROR_STOP=1 "$@"; }
[[ $(db -c "SELECT count(*) FROM pg_tables WHERE schemaname='public' OR schemaname ~ '^jr_'") == 0 ]] || { echo 'Target not empty. Stopping.'; exit 1; }
sudo -u jobready pg_restore -h /var/run/postgresql -p 5432 -U jobready --exit-on-error --single-transaction --no-owner --no-acl --no-comments \
  --no-publications --no-subscriptions -d jobready < jobready.dump
db < "$here/counts.sql" | diff -u counts.txt -
echo 'All captured table counts agree. Next verify business totals and uploaded files.'
