export function vmStartupScript(compose: string, origin: string, listenOnNetwork = false) {
  const privatePort = '"127.0.0.1:8000:8000"';
  if (!compose.includes(privatePort)) throw new Error('Expected the local Flagsmith port mapping in compose.yaml.');
  const cloudCompose = (listenOnNetwork ? compose.replace(privatePort, '"8000:8000"') : compose)
    .replace('FLAGSMITH_DOMAIN: localhost:8000', `FLAGSMITH_DOMAIN: ${new URL(origin).host}
    API_URL: ${origin}/api/v1/`);
  return `#!/bin/bash
set -euo pipefail
export DEBIAN_FRONTEND=noninteractive
install -d -m 700 /opt/flagterm
cd /opt/flagterm
if ! docker compose version >/dev/null 2>&1; then
  apt-get -o DPkg::Lock::Timeout=120 update
  apt-get -o DPkg::Lock::Timeout=120 install -y docker.io docker-compose-v2 openssl
fi
systemctl enable --now docker
umask 077
if [ ! -f .env.flagterm ]; then
  for key in FLAGTERM_DB_PASSWORD FLAGTERM_APP_SECRET FLAGTERM_WAREHOUSE_SECRET; do
    printf '%s=%s\\n' "$key" "$(openssl rand -hex 32)"
  done > .env.flagterm.tmp
  mv .env.flagterm.tmp .env.flagterm
fi
cat > compose.yaml <<'FLAGTERM_COMPOSE'
${cloudCompose.trimEnd()}
FLAGTERM_COMPOSE
docker compose --env-file .env.flagterm up -d
`;
}
