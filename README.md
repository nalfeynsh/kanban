# Мой Канбан

Канбан-доска, календарь, чат, команда и вики. React 19 + Vite 8 + Supabase.
Мобильное приложение — Capacitor 7 (Android APK/AAB, iOS/TestFlight) + PWA.

## Быстрый старт

```bash
npm install --legacy-peer-deps
npm run dev      # http://localhost:5173
npm run build    # dist/
npm run lint
```

## Мобильное приложение

```bash
npm run apk        # подписанный release APK → artifacts/
npm run aab        # AAB для Google Play
npm run apk:debug  # debug APK
npm run android:open
npm run ios:open   # только macOS
```

Демо мобильного интерфейса без входа: `/mobile-preview`.

Подробно: [docs/mobile-app.md](docs/mobile-app.md) — сборка, подпись, установка,
iOS/TestFlight, PWA, ограничения и чек-лист проверки.

## Вики

Аналог Confluence внутри Канбана: пространства команды и проектов, статьи и документы в Markdown,
версии с diff и восстановлением, совместные правки (Yjs + Realtime), вложения и скриншоты из буфера,
ограничения доступа к отдельным страницам с гостевыми ссылками, inline-комментарии, поиск, импорт
Markdown/TXT/DOCX и экспорт в Word/Excel. Установка — применить `supabase/migrations/067_wiki.sql`,
`supabase/migrations/068_wiki_attachments_access_comments.sql` и
`supabase/migrations/069_wiki_private_realtime_inheritance.sql`, затем открыть «Вики» в шапке.
Подробно: [docs/wiki-scope.md](docs/wiki-scope.md).

```bash
npm run test:wiki       # Markdown, diff, Yjs
npm run test:wiki:sql   # миграция в PGlite
npm run test:wiki:ui    # SSR-рендер компонентов
```

## Документация

- [AGENTS.md](AGENTS.md) — требования, решения, статус.
- [docs/wiki-scope.md](docs/wiki-scope.md) — анализ Confluence и реализация Вики.
- [docs/mobile-app.md](docs/mobile-app.md) — мобильное приложение.
- [docs/mobile-android-scope.md](docs/mobile-android-scope.md) — анализ и оценки.
- [docs/integration-api.md](docs/integration-api.md) — API v1.
