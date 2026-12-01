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
        .catch(async () => (await caches.match('/')) || Response.error()),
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
