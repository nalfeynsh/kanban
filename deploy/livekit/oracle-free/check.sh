#!/usr/bin/env bash
# Быстрая проверка LiveKit на Oracle Free.
# Использование: sudo bash check.sh livekit.example.ru [PUBLIC_IP]
set -euo pipefail

DOMAIN="${1:-}"
IP="${2:-}"

if [[ -z "$DOMAIN" ]]; then
  echo "Использование: sudo bash check.sh livekit.example.ru [PUBLIC_IP]" >&2
  exit 1
fi

cd "$(dirname "$0")"

echo "=== Контейнеры ==="
docker compose ps

echo
echo "=== HTTPS ==="
curl -sS -o /dev/null -w "HTTP %{http_code}\n" "https://${DOMAIN}/" || true

echo
echo "=== DNS ==="
getent ahostsv4 "$DOMAIN" || true

if [[ -n "$IP" ]]; then
  echo
  echo "=== UDP 3478 (TURN) ==="
  if command -v nc >/dev/null 2>&1; then
    nc -zvu "$IP" 3478 || true
  else
    echo "nc не установлен: sudo apt install -y netcat-openbsd"
  fi
fi

echo
echo "=== Логи LiveKit (последние 20 строк) ==="
docker compose logs --tail=20 livekit || true

echo
echo "=== Логи Caddy (последние 20 строк) ==="
docker compose logs --tail=20 caddy || true
