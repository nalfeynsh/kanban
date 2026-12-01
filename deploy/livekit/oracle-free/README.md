# LiveKit на Oracle Cloud Always Free

Готовый контур для собственного SFU: **LiveKit + Caddy + встроенный TURN**.
Приложение и API остаются на Layero, сюда переезжает только медиасервер.

## Что нужно

- Oracle Cloud аккаунт с Always Free;
- Ubuntu 24.04 ARM (Ampere A1) или AMD;
- публичный IPv4;
- домен, например `livekit.example.ru`, A-запись на этот IP;
- открытые порты в **VCN Security List**:
  - `22/tcp` — SSH;
  - `80/tcp`, `443/tcp` — Caddy и WSS;
  - `7881/tcp` — WebRTC TCP fallback;
  - `50000–50100/udp` — медиапотоки;
  - `3478/udp` — TURN.
- Docker Engine + Compose plugin.

> На Oracle бесплатный ARM-инстанс сейчас ограничен примерно 2 OCPU / 12 ГБ.
> В популярных регионах часто нет свободной ёмкости — можно попробовать другой
> availability domain или регион.

## 1. Создать инстанс

В Oracle Console:

1. Compute → Instances → Create.
2. Image: **Ubuntu 24.04**.
3. Shape: **VM.Standard.A1.Flex** (ARM), 2 OCPU / 12 ГБ.
4. Public IPv4: **Assign a public IPv4 address**.
5. SSH key: добавить свой публичный ключ.
6. Создать инстанс и записать публичный IP.

## 2. DNS

В DNS-провайдере:

```text
livekit.example.ru  A  <PUBLIC_IP>
```

Подождать, пока запись начнёт резолвиться.

## 3. Открыть порты

В Oracle: VCN → Security Lists → Default Security List → Add Ingress Rules:

| Protocol | Port | Source |
|---|---|---|
| TCP | 22 | ваш IP (лучше не 0.0.0.0/0) |
| TCP | 80 | 0.0.0.0/0 |
| TCP | 443 | 0.0.0.0/0 |
| TCP | 7881 | 0.0.0.0/0 |
| UDP | 50000–50100 | 0.0.0.0/0 |
| UDP | 3478 | 0.0.0.0/0 |

`install.sh` дополнительно откроет эти порты в UFW, если он включён.

## 4. Docker

На сервере:

```bash
sudo apt update
sudo apt install -y ca-certificates curl
curl -fsSL https://get.docker.com | sudo sh
sudo usermod -aG docker "$USER"
```

Перезайти по SSH и проверить:

```bash
docker compose version
```

## 5. Запуск

Скопировать каталог `deploy/livekit/oracle-free` на сервер или клонировать репозиторий:

```bash
git clone https://github.com/nalfeynsh/kanban.git
cd kanban/deploy/livekit/oracle-free
sudo bash install.sh livekit.example.ru admin@example.ru
```

Скрипт:

- создаст `.env` с ключами;
- подставит домен в конфиг LiveKit;
- откроет порты в UFW;
- запустит LiveKit и Caddy;
- выведет значения для Layero.

## 6. Подключить к Layero

В Layero → Environment Variables добавить:

```text
LIVEKIT_URL=wss://livekit.example.ru
LIVEKIT_API_KEY=<из вывода install.sh>
LIVEKIT_API_SECRET=<из вывода install.sh>
```

Пересобрать/перезапустить приложение.

Проверить:

```text
https://kanban.layero.app/api/vks/status
```

Должно быть:

```json
{"livekit":{"configured":true,"url":"wss://livekit.example.ru"}}
```

Затем открыть комнату и проверить камеру, микрофон и экран.

## 7. Проверка портов

```bash
sudo bash check.sh livekit.example.ru
```

Отдельно с другой машины:

```bash
curl -I https://livekit.example.ru
nc -zvu 3478 <PUBLIC_IP>
```

Если UDP снаружи недоступен — проверьте **и** Oracle Security List,
**и** UFW, **и** сетевой firewall провайдера.

## 8. Обновление

```bash
cd kanban/deploy/livekit/oracle-free
git pull
docker compose pull
docker compose up -d
```

## Ограничения бесплатного контура

- Нет SLA и поддержки.
- Free ARM-инстанс могут пересоздать/освободить при простое.
- Встроенный TURN работает для клиентов LiveKit, но не заменяет полноценный
  coturn для сложных корпоративных сетей.
- Нет LiveKit Egress — серверная запись комнат не работает; сейчас запись
  скачивается локально.
- Нет резервирования и второго SFU.
- Для production лучше VPS в РФ: Timeweb Cloud, Selectel, VK Cloud, Yandex Cloud.
  2 vCPU / 4 ГБ обычно достаточно для 10 участников.

## Проверка после развёртывания

1. `docker compose ps` — оба контейнера `running`.
2. `curl -I https://livekit.example.ru` — `200`/`404` без ошибки TLS.
3. `/api/vks/status` на Layero — `configured: true`.
4. Два участника в комнате — звук, камера, экран.
5. Переподключение после выхода.
6. TURN: участник из другой сети/мобильного интернета.
