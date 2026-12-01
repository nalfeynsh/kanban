#!/usr/bin/env bash
# Установка LiveKit на Oracle Cloud Always Free (Ubuntu/Debian).
# Использование: sudo bash install.sh livekit.example.ru admin@example.ru
set -euo pipefail

DOMAIN="${1:-}"
EMAIL="${2:-}"

if [[ -z "$DOMAIN" ]]; then
  echo "Использование: sudo bash install.sh livekit.example.ru admin@example.ru" >&2
  exit 1
fi
if [[ "$DOMAIN" == http* || "$DOMAIN" == */* ]]; then
  echo "Укажите домен без https:// и без пути, например livekit.example.ru" >&2
  exit 1
fi
if [[ "${EUID}" -ne 0 ]]; then
  echo "Запустите от root: sudo bash install.sh $DOMAIN" >&2
  exit 1
fi
if ! command -v docker >/dev/null 2>&1; then
  echo "Docker не установлен. Установите Docker Engine и Compose plugin." >&2
  echo "https://docs.docker.com/engine/install/" >&2
  exit 1
fi
if ! docker compose version >/dev/null 2>&1; then
  echo "Не найден 'docker compose'. Установите Compose plugin." >&2
  exit 1
fi

cd "$(dirname "$0")"

if [[ -f .env ]]; then
  echo ".env уже существует — используем его, не перезаписываем."
  # shellcheck disable=SC1091
  source .env
else
  if [[ -z "$EMAIL" ]]; then
    EMAIL="admin@${DOMAIN#*.}"
  fi
  API_KEY="kanban-$(openssl rand -hex 6)"
  API_SECRET="$(openssl rand -hex 32)"
  cat > .env <<EOF
LIVEKIT_DOMAIN=$DOMAIN
ACME_EMAIL=$EMAIL
LIVEKIT_API_KEY=$API_KEY
LIVEKIT_API_SECRET=$API_SECRET
EOF
  chmod 600 .env
  echo "Создан .env"
fi

# shellcheck disable=SC1091
source .env

if [[ -z "${LIVEKIT_DOMAIN:-}" || -z "${LIVEKIT_API_KEY:-}" || -z "${LIVEKIT_API_SECRET:-}" ]]; then
  echo ".env заполнен не полностью: нужны LIVEKIT_DOMAIN, LIVEKIT_API_KEY, LIVEKIT_API_SECRET." >&2
  exit 1
fi

sed "s/__LIVEKIT_DOMAIN__/${LIVEKIT_DOMAIN}/g" livekit.yaml.template > livekit.yaml

if command -v ufw >/dev/null 2>&1; then
  ufw allow 22/tcp || true
  ufw allow 80/tcp || true
  ufw allow 443/tcp || true
  ufw allow 7881/tcp || true
  ufw allow 50000:50100/udp || true
  ufw allow 3478/udp || true
fi

docker compose pull
docker compose up -d --remove-orphans

sleep 5
docker compose ps

echo
echo "Проверка HTTPS:"
if curl -fsS -o /dev/null "https://${LIVEKIT_DOMAIN}/"; then
  echo "  OK"
else
  echo "  Пока не отвечает — Caddy может ещё получать сертификат."
  echo "  Проверьте: docker compose logs -f caddy"
fi

cat <<EOF

LiveKit развёрнут.
Проверка: https://${LIVEKIT_DOMAIN}

Добавьте в Layero (server env):
LIVEKIT_URL=wss://${LIVEKIT_DOMAIN}
LIVEKIT_API_KEY=${LIVEKIT_API_KEY}
LIVEKIT_API_SECRET=${LIVEKIT_API_SECRET}

Затем перезапустите Layero и проверьте:
https://kanban.layero.app/api/vks/status

Не забудьте открыть в Oracle VCN Security List:
  TCP 22, 80, 443, 7881
  UDP 50000-50100, 3478
EOF
