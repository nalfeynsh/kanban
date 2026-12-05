/*
 * Service worker «Мой Канбан».
 *
 * Задача — быстрый запуск установленного PWA и работа оболочки без сети.
 * Данные приходят из Supabase и не кэшируются: показываем последние
 * загруженные в приложении, а запросы к API всегда идут в сеть.
 */
const VERSION = 'kanban-v2';
const SHELL = `${VERSION}-shell`;
const RUNTIME = `${VERSION}-runtime`;

const SHELL_ASSETS = ['/', '/manifest.webmanifest', '/favicon.svg', '/icons/icon-192.png'];

const OFFLINE_HTML = `<!doctype html>
<html lang="ru">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Нет подключения — Мой Канбан</title>
    <style>
      body { margin: 0; min-height: 100vh; display: grid; place-items: center; background: #f1f5f9; color: #0f172a; font: 16px/1.5 Arial, sans-serif; }
      main { max-width: 32rem; margin: 1rem; padding: 2rem; border: 1px solid #cbd5e1; border-radius: 1.5rem; background: #fff; box-shadow: 0 20px 50px rgba(15, 23, 42, .12); }
      h1 { margin: 0 0 .5rem; font-size: 1.25rem; }
      p { margin: 0 0 1.25rem; color: #475569; }
      button { border: 0; border-radius: .75rem; padding: .7rem 1rem; background: #4f46e5; color: #fff; font: inherit; font-weight: 700; cursor: pointer; }
    </style>
  </head>
  <body>
    <main>
      <h1>Нет подключения к интернету</h1>
      <p>Приложение загружено из кэша, но страницу не удалось получить с сервера. Проверьте сеть и повторите попытку.</p>
      <button type="button" onclick="location.reload()">Повторить</button>
    </main>
  </body>
</html>`;

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(SHELL);
      await cache.addAll(SHELL_ASSETS).catch(() => undefined);

      // Кэшируем текущие хэшированные JS/CSS, иначе первый офлайн-запуск
      // после установки останется без ассетов (они грузятся до регистрации SW).
      try {
        const response = await fetch('/');
        if (response.ok) {
          const text = await response.clone().text();
          await cache.put('/', response);
          const assets = [...text.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)].map(
            (match) => match[1],
          );
          if (assets.length) await cache.addAll([...new Set(assets)]);
        }
      } catch {
        // офлайн-кэш — улучшение, не обязательное условие запуска
      }

      await self.skipWaiting();
    })(),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => !key.startsWith(VERSION))
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

const isApiRequest = (url) =>
  url.pathname.startsWith('/auth/') ||
  url.pathname.startsWith('/rest/') ||
  url.pathname.startsWith('/storage/') ||
  url.pathname.startsWith('/realtime/') ||
  url.pathname.startsWith('/api/');

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (isApiRequest(url)) return;

  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (url.pathname === '/') {
            const copy = response.clone();
            caches.open(SHELL).then((cache) => cache.put('/', copy)).catch(() => {});
          }
          return response;
        })
        .catch(async () => (await caches.match('/')) || new Response(OFFLINE_HTML, {
          status: 503,
          headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' },
        })),
    );
    return;
  }

  event.respondWith(
    caches.match(request).then(
      (cached) =>
        cached ||
        fetch(request).then((response) => {
          if (response.ok) {
            const copy = response.clone();
            caches.open(RUNTIME).then((cache) => cache.put(request, copy)).catch(() => {});
          }
          return response;
        }),
    ),
  );
});
