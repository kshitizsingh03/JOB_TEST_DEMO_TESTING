#!/usr/bin/env bash
# One-time bootstrap on a fresh Ubuntu 24.04 x86_64 instance.
set -euo pipefail
cd "$(dirname "$0")/../.."
[[ $EUID == 0 && $(uname -m) == x86_64 && -f .env.example ]] || { echo 'Use sudo on a fresh x86_64 Ubuntu server.'; exit 1; }
web=${1:-}
api=${2:-}
pg_major=${3:-16}
[[ $pg_major =~ ^(16|17|18|19)$ ]] || { echo 'Choose PostgreSQL 16, 17, 18 or 19.'; exit 1; }
for host in "$web" "$api"; do
  [[ "$host" =~ ^[a-z0-9-]+(\.[a-z0-9-]+){2,}$ && "$host" != *.example.com ]] || { echo 'Use actual hostnames without https:// or paths.'; exit 1; }
done
[[ "$web" != "$api" && ${web#*.} == "${api#*.}" ]] || { echo 'Use sibling subdomains under your own domain.'; exit 1; }
if [[ -e /opt/jobready || -e /opt/jr-node || -e /etc/nginx/sites-available/jobready ]] || id jobready &>/dev/null; then
  echo 'Existing install detected. Do not rerun the one-time bootstrap.'; exit 1
fi
apt-get update
DEBIAN_FRONTEND=noninteractive apt-get install -y ca-certificates curl xz-utils openssl nginx certbot python3-certbot-nginx postgresql-common python3-venv rsync
if (( pg_major > 16 )); then
  /usr/share/postgresql-common/pgdg/apt.postgresql.org.sh -y
  apt-get update
fi
DEBIAN_FRONTEND=noninteractive apt-get install -y "postgresql-$pg_major"
systemctl enable --now postgresql nginx
[[ $(runuser -u postgres -- psql -XAtqc "SELECT current_setting('server_version_num')::int / 10000") == "$pg_major" ]] || { echo 'Unexpected PostgreSQL version on default port.'; exit 1; }
if runuser -u postgres -- psql -XAtqc "SELECT 1 FROM pg_roles WHERE rolname='jobready' UNION SELECT 1 FROM pg_database WHERE datname='jobready'" | grep -qx 1; then
  echo 'Database or role already in use. Stopping.'; exit 1
fi
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
(
  cd "$tmp"
  base=https://nodejs.org/dist/latest-v24.x
  curl -fsSLO "$base/SHASUMS256.txt"
  archive=$(awk '$2 ~ /^node-v24\.[0-9]+\.[0-9]+-linux-x64.tar.xz$/ {print $2}' SHASUMS256.txt)
  [[ -n "$archive" ]]
  curl -fsSLO "$base/$archive"
  awk -v name="$archive" '$2==name {print $1 "  " $2}' SHASUMS256.txt | sha256sum -c -
  install -d /opt/jr-node
  tar -xJf "$archive" --strip-components=1 --no-same-owner -C /opt/jr-node
)
useradd --system --user-group --create-home --home-dir /var/lib/jobready --shell /usr/sbin/nologin jobready
install -d -m 700 -o jobready -g jobready /var/lib/jobready/media
install -d -m 750 -o root -g jobready /opt/jobready
rsync -a --chown=root:jobready --chmod=D750,F640 server scripts database data package.json package-lock.json /opt/jobready/
install -d -o jobready -g jobready /opt/jobready/node_modules
(
  cd /opt/jobready
  runuser -u jobready -- env PATH="/opt/jr-node/bin:$PATH" npm ci --omit=dev --include=optional --no-audit --no-fund
)
umask 077
dbpass=$(openssl rand -hex 32)
runuser -u postgres -- psql -Xq -v ON_ERROR_STOP=1 <<SQL
CREATE ROLE jobready LOGIN PASSWORD '$dbpass' NOSUPERUSER NOCREATEDB NOCREATEROLE;
CREATE DATABASE jobready OWNER jobready;
SQL
{
  while IFS= read -r line; do
    case "$line" in
      BASE_URL=*) echo "BASE_URL=https://$web";;
      API_BASE_URL=*) echo "API_BASE_URL=https://$api";;
      DATABASE_URL=*) echo "DATABASE_URL=postgresql://jobready:$dbpass@127.0.0.1:5432/jobready";;
      CRON_SECRET=*) echo "CRON_SECRET=$(openssl rand -hex 32)";;
      *) printf '%s\n' "$line";;
    esac
  done < .env.example
} > /opt/jobready/.env
unset dbpass
chown root:jobready /opt/jobready/.env
chmod 640 /opt/jobready/.env
umask 022
install -m 644 deploy/aws/*.service deploy/aws/*.timer /etc/systemd/system/
systemctl daemon-reload
sed "s/API_HOSTNAME/$api/g" deploy/aws/nginx.conf > /etc/nginx/sites-available/jobready
ln -s /etc/nginx/sites-available/jobready /etc/nginx/sites-enabled/jobready
nginx -t
systemctl reload nginx
echo 'Prepared. Fill /opt/jobready/.env, restore existing data if needed, and configure TLS before activation.'
