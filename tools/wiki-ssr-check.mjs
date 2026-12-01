/**
 * Smoke-check рендера компонентов Вики без браузера.
 * Запуск: node tools/wiki-ssr-check.mjs
 */
import { createServer } from 'vite';
import React from 'react';
import { renderToString } from 'react-dom/server';
import { WebSocket } from 'ws';

globalThis.WebSocket = WebSocket;

const memoryStorage = new Map();
globalThis.localStorage = {
  getItem: (key) => (memoryStorage.has(key) ? memoryStorage.get(key) : null),
  setItem: (key, value) => memoryStorage.set(key, String(value)),
  removeItem: (key) => memoryStorage.delete(key),
};
globalThis.window = {
  location: { origin: 'http://localhost', pathname: '/', search: '', hash: '' },
  localStorage: globalThis.localStorage,
  addEventListener() {},
  removeEventListener() {},
  setTimeout,
  clearTimeout,
  setInterval,
  clearInterval,
  matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
};
globalThis.document = {
  addEventListener() {},
  removeEventListener() {},
  createElement: () => ({ style: {}, appendChild() {}, click() {} }),
  querySelector: () => null,
};

const server = await createServer({
  server: { middlewareMode: true },
  appType: 'custom',
  logLevel: 'error',
});

const page = {
  id: '11111111-1111-4111-8111-111111111111',
  space_id: '22222222-2222-4222-8222-222222222222',
  project_id: null,
  parent_id: null,
  title: 'Регламент релизов',
  kind: 'document',
  status: 'published',
  content_md: '# Регламент\n\nТекст **документа** и [[Другая страница]].\n\n- [x] шаг\n\n> [!NOTE]\n> Важно',
  content_text: 'Регламент',
  excerpt: 'Регламент',
  labels: ['релизы', 'процессы'],
  icon: null,
  author_id: '33333333-3333-4333-8333-333333333333',
  last_editor_id: '33333333-3333-4333-8333-333333333333',
  version: 3,
  sort_order: 1,
  is_pinned: false,
  created_at: '2026-11-01T10:00:00.000Z',
  updated_at: '2026-11-02T12:00:00.000Z',
  status: 'published',
  collab_state: null,
  deleted_at: null,
};

const pages = [
  page,
  {
    ...page,
    id: '44444444-4444-4444-8444-444444444444',
    title: 'Другая страница',
    kind: 'article',
    parent_id: null,
    labels: [],
  },
];

const members = [
  { id: '33333333-3333-4333-8333-333333333333', full_name: 'Иван Петров', color: '#6366f1' },
];

const space = { id: page.space_id, name: 'База знаний', project_id: null };

const modules = [
  ['WikiView', '/src/features/wiki/WikiView.jsx', {
    project: { id: '99999999-9999-4999-8999-999999999999', name: 'Проект вики' },
    userId: members[0].id,
    profile: members[0],
    members,
    canEditProject: true,
    targetPageId: null,
    onTargetHandled() {},
  }],
  ['WikiSidebar', '/src/features/wiki/WikiSidebar.jsx', {
    spaces: [space],
    activeSpaceId: space.id,
    pages,
    activePageId: page.id,
    favorites: new Set([page.id]),
    query: '',
    onQueryChange() {},
    onCreate() {},
    onTrash() {},
    onRefresh() {},
    onOpenPage() {},
    onSpaceChange() {},
    onToggleOnlyFavorites() {},
    onMovePage() {},
    onClose() {},
  }],
  ['WikiPage', '/src/features/wiki/WikiPage.jsx', {
    page,
    space,
    pages,
    members,
    userId: members[0].id,
    profile: members[0],
    canEdit: true,
    favorite: true,
    isMobile: false,
    onBack() {},
    onOpenPage() {},
    onPageUpdated() {},
    onPageDeleted() {},
    onPageCreated() {},
    onToggleFavorite() {},
    onCreateLinked() {},
    onNotify() {},
  }],
  ['WikiHistory', '/src/features/wiki/WikiHistory.jsx', {
    page,
    versions: [{
      id: '55555555-5555-4555-8555-555555555555',
      page_id: page.id,
      version: 3,
      title: page.title,
      summary: 'Обновили регламент',
      source: 'manual',
      author_id: members[0].id,
      word_count: 20,
      created_at: page.updated_at,
    }],
    members,
    onRestore() {},
    onNotify() {},
  }],
  ['WikiComments', '/src/features/wiki/WikiComments.jsx', {
    comments: [{
      id: '66666666-6666-4666-8666-666666666666',
      page_id: page.id,
      author_id: members[0].id,
      body_md: 'Комментарий **важный**',
      created_at: page.updated_at,
      updated_at: page.updated_at,
      resolved_at: null,
    }],
    members,
    currentUserId: members[0].id,
    canEdit: true,
    onAdd: async () => ({ error: null }),
    onResolve() {},
    onDelete() {},
    onNotify() {},
  }],
  ['WikiCreateDialog', '/src/features/wiki/WikiCreateDialog.jsx', {
    spaces: [space],
    activeSpaceId: space.id,
    pages,
    templates: [],
    onClose() {},
    onCreate() {},
  }],
  ['WikiImportDialog', '/src/features/wiki/WikiImportDialog.jsx', {
    spaces: [space],
    activeSpaceId: space.id,
    pages,
    onClose() {},
    onImported() {},
    onNotify() {},
  }],
  ['WikiAccessDialog', '/src/features/wiki/WikiAccessDialog.jsx', {
    page,
    members,
    currentUserId: members[0].id,
    onClose() {},
    onSaved() {},
    onNotify() {},
  }],
  ['WikiPublicPage', '/src/features/wiki/WikiPublicPage.jsx', {
    token: '0123456789abcdef0123456789abcdef',
  }],
  ['WikiTrashModal', '/src/features/wiki/WikiTrashModal.jsx', {
    pages: [{ ...page, deleted_at: page.updated_at }],
    onRestore() {},
    onPurge() {},
    onClose() {},
  }],
];

let failed = 0;
for (const [name, path, props] of modules) {
  try {
    const module = await server.ssrLoadModule(path);
    const Component = module.default;
    const html = renderToString(React.createElement(Component, props));
    if (!html || html.length < 50) throw new Error('empty markup');
    console.log(`ok ${name} (${html.length} chars)`);
  } catch (error) {
    failed += 1;
    console.error(`FAIL ${name}`);
    console.error(error);
  }
}

await server.close();
process.exit(failed > 0 ? 1 : 0);
