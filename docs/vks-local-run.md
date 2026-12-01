# Локальный контур ВКС «Мой Канбан»

Этот контур поднимает **свой медиасервер LiveKit** на локальной машине без Docker.
LiveKit — open-source SFU, то есть программная часть своя, без внешнего SaaS.

## Что уже работает

- `livekit-server.exe` v1.13.11 — локальный SFU на `127.0.0.1:7880`.
- Приложение на `http://127.0.0.1:3100`.
- `/api/vks/status` отвечает:
  `livekit: { configured: true, url: "ws://127.0.0.1:7880" }`.
- Токен комнаты выдаёт `server.js` после проверки Supabase-сессии и доступа к встрече.
- Чат, приглашения, календарь и файлы встречи уже реализованы в приложении.
- Клиент LiveKit умеет камеру, микрофон и демонстрацию экрана.

## Запуск

Из корня проекта:

```powershell
# 1. Медиасервер
.\deploy\livekit\bin\livekit-server.exe --config .\deploy\livekit\livekit.local.yaml

# 2. Приложение (второй терминал)
npm run build
$env:PORT='3100'
$env:LIVEKIT_URL='ws://127.0.0.1:7880'
$env:LIVEKIT_API_KEY='devkey'
$env:LIVEKIT_API_SECRET='local-kanban-livekit-secret-2026'
node server.js
```

Открыть: <http://127.0.0.1:3100>.

Ключ `local-kanban-livekit-secret-2026` — **только для локальной разработки**.
Файлы `.env.local` и `livekit.local.yaml` исключены из git.

## Ограничения локального контура

- Работает только на этой машине; для проверки с другого устройства нужен LAN-IP
  и `LIVEKIT_URL=ws://<LAN-IP>:7880`.
- Нет TURN: для строгих корпоративных сетей позже нужен coturn или TURN LiveKit.
- Запись пока локальная, из вкладки; серверная запись LiveKit Egress требует
  Redis + S3/MinIO + отдельный Egress-контейнер.
- Нет выбора устройств и фонов/блюра в интерфейсе LiveKit — это следующий этап UI.
- Лимит MVP — 10 участников; архитектурный запас до 50 проверяется отдельно.

## Что дальше для production

1. VPS в РФ (2 vCPU / 4 ГБ для 10 участников), домен, TLS.
2. `docker compose` из `deploy/livekit/` + Caddy.
3. TURN для строгих NAT.
4. Egress + S3/MinIO + Redis для серверной записи.
5. Env Layero: `LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET`;
   build env: `VITE_LIVEKIT_URL`.
6. Тест 10 участников, затем нагрузочный тест 50.
