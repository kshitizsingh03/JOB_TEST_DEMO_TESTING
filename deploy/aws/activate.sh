#!/usr/bin/env bash
# Use only after a fresh DB or a successful restore has been chosen.
set -euo pipefail
[[ $EUID == 0 && ${1:-} == --database-ready ]] || { echo 'Complete restore first or choose an empty database. Then use sudo bash deploy/aws/activate.sh --database-ready'; exit 1; }
cd /opt/jobready
run_app() { runuser -u jobready -- env NODE_ENV=production PATH="/opt/jr-node/bin:$PATH" "$@"; }
run_app npm run aws:check
run_app npm run db:deploy
systemctl enable jobready.service
systemctl restart jobready.service
for attempt in {1..15}; do
  if curl -fsS --max-time 10 http://127.0.0.1:3001/api/health 2>/dev/null | /opt/jr-node/bin/node -e '
    let s=""; process.stdin.on("data",x=>s+=x).on("end",()=>{if (!s || !JSON.parse(s).ok) process.exitCode=1})'; then
    echo 'API and database ready. Enable timers only after switching traffic.'
    exit 0
  fi
  sleep 2
done
echo 'API failed health check. Inspect sudo journalctl -u jobready -n 50.'
exit 1
