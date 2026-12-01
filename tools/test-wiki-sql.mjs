/**
 * Проверка миграции 067_wiki.sql в настоящем Postgres (PGlite/WASM).
 * Запуск: node tools/test-wiki-sql.mjs
 */
import fs from 'node:fs';
import { PGlite } from '@electric-sql/pglite';

const db = new PGlite();
const USER = '11111111-1111-4111-8111-111111111111';
const USER2 = '22222222-2222-4222-8222-222222222222';
const USER3 = '33333333-3333-4333-8333-333333333333';
const PROJECT = '44444444-4444-4444-8444-444444444444';
const MAIN_PROJECT = '0b6a96c0-6a4b-45fe-97f0-cdf044566c74';

let passed = 0;
async function test(name, fn) {
  try {
    await fn();
    passed += 1;
    console.log(`ok ${name}`);
  } catch (error) {
    console.error(`FAIL ${name}`);
    throw error;
  }
}

async function asUser(id) {
  await db.query(`select set_config('app.user_id', $1, false)`, [id]);
}

async function scalar(sql, params = []) {
  const result = await db.query(sql, params);
  return result.rows[0] ? Object.values(result.rows[0])[0] : undefined;
}

await db.exec(`
  create schema auth;
  create or replace function auth.uid() returns uuid
  language sql stable as $$
    select nullif(current_setting('app.user_id', true), '')::uuid
  $$;

  create table public.profiles (
    id uuid primary key,
    role text not null default 'member',
    full_name text,
    is_active boolean not null default true
  );
  create table public.projects (
    id uuid primary key,
    name text,
    description text,
    owner_id uuid,
    deleted_at timestamptz
  );
  create table public.project_members (
    project_id uuid,
    profile_id uuid,
    role text
  );
  create table public.feature_flags (
    key text primary key,
    name text not null,
    description text,
    enabled boolean not null default true,
    min_plan text not null default 'free',
    sort_order integer not null default 100,
    updated_by uuid,
    updated_at timestamptz not null default now()
  );
  create table public.notifications (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null,
    kind text not null,
    title text not null,
    body text not null default '',
    entity_type text,
    entity_id uuid,
    project_id uuid,
    dedupe_key text not null,
    read_at timestamptz,
    created_at timestamptz not null default now(),
    unique (user_id, dedupe_key)
  );
  create role authenticated;
  create role anon;
  grant usage on schema public to authenticated, anon;

  create schema storage;
  create table storage.buckets (
    id text primary key,
    name text not null,
    public boolean not null default false,
    file_size_limit bigint,
    allowed_mime_types text[]
  );
  create table storage.objects (
    id uuid primary key default gen_random_uuid(),
    bucket_id text not null,
    name text not null,
    owner_id uuid
  );
  alter table storage.objects enable row level security;
  create or replace function storage.foldername(name text)
  returns text[] language sql immutable as $$
    select string_to_array(name, '/')
  $$;

  create schema realtime;
  create table realtime.messages (topic text);
  create or replace function realtime.topic()
  returns text language sql stable as $$
    select current_setting('realtime.topic', true)
  $$;

  create or replace function public.current_role() returns text
  language sql stable security definer set search_path = public as $$
    select coalesce((select role from public.profiles where id = auth.uid()), 'member');
  $$;
  create or replace function public.is_admin() returns boolean
  language sql stable security definer set search_path = public as $$
    select coalesce((select role = 'admin' from public.profiles where id = auth.uid()), false);
  $$;
  create or replace function public.is_main_project(p_project uuid) returns boolean
  language sql immutable as $$ select p_project = '${MAIN_PROJECT}'::uuid $$;
  create or replace function public.is_global_editor() returns boolean
  language sql stable security definer set search_path = public as $$
    select coalesce(public.current_role() in ('admin','manager','deputy'), false);
  $$;
  create or replace function public.can_manage_project(p_project uuid) returns boolean
  language sql stable security definer set search_path = public as $$
    select public.is_global_editor() or exists (
      select 1 from public.project_members m
      where m.project_id = p_project and m.profile_id = auth.uid() and m.role in ('owner','manager')
    );
  $$;

  insert into public.profiles (id, role, full_name) values
    ('${USER}', 'admin', 'Администратор'),
    ('${USER2}', 'member', 'Сотрудник'),
    ('${USER3}', 'member', 'Посторонний');
  insert into public.projects (id, name, description, owner_id) values
    ('${PROJECT}', 'Проект вики', 'Описание', '${USER}'),
    ('${MAIN_PROJECT}', 'Мой Канбан', 'Основная доска', '${USER}');
  insert into public.project_members (project_id, profile_id, role) values
    ('${PROJECT}', '${USER}', 'owner');
`);

let migration = fs.readFileSync('supabase/migrations/067_wiki.sql', 'utf8');
migration = migration
  .replace(/create extension if not exists pg_trgm;/i, '')
  .replace(/create index if not exists wiki_pages_title_trgm_idx[\s\S]*?;\n/i, '')
  .replace(/do \$\$\nbegin[\s\S]*?end \$\$;/gi, (block) =>
    block.includes('supabase_realtime') ? '' : block,
  );

await db.exec(migration);
await db.exec(fs.readFileSync('supabase/migrations/068_wiki_attachments_access_comments.sql', 'utf8'));
await db.exec(fs.readFileSync('supabase/migrations/069_wiki_private_realtime_inheritance.sql', 'utf8'));
await asUser(USER);

await test('миграция выполняется, таблицы созданы', async () => {
  const count = await scalar(`select count(*)::int from wiki_spaces`);
  if (Number(count) < 1) throw new Error('нет пространств');
  const team = await scalar(`select count(*)::int from wiki_spaces where project_id is null`);
  if (Number(team) !== 1) throw new Error('командное пространство не создано');
});

await test('space создаётся идемпотентно', async () => {
  const first = await scalar(`select id from wiki_ensure_space($1)`, [PROJECT]);
  const second = await scalar(`select id from wiki_ensure_space($1)`, [PROJECT]);
  if (first !== second) throw new Error('space не идемпотентен');
  const team = await scalar(`select id from wiki_ensure_space(null)`);
  if (!team) throw new Error('team space не создан');
});

let pageId;
let version1;
await test('создание страницы и версии 1', async () => {
  const spaceId = await scalar(`select id from wiki_ensure_space($1)`, [PROJECT]);
  const result = await db.query(
    `select * from wiki_create_page($1, null, $2, 'document', $3, 'draft', $4, null)`,
    [spaceId, 'Регламент релизов', '# Регламент\n\nТекст **документа** [[Вторая страница]]', ['релизы']],
  );
  pageId = result.rows[0].id;
  version1 = result.rows[0].version;
  if (!pageId) throw new Error('страница не создана');
  if (version1 !== 1) throw new Error('версия должна быть 1');
  const versionCount = await scalar(
    `select count(*)::int from wiki_page_versions where page_id = $1`,
    [pageId],
  );
  if (Number(versionCount) !== 1) throw new Error('нет версии создания');
});

await test('автосохранение обновляет текст и не плодит версии', async () => {
  const result = await db.query(
    `select * from wiki_autosave_page($1, $2, $3, $4, null, $5)`,
    [pageId, 'Регламент релизов (обновлён)', '# Регламент\n\nНовый текст', null, ['релизы', 'процессы']],
  );
  const payload = result.rows[0].wiki_autosave_page;
  if (Number(payload.version) !== Number(version1)) throw new Error('версия изменилась до чекпоинта');
  const labels = await db.query(`select labels from wiki_pages where id = $1`, [pageId]);
  if (!labels.rows[0].labels.includes('процессы')) throw new Error('метки не обновились');
});

await test('ручное сохранение создаёт версию 2', async () => {
  const result = await db.query(
    `select * from wiki_save_page($1, $2, $3, $4, $5, $6, null, 'published')`,
    [pageId, 'Регламент релизов', '# Регламент\n\nФинальный текст', null, ['релизы'], 'Утвердили'],
  );
  const payload = result.rows[0].wiki_save_page;
  if (payload.version !== 2) throw new Error(`версия должна быть 2, получено ${payload.version}`);
  const row = await db.query(`select status, version from wiki_pages where id = $1`, [pageId]);
  if (row.rows[0].status !== 'published') throw new Error('статус не published');
});

await test('поиск находит страницу по тексту и заголовку', async () => {
  const result = await db.query(`select * from wiki_search('регламент', $1, 10)`, [PROJECT]);
  if (!result.rows.some((row) => row.id === pageId)) throw new Error('страница не найдена');
  const byText = await db.query(`select * from wiki_search('финальный', $1, 10)`, [PROJECT]);
  if (!byText.rows.some((row) => row.id === pageId)) throw new Error('поиск по тексту не работает');
  const teamOnly = await db.query(`select * from wiki_search('', null, 50)`);
  if (teamOnly.rows.some((row) => row.project_id !== null)) {
    throw new Error('поиск без проекта вернул страницы проектов');
  }
});

let secondPage;
await test('внутренние ссылки и backlinks', async () => {
  const spaceId = await scalar(`select id from wiki_ensure_space($1)`, [PROJECT]);
  const result = await db.query(
    `select * from wiki_create_page($1, null, $2, 'article', $3, 'published', $4, null)`,
    [spaceId, 'Вторая страница', '# Вторая', []],
  );
  secondPage = result.rows[0].id;
  await db.query(
    `select wiki_save_page($1, $2, $3, null, null, '', null, 'published')`,
    [pageId, 'Регламент релизов', '# Регламент\n\nСсылка [[Вторая страница]] и [[page:' + secondPage + '|по id]]'],
  );
  const links = await db.query(`select * from wiki_links where source_page_id = $1`, [pageId]);
  if (links.rows.length < 1) throw new Error('ссылки не созданы');
  if (!links.rows.some((row) => row.target_page_id === secondPage)) {
    throw new Error('ссылка не разрешилась');
  }
});

await test('комментарий и уведомление наблюдателю', async () => {
  await db.query(`insert into wiki_page_watchers (page_id, user_id) values ($1, $2) on conflict do nothing`, [pageId, USER]);
  await db.query(`insert into wiki_page_watchers (page_id, user_id) values ($1, $2) on conflict do nothing`, [pageId, USER2]);
  await db.query(
    `insert into wiki_comments (page_id, author_id, body_md, body_text) values ($1, $2, $3, $4)`,
    [pageId, USER2, 'Комментарий', 'Комментарий'],
  );
  const notifications = await db.query(
    `select * from notifications where entity_type = 'wiki_page' and entity_id = $1`,
    [pageId],
  );
  if (notifications.rows.length !== 1) {
    throw new Error(`ожидалось 1 уведомление, получено ${notifications.rows.length}`);
  }
});

await test('импорт создаёт страницу с версией source=import', async () => {
  const spaceId = await scalar(`select id from wiki_ensure_space($1)`, [PROJECT]);
  const imported = await db.query(
    `select * from wiki_import_page($1, null, $2, 'article', $3, 'published', $4, $5)`,
    [spaceId, 'Импортированный документ', '# Импортированный документ\n\nТекст', [], 'reglament.docx'],
  );
  const page = imported.rows[0];
  if (!page.id) throw new Error('импорт не создал страницу');
  const version = await db.query(
    `select source, summary from wiki_page_versions where page_id = $1 and version = 1`,
    [page.id],
  );
  if (version.rows[0].source !== 'import') throw new Error('source должен быть import');
  if (!version.rows[0].summary.includes('reglament.docx')) throw new Error('нет имени источника');
});

await test('вложения: bucket и метаданные', async () => {
  const bucket = await scalar(`select count(*)::int from storage.buckets where id = 'wiki-files'`);
  if (Number(bucket) !== 1) throw new Error('bucket wiki-files не создан');
  const path = `${pageId}/${USER}/file.txt`;
  await db.query(
    `insert into wiki_page_attachments (page_id, storage_path, file_name, mime_type, size_bytes, uploaded_by)
     values ($1, $2, 'file.txt', 'text/plain', 3, $3)`,
    [pageId, path, USER],
  );
  const count = await scalar(
    `select count(*)::int from wiki_page_attachments where page_id = $1`,
    [pageId],
  );
  if (Number(count) !== 1) throw new Error('вложение не сохранилось');
});

await test('ограничение доступа и гостевая ссылка', async () => {
  await asUser(USER);
  await db.query(`select wiki_set_page_visibility($1, 'restricted', $2)`, [
    pageId,
    [USER2],
  ]);
  const accessCount = await scalar(
    `select count(*)::int from wiki_page_access where page_id = $1`,
    [pageId],
  );
  if (Number(accessCount) !== 1) throw new Error('доступ не добавлен');

  await asUser(USER2);
  if (!(await scalar(`select wiki_can_read_page($1)`, [pageId]))) {
    throw new Error('приглашённый не видит страницу');
  }
  await asUser(USER3);
  if (await scalar(`select wiki_can_read_page($1)`, [pageId])) {
    throw new Error('посторонний видит restricted-страницу');
  }
  const hiddenSearch = await db.query(`select * from wiki_search('регламент', $1, 10)`, [PROJECT]);
  if (hiddenSearch.rows.some((row) => row.id === pageId)) {
    throw new Error('поиск нашёл скрытую страницу');
  }

  await asUser(USER);
  const token = '0123456789abcdef0123456789abcdef';
  const share = await db.query(`select wiki_share_page($1, true, $2)`, [pageId, token]);
  const sharePayload = share.rows[0].wiki_share_page;
  if (!sharePayload.enabled || sharePayload.token !== token) {
    throw new Error('гостевая ссылка не включилась');
  }
  const publicPage = await db.query(`select wiki_public_page($1)`, [token]);
  if (!publicPage.rows[0].wiki_public_page?.content_md) {
    throw new Error('публичная страница не отдаётся по токену');
  }
  await db.query(`select wiki_share_page($1, false, null)`, [pageId]);
  const disabled = await db.query(`select wiki_public_page($1)`, [token]);
  if (disabled.rows[0].wiki_public_page !== null) {
    throw new Error('отключённая ссылка продолжает работать');
  }
});

let childPageId = null;

await test('наследование restricted-доступа дочерней страницей', async () => {
  const spaceId = await scalar(`select id from wiki_ensure_space($1)`, [PROJECT]);
  await asUser(USER);
  const child = await db.query(
    `select * from wiki_create_page($1, $2, $3, 'article', $4, 'published', '{}'::text[], null)`,
    [spaceId, pageId, 'Дочерняя страница', 'Текст дочерней страницы'],
  );
  childPageId = child.rows[0].id;
  if (!childPageId) throw new Error('дочерняя страница не создана');

  await asUser(USER2);
  if (!(await scalar(`select wiki_can_read_page($1)`, [childPageId]))) {
    throw new Error('приглашённый в родителя не видит дочернюю страницу');
  }
  await asUser(USER3);
  if (await scalar(`select wiki_can_read_page($1)`, [childPageId])) {
    throw new Error('посторонний видит ребёнка restricted-родителя');
  }

  await asUser(USER);
  await db.query(`select wiki_set_page_visibility($1, 'restricted', $2)`, [
    childPageId,
    [USER3],
  ]);
  await asUser(USER3);
  if (await scalar(`select wiki_can_read_page($1)`, [childPageId])) {
    throw new Error('доступ к ребёнку обошёл restricted-родителя');
  }
  await asUser(USER2);
  if (await scalar(`select wiki_can_read_page($1)`, [childPageId])) {
    throw new Error('ребёнок с restricted-доступом открылся без явного доступа');
  }
  await asUser(USER);
  await db.query(`select wiki_set_page_visibility($1, 'restricted', $2)`, [
    childPageId,
    [USER2, USER3],
  ]);
  await asUser(USER2);
  if (!(await scalar(`select wiki_can_read_page($1)`, [childPageId]))) {
    throw new Error('явный доступ к ребёнку не сработал');
  }
});

await test('inline-комментарий сохраняет якорь', async () => {
  await asUser(USER);
  await db.query(
    `insert into wiki_comments
      (page_id, author_id, body_md, body_text, quote, anchor_prefix, anchor_suffix, anchor_occurrence)
     values ($1, $2, 'Поправить', 'Поправить', 'Финальный текст', 'Регламент ', ' релизов', 2)`,
    [pageId, USER],
  );
  const comment = await db.query(
    `select anchor_prefix, anchor_suffix, anchor_occurrence
     from wiki_comments where page_id = $1 and quote = 'Финальный текст'`,
    [pageId],
  );
  if (
    comment.rows[0].anchor_prefix !== 'Регламент ' ||
    comment.rows[0].anchor_occurrence !== 2
  ) {
    throw new Error('anchor не сохранился');
  }
});

await test('перемещение, дублирование, удаление и восстановление', async () => {
  await db.query(`select wiki_move_page($1, $2, null)`, [secondPage, pageId]);
  const parent = await scalar(`select parent_id from wiki_pages where id = $1`, [secondPage]);
  if (parent !== pageId) throw new Error('перемещение не сработало');
  const copy = await db.query(`select * from wiki_duplicate_page($1)`, [secondPage]);
  if (!copy.rows[0].id) throw new Error('копия не создана');
  const copyContent = await scalar(`select content_md from wiki_pages where id = $1`, [copy.rows[0].id]);
  if (!copyContent.startsWith('# Вторая страница (копия)')) {
    throw new Error('заголовок копии не обновлён');
  }
  const batch = await scalar(`select wiki_delete_page($1)`, [pageId]);
  if (!batch) throw new Error('нет batch удаления');
  const deleted = await scalar(
    `select count(*)::int from wiki_pages where id in ($1, $2) and deleted_at is not null`,
    [pageId, secondPage],
  );
  if (Number(deleted) !== 2) throw new Error('поддерево не удалено');
  await db.query(`select wiki_restore_page($1)`, [pageId]);
  const restored = await scalar(
    `select count(*)::int from wiki_pages where id in ($1, $2) and deleted_at is null`,
    [pageId, secondPage],
  );
  if (Number(restored) !== 2) throw new Error('поддерево не восстановлено');
});

await test('восстановление версии', async () => {
  const versionId = await scalar(
    `select id from wiki_page_versions where page_id = $1 order by version asc limit 1`,
    [pageId],
  );
  const restored = await db.query(`select * from wiki_restore_version($1)`, [versionId]);
  if (!restored.rows[0].id) throw new Error('версия не восстановлена');
  const content = await scalar(`select content_md from wiki_pages where id = $1`, [pageId]);
  if (!content.includes('Регламент')) throw new Error('текст не восстановлен');
  const version = await scalar(`select version from wiki_pages where id = $1`, [pageId]);
  if (version < 3) throw new Error('версия не увеличилась');
});

await test('RLS: restricted-страница скрыта от постороннего', async () => {
  await db.exec(`set role authenticated`);
  await db.query(`select set_config('app.user_id', $1, false)`, [USER3]);
  const hidden = await db.query(`select id from public.wiki_pages where id = $1`, [pageId]);
  if (hidden.rows.length !== 0) throw new Error('RLS отдал restricted-страницу постороннему');

  await db.query(`select set_config('app.user_id', $1, false)`, [USER2]);
  const visible = await db.query(`select id from public.wiki_pages where id = $1`, [pageId]);
  if (visible.rows.length !== 1) throw new Error('RLS скрыл страницу от приглашённого');
  await db.exec(`reset role`);
});

await test('права: посторонний не редактирует проект', async () => {
  await asUser(USER2);
  const canEdit = await scalar(`select wiki_can_edit($1)`, [PROJECT]);
  if (canEdit) throw new Error('посторонний получил редактирование');
  let blocked = false;
  try {
    const spaceId = await scalar(`select id from wiki_ensure_space($1)`, [PROJECT]);
    await db.query(`select wiki_create_page($1, null, $2, 'article', '', 'draft', '{}', null)`, [
      spaceId,
      'Чужая страница',
    ]);
  } catch {
    blocked = true;
  }
  if (!blocked) throw new Error('создание страницы не заблокировано');
  const read = await scalar(`select wiki_can_read($1)`, [PROJECT]);
  if (!read) throw new Error('чтение проекта должно быть доступно');
});

await test('права: основной проект только для глобальных редакторов', async () => {
  await asUser(USER);
  const spaceId = await scalar(`select id from wiki_ensure_space($1)`, [MAIN_PROJECT]);
  const canEdit = await scalar(`select wiki_can_edit($1)`, [MAIN_PROJECT]);
  if (!canEdit) throw new Error('админ должен редактировать основной проект');
  await asUser(USER2);
  const memberEdit = await scalar(`select wiki_can_edit($1)`, [MAIN_PROJECT]);
  if (memberEdit) throw new Error('участник не должен редактировать основной проект');
  await asUser(USER);
  const page = await db.query(
    `select * from wiki_create_page($1, null, $2, 'article', '', 'draft', '{}', null)`,
    [spaceId, 'Страница основного проекта'],
  );
  if (!page.rows[0].id) throw new Error('админ не смог создать страницу');
});

await db.close();
console.log(`\n${passed} SQL tests passed`);
