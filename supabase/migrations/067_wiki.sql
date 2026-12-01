-- 067_wiki.sql
-- Вики (аналог Confluence): пространства, дерево статей и документов,
-- версионность, совместное редактирование (Yjs/Realtime), комментарии,
-- метки, шаблоны, поиск, избранное и подписки.
--
-- Текст хранится в Markdown (content_md) — переносимый текстовый формат.
-- content_text — очищенный текст для поиска и сниппетов.
-- collab_state — base64 Yjs-состояния страницы для совместных правок.

create extension if not exists pg_trgm;

-- ------------------------------------------------------------
-- Пространства
-- ------------------------------------------------------------
create table if not exists public.wiki_spaces (
  id uuid primary key default gen_random_uuid(),
  project_id uuid references public.projects(id) on delete cascade,
  name text not null,
  key text not null,
  description text not null default '',
  icon text not null default 'book-open',
  color text not null default '#6366f1',
  is_default boolean not null default false,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists wiki_spaces_key_uidx on public.wiki_spaces (key);
create unique index if not exists wiki_spaces_project_uidx
  on public.wiki_spaces (project_id) where project_id is not null;
create unique index if not exists wiki_spaces_team_uidx
  on public.wiki_spaces ((project_id is null)) where project_id is null;

-- ------------------------------------------------------------
-- Страницы (статьи и документы)
-- ------------------------------------------------------------
create table if not exists public.wiki_pages (
  id uuid primary key default gen_random_uuid(),
  space_id uuid not null references public.wiki_spaces(id) on delete cascade,
  project_id uuid references public.projects(id) on delete cascade,
  parent_id uuid references public.wiki_pages(id) on delete set null,
  title text not null default 'Без названия',
  kind text not null default 'article' check (kind in ('article', 'document', 'note')),
  status text not null default 'draft' check (status in ('draft', 'published', 'archived')),
  content_md text not null default '',
  content_text text not null default '',
  excerpt text not null default '',
  labels text[] not null default '{}'::text[],
  icon text,
  cover_url text,
  author_id uuid references public.profiles(id) on delete set null,
  last_editor_id uuid references public.profiles(id) on delete set null,
  version integer not null default 1,
  sort_order integer not null default 0,
  is_pinned boolean not null default false,
  is_template boolean not null default false,
  collab_state text,
  collab_saved_at timestamptz,
  search_vector tsvector,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  archived_at timestamptz,
  deleted_at timestamptz,
  deleted_by uuid references public.profiles(id) on delete set null,
  delete_batch uuid
);

create index if not exists wiki_pages_space_idx
  on public.wiki_pages (space_id, parent_id, sort_order);
create index if not exists wiki_pages_project_updated_idx
  on public.wiki_pages (project_id, updated_at desc);
create index if not exists wiki_pages_live_idx
  on public.wiki_pages (updated_at desc) where deleted_at is null;
create index if not exists wiki_pages_labels_idx
  on public.wiki_pages using gin (labels);
create index if not exists wiki_pages_search_idx
  on public.wiki_pages using gin (search_vector);
create index if not exists wiki_pages_title_trgm_idx
  on public.wiki_pages using gin (title gin_trgm_ops);

create or replace function public.wiki_pages_search_vector()
returns trigger
language plpgsql
as $$
begin
  new.search_vector := to_tsvector(
    'russian',
    coalesce(new.title, '') || ' ' || coalesce(new.content_text, '')
  );
  return new;
end
$$;

drop trigger if exists wiki_pages_search_vector_trg on public.wiki_pages;
create trigger wiki_pages_search_vector_trg
  before insert or update of title, content_text on public.wiki_pages
  for each row execute function public.wiki_pages_search_vector();

-- ------------------------------------------------------------
-- Версии
-- ------------------------------------------------------------
create table if not exists public.wiki_page_versions (
  id uuid primary key default gen_random_uuid(),
  page_id uuid not null references public.wiki_pages(id) on delete cascade,
  version integer not null,
  title text not null,
  content_md text not null default '',
  content_text text not null default '',
  labels text[] not null default '{}'::text[],
  summary text not null default '',
  source text not null default 'manual' check (source in ('create', 'manual', 'autosave', 'restore', 'import')),
  author_id uuid references public.profiles(id) on delete set null,
  word_count integer not null default 0,
  created_at timestamptz not null default now(),
  unique (page_id, version)
);

create index if not exists wiki_versions_page_idx
  on public.wiki_page_versions (page_id, version desc);

-- ------------------------------------------------------------
-- Комментарии, избранное, подписки, ссылки, шаблоны
-- ------------------------------------------------------------
create table if not exists public.wiki_comments (
  id uuid primary key default gen_random_uuid(),
  page_id uuid not null references public.wiki_pages(id) on delete cascade,
  parent_id uuid references public.wiki_comments(id) on delete cascade,
  author_id uuid references public.profiles(id) on delete set null,
  body_md text not null default '',
  body_text text not null default '',
  quote text not null default '',
  resolved_at timestamptz,
  resolved_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create index if not exists wiki_comments_page_idx
  on public.wiki_comments (page_id, created_at);

create table if not exists public.wiki_page_watchers (
  page_id uuid not null references public.wiki_pages(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (page_id, user_id)
);

create table if not exists public.wiki_favorites (
  page_id uuid not null references public.wiki_pages(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (page_id, user_id)
);

create table if not exists public.wiki_links (
  id uuid primary key default gen_random_uuid(),
  source_page_id uuid not null references public.wiki_pages(id) on delete cascade,
  target_page_id uuid references public.wiki_pages(id) on delete set null,
  target_title text not null,
  created_at timestamptz not null default now(),
  unique (source_page_id, target_title)
);

create index if not exists wiki_links_target_idx
  on public.wiki_links (target_page_id);

create table if not exists public.wiki_templates (
  id uuid primary key default gen_random_uuid(),
  space_id uuid references public.wiki_spaces(id) on delete cascade,
  name text not null,
  description text not null default '',
  kind text not null default 'article' check (kind in ('article', 'document', 'note')),
  content_md text not null default '',
  icon text not null default 'file-text',
  is_system boolean not null default false,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists wiki_templates_space_idx on public.wiki_templates (space_id, name);

-- ------------------------------------------------------------
-- Помощники доступа и текста
-- ------------------------------------------------------------
create or replace function public.wiki_plain_text(p_md text)
returns text
language sql
immutable
as $$
  select btrim(regexp_replace(
    regexp_replace(
      regexp_replace(coalesce(p_md, ''), '<[^>]+>', ' ', 'g'),
      '[#>*_`~\[\]()|!]', ' ', 'g'
    ),
    '\s+', ' ', 'g'
  ));
$$;

create or replace function public.wiki_word_count(p_text text)
returns integer
language sql
immutable
as $$
  select case
    when btrim(coalesce(p_text, '')) = '' then 0
    else coalesce(array_length(regexp_split_to_array(btrim(p_text), '\s+'), 1), 0)
  end;
$$;

create or replace function public.wiki_can_read(p_project uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select auth.uid() is not null
    and (
      p_project is null
      or public.is_admin()
      or exists (
        select 1 from public.projects p
        where p.id = p_project and p.deleted_at is null
      )
    );
$$;

create or replace function public.wiki_can_edit(p_project uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select auth.uid() is not null
    and (
      p_project is null
      or public.is_global_editor()
      or (
        not public.is_main_project(p_project)
        and exists (
          select 1 from public.project_members m
          where m.project_id = p_project and m.profile_id = auth.uid()
        )
      )
    );
$$;

create or replace function public.wiki_can_read_page(p_page uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.wiki_pages p
    where p.id = p_page and public.wiki_can_read(p.project_id)
  );
$$;

create or replace function public.wiki_can_edit_page(p_page uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.wiki_pages p
    where p.id = p_page and p.deleted_at is null and public.wiki_can_edit(p.project_id)
  );
$$;

-- ------------------------------------------------------------
-- Ссылки [[Страница]] и [[page:<uuid>|подпись]]
-- ------------------------------------------------------------
create or replace function public.wiki_refresh_links(p_page uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_space uuid;
  v_content text;
  v_title text;
  r record;
begin
  select space_id, content_md into v_space, v_content
  from public.wiki_pages where id = p_page;

  if v_space is null then return; end if;

  delete from public.wiki_links where source_page_id = p_page;

  for r in
    select (regexp_matches(v_content, '\[\[page:([0-9a-fA-F-]{36})(?:\|[^\]]*)?\]\]', 'g'))[1] as target
  loop
    insert into public.wiki_links (source_page_id, target_page_id, target_title)
    select p_page, tp.id, tp.title
    from public.wiki_pages tp
    where tp.id = r.target::uuid and tp.deleted_at is null
    on conflict (source_page_id, target_title) do nothing;
  end loop;

  for r in
    select (regexp_matches(v_content, '\[\[([^\]|#]+)(?:\|[^\]]*)?\]\]', 'g'))[1] as target
  loop
    v_title := btrim(r.target);
    if v_title = '' then continue; end if;
    if lower(v_title) like 'page:%' then continue; end if;

    insert into public.wiki_links (source_page_id, target_page_id, target_title)
    select p_page, tp.id, v_title
    from (select 1) dummy
    left join lateral (
      select id, title from public.wiki_pages
      where space_id = v_space
        and deleted_at is null
        and lower(title) = lower(v_title)
      order by updated_at desc
      limit 1
    ) tp on true
    on conflict (source_page_id, target_title) do nothing;
  end loop;
end
$$;

-- ------------------------------------------------------------
-- Пространство проекта (создаётся по требованию)
-- ------------------------------------------------------------
create or replace function public.wiki_ensure_space(p_project uuid default null)
returns public.wiki_spaces
language plpgsql
security definer
set search_path = public
as $$
declare
  v_space public.wiki_spaces;
  v_name text;
  v_key text;
begin
  if auth.uid() is null then
    raise exception 'wiki_auth_required' using errcode = '42501';
  end if;

  if p_project is null then
    v_name := 'База знаний';
    v_key := 'TEAM';
  else
    select coalesce(nullif(btrim(name), ''), 'Проект') into v_name
    from public.projects where id = p_project;
    if v_name is null then
      raise exception 'wiki_project_not_found' using errcode = 'P0002';
    end if;
    v_key := 'P-' || replace(p_project::text, '-', '');
  end if;

  select * into v_space
  from public.wiki_spaces
  where project_id is not distinct from p_project
  order by created_at
  limit 1;

  if found then return v_space; end if;

  begin
    insert into public.wiki_spaces (project_id, name, key, description, icon, color, is_default, created_by)
    values (
      p_project,
      v_name,
      v_key,
      case when p_project is null then 'Общие статьи и документы команды' else 'Документация проекта' end,
      case when p_project is null then 'book-open' else 'folder-kanban' end,
      case when p_project is null then '#6366f1' else '#0ea5e9' end,
      true,
      auth.uid()
    )
    returning * into v_space;
  exception when unique_violation then
    select * into v_space
    from public.wiki_spaces
    where project_id is not distinct from p_project
    order by created_at
    limit 1;
  end;

  return v_space;
end
$$;

-- ------------------------------------------------------------
-- Создание страницы
-- ------------------------------------------------------------
create or replace function public.wiki_create_page(
  p_space uuid,
  p_parent uuid default null,
  p_title text default 'Без названия',
  p_kind text default 'article',
  p_content text default '',
  p_status text default 'draft',
  p_labels text[] default '{}',
  p_icon text default null
)
returns public.wiki_pages
language plpgsql
security definer
set search_path = public
as $$
declare
  v_space public.wiki_spaces;
  v_page public.wiki_pages;
  v_title text;
  v_kind text;
  v_status text;
  v_labels text[];
  v_plain text;
  v_order integer;
  v_parent public.wiki_pages;
begin
  if auth.uid() is null then
    raise exception 'wiki_auth_required' using errcode = '42501';
  end if;

  select * into v_space from public.wiki_spaces where id = p_space;
  if not found then
    raise exception 'wiki_space_not_found' using errcode = 'P0002';
  end if;
  if not public.wiki_can_edit(v_space.project_id) then
    raise exception 'wiki_edit_forbidden' using errcode = '42501';
  end if;

  if p_parent is not null then
    select * into v_parent from public.wiki_pages
    where id = p_parent and deleted_at is null;
    if not found or v_parent.space_id <> p_space then
      raise exception 'wiki_parent_invalid' using errcode = '22023';
    end if;
  end if;

  v_title := left(coalesce(nullif(btrim(p_title), ''), 'Без названия'), 200);
  v_kind := case when p_kind in ('article', 'document', 'note') then p_kind else 'article' end;
  v_status := case when p_status in ('draft', 'published', 'archived') then p_status else 'draft' end;
  select coalesce(array_agg(distinct left(btrim(x), 40)) filter (where btrim(x) <> ''), '{}'::text[])
    into v_labels
  from unnest(coalesce(p_labels, '{}'::text[])) x;
  v_plain := public.wiki_plain_text(p_content);

  select coalesce(max(sort_order), 0) + 1 into v_order
  from public.wiki_pages
  where space_id = p_space and parent_id is not distinct from p_parent;

  insert into public.wiki_pages (
    space_id, project_id, parent_id, title, kind, status, content_md, content_text,
    excerpt, labels, icon, author_id, last_editor_id, version, sort_order, archived_at
  )
  values (
    p_space, v_space.project_id, p_parent, v_title, v_kind, v_status,
    coalesce(p_content, ''), v_plain, left(v_plain, 280), v_labels, p_icon,
    auth.uid(), auth.uid(), 1, v_order,
    case when v_status = 'archived' then now() else null end
  )
  returning * into v_page;

  insert into public.wiki_page_versions (
    page_id, version, title, content_md, content_text, labels, summary, source, author_id, word_count
  )
  values (
    v_page.id, 1, v_page.title, v_page.content_md, v_page.content_text, v_page.labels,
    'Создана страница', 'create', auth.uid(), public.wiki_word_count(v_plain)
  );

  insert into public.wiki_page_watchers (page_id, user_id)
  values (v_page.id, auth.uid())
  on conflict do nothing;

  perform public.wiki_refresh_links(v_page.id);

  return v_page;
end
$$;

-- ------------------------------------------------------------
-- Импорт Markdown / Word в новую страницу
-- ------------------------------------------------------------
create or replace function public.wiki_import_page(
  p_space uuid,
  p_parent uuid default null,
  p_title text default 'Импорт',
  p_kind text default 'article',
  p_content text default '',
  p_status text default 'published',
  p_labels text[] default '{}',
  p_source_name text default ''
)
returns public.wiki_pages
language plpgsql
security definer
set search_path = public
as $$
declare
  v_space public.wiki_spaces;
  v_page public.wiki_pages;
  v_title text;
  v_kind text;
  v_status text;
  v_labels text[];
  v_plain text;
  v_order integer;
  v_parent public.wiki_pages;
  v_source text;
begin
  if auth.uid() is null then
    raise exception 'wiki_auth_required' using errcode = '42501';
  end if;

  select * into v_space from public.wiki_spaces where id = p_space;
  if not found then
    raise exception 'wiki_space_not_found' using errcode = 'P0002';
  end if;
  if not public.wiki_can_edit(v_space.project_id) then
    raise exception 'wiki_edit_forbidden' using errcode = '42501';
  end if;

  if p_parent is not null then
    select * into v_parent from public.wiki_pages
    where id = p_parent and deleted_at is null;
    if not found or v_parent.space_id <> p_space then
      raise exception 'wiki_parent_invalid' using errcode = '22023';
    end if;
  end if;

  v_title := left(coalesce(nullif(btrim(p_title), ''), 'Импорт'), 200);
  v_kind := case when p_kind in ('article', 'document', 'note') then p_kind else 'article' end;
  v_status := case when p_status in ('draft', 'published', 'archived') then p_status else 'published' end;
  select coalesce(array_agg(distinct left(btrim(x), 40)) filter (where btrim(x) <> ''), '{}'::text[])
    into v_labels
  from unnest(coalesce(p_labels, '{}'::text[])) x;
  v_plain := public.wiki_plain_text(p_content);
  v_source := left(coalesce(nullif(btrim(p_source_name), ''), 'файл'), 200);

  select coalesce(max(sort_order), 0) + 1 into v_order
  from public.wiki_pages
  where space_id = p_space and parent_id is not distinct from p_parent;

  insert into public.wiki_pages (
    space_id, project_id, parent_id, title, kind, status, content_md, content_text,
    excerpt, labels, author_id, last_editor_id, version, sort_order, archived_at
  )
  values (
    p_space, v_space.project_id, p_parent, v_title, v_kind, v_status,
    coalesce(p_content, ''), v_plain, left(v_plain, 280), v_labels,
    auth.uid(), auth.uid(), 1, v_order,
    case when v_status = 'archived' then now() else null end
  )
  returning * into v_page;

  insert into public.wiki_page_versions (
    page_id, version, title, content_md, content_text, labels, summary, source, author_id, word_count
  )
  values (
    v_page.id, 1, v_page.title, v_page.content_md, v_page.content_text, v_page.labels,
    left('Импорт: ' || v_source, 200), 'import', auth.uid(),
    public.wiki_word_count(v_plain)
  );

  insert into public.wiki_page_watchers (page_id, user_id)
  values (v_page.id, auth.uid())
  on conflict do nothing;

  perform public.wiki_refresh_links(v_page.id);

  return v_page;
end
$$;

-- ------------------------------------------------------------
-- Сохранение версии (ручное)
-- ------------------------------------------------------------
create or replace function public.wiki_save_page(
  p_page uuid,
  p_title text,
  p_content text,
  p_plain text default null,
  p_labels text[] default null,
  p_summary text default '',
  p_collab text default null,
  p_status text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_page public.wiki_pages;
  v_next integer;
  v_plain text;
  v_labels text[];
begin
  if auth.uid() is null then
    raise exception 'wiki_auth_required' using errcode = '42501';
  end if;

  select * into v_page from public.wiki_pages where id = p_page for update;
  if not found then
    raise exception 'wiki_page_not_found' using errcode = 'P0002';
  end if;
  if not public.wiki_can_edit(v_page.project_id) then
    raise exception 'wiki_edit_forbidden' using errcode = '42501';
  end if;

  v_plain := coalesce(nullif(btrim(p_plain), ''), public.wiki_plain_text(p_content));
  if p_labels is null then
    v_labels := v_page.labels;
  else
    select coalesce(array_agg(distinct left(btrim(x), 40)) filter (where btrim(x) <> ''), '{}'::text[])
      into v_labels
    from unnest(p_labels) x;
  end if;

  v_next := v_page.version + 1;

  update public.wiki_pages
  set title = left(coalesce(nullif(btrim(p_title), ''), 'Без названия'), 200),
      content_md = coalesce(p_content, ''),
      content_text = v_plain,
      excerpt = left(v_plain, 280),
      labels = v_labels,
      version = v_next,
      updated_at = now(),
      last_editor_id = auth.uid(),
      collab_state = coalesce(p_collab, collab_state),
      collab_saved_at = case when p_collab is not null then now() else collab_saved_at end,
      status = case when p_status in ('draft', 'published', 'archived') then p_status else status end,
      archived_at = case
        when p_status = 'archived' then now()
        when p_status in ('draft', 'published') then null
        else archived_at
      end
  where id = p_page
  returning * into v_page;

  insert into public.wiki_page_versions (
    page_id, version, title, content_md, content_text, labels, summary, source, author_id, word_count
  )
  values (
    p_page, v_next, v_page.title, v_page.content_md, v_page.content_text, v_page.labels,
    coalesce(nullif(btrim(p_summary), ''), ''), 'manual', auth.uid(),
    public.wiki_word_count(v_plain)
  );

  perform public.wiki_refresh_links(p_page);

  return jsonb_build_object('page', to_jsonb(v_page), 'version', v_next);
end
$$;

-- ------------------------------------------------------------
-- Автосохранение (без версии, чекпоинт раз в 10 минут)
-- ------------------------------------------------------------
create or replace function public.wiki_autosave_page(
  p_page uuid,
  p_title text,
  p_content text,
  p_plain text default null,
  p_collab text default null,
  p_labels text[] default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_page public.wiki_pages;
  v_old public.wiki_pages;
  v_plain text;
  v_labels text[];
  v_last_at timestamptz;
  v_checkpoint boolean := false;
  v_next integer;
begin
  if auth.uid() is null then
    raise exception 'wiki_auth_required' using errcode = '42501';
  end if;

  select * into v_old from public.wiki_pages where id = p_page for update;
  if not found then
    raise exception 'wiki_page_not_found' using errcode = 'P0002';
  end if;
  if not public.wiki_can_edit(v_old.project_id) then
    raise exception 'wiki_edit_forbidden' using errcode = '42501';
  end if;

  v_plain := coalesce(nullif(btrim(p_plain), ''), public.wiki_plain_text(p_content));

  if p_labels is not null then
    select coalesce(array_agg(distinct left(btrim(x), 40)) filter (where btrim(x) <> ''), '{}'::text[])
      into v_labels
    from unnest(p_labels) x;
  end if;

  update public.wiki_pages
  set title = left(coalesce(nullif(btrim(p_title), ''), 'Без названия'), 200),
      content_md = coalesce(p_content, ''),
      content_text = v_plain,
      excerpt = left(v_plain, 280),
      labels = coalesce(v_labels, labels),
      updated_at = now(),
      last_editor_id = auth.uid(),
      collab_state = coalesce(p_collab, collab_state),
      collab_saved_at = case when p_collab is not null then now() else collab_saved_at end
  where id = p_page
  returning * into v_page;

  select max(created_at) into v_last_at
  from public.wiki_page_versions where page_id = p_page;

  if (
    v_old.title is distinct from v_page.title
    or v_old.content_md is distinct from v_page.content_md
  ) and (v_last_at is null or now() - v_last_at >= interval '10 minutes') then
    v_next := v_page.version + 1;
    update public.wiki_pages set version = v_next where id = p_page returning * into v_page;
    insert into public.wiki_page_versions (
      page_id, version, title, content_md, content_text, labels, summary, source, author_id, word_count
    )
    values (
      p_page, v_next, v_page.title, v_page.content_md, v_page.content_text, v_page.labels,
      'Автосохранение', 'autosave', auth.uid(), public.wiki_word_count(v_plain)
    );
    v_checkpoint := true;
  end if;

  perform public.wiki_refresh_links(p_page);

  return jsonb_build_object(
    'page_id', v_page.id,
    'version', v_page.version,
    'updated_at', v_page.updated_at,
    'checkpoint', v_checkpoint
  );
end
$$;

-- ------------------------------------------------------------
-- Мета, перемещение, архив, дублирование
-- ------------------------------------------------------------
create or replace function public.wiki_set_page_meta(
  p_page uuid,
  p_icon text default null,
  p_pinned boolean default null,
  p_status text default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_page public.wiki_pages;
begin
  select * into v_page from public.wiki_pages where id = p_page;
  if not found then raise exception 'wiki_page_not_found' using errcode = 'P0002'; end if;
  if not public.wiki_can_edit(v_page.project_id) then
    raise exception 'wiki_edit_forbidden' using errcode = '42501';
  end if;

  update public.wiki_pages
  set icon = case when p_icon is not null then nullif(btrim(p_icon), '') else icon end,
      is_pinned = coalesce(p_pinned, is_pinned),
      status = case when p_status in ('draft', 'published', 'archived') then p_status else status end,
      archived_at = case
        when p_status = 'archived' then now()
        when p_status in ('draft', 'published') then null
        else archived_at
      end,
      updated_at = now()
  where id = p_page;
end
$$;

create or replace function public.wiki_move_page(
  p_page uuid,
  p_parent uuid default null,
  p_position integer default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_page public.wiki_pages;
  v_parent public.wiki_pages;
  v_pos integer;
begin
  select * into v_page from public.wiki_pages where id = p_page;
  if not found then raise exception 'wiki_page_not_found' using errcode = 'P0002'; end if;
  if not public.wiki_can_edit(v_page.project_id) then
    raise exception 'wiki_edit_forbidden' using errcode = '42501';
  end if;

  if p_parent is not null then
    if p_parent = p_page then
      raise exception 'wiki_move_cycle' using errcode = '22023';
    end if;
    if exists (
      with recursive sub as (
        select id from public.wiki_pages where parent_id = p_page
        union all
        select c.id from public.wiki_pages c join sub s on c.parent_id = s.id
      )
      select 1 from sub where id = p_parent
    ) then
      raise exception 'wiki_move_cycle' using errcode = '22023';
    end if;

    select * into v_parent from public.wiki_pages
    where id = p_parent and deleted_at is null;
    if not found or v_parent.space_id <> v_page.space_id then
      raise exception 'wiki_parent_invalid' using errcode = '22023';
    end if;
  end if;

  v_pos := coalesce(
    p_position,
    (select coalesce(max(sort_order), 0) + 1 from public.wiki_pages
     where space_id = v_page.space_id
       and parent_id is not distinct from p_parent
       and id <> p_page)
  );

  update public.wiki_pages
  set parent_id = p_parent, sort_order = v_pos, updated_at = now()
  where id = p_page;
end
$$;

create or replace function public.wiki_duplicate_page(p_page uuid)
returns public.wiki_pages
language plpgsql
security definer
set search_path = public
as $$
declare
  v_old public.wiki_pages;
  v_new public.wiki_pages;
  v_order integer;
begin
  select * into v_old from public.wiki_pages where id = p_page;
  if not found then raise exception 'wiki_page_not_found' using errcode = 'P0002'; end if;
  if not public.wiki_can_edit(v_old.project_id) then
    raise exception 'wiki_edit_forbidden' using errcode = '42501';
  end if;

  select coalesce(max(sort_order), 0) + 1 into v_order
  from public.wiki_pages
  where space_id = v_old.space_id and parent_id is not distinct from v_old.parent_id;

  insert into public.wiki_pages (
    space_id, project_id, parent_id, title, kind, status, content_md, content_text,
    excerpt, labels, icon, author_id, last_editor_id, version, sort_order
  )
  values (
    v_old.space_id, v_old.project_id, v_old.parent_id,
    left(v_old.title || ' (копия)', 200), v_old.kind, 'draft',
    case
      when v_old.content_md ~ '^# ' then
        regexp_replace(
          v_old.content_md,
          '^# [^\n]*',
          '# ' || left(v_old.title || ' (копия)', 200)
        )
      else v_old.content_md
    end,
    v_old.content_text, v_old.excerpt, v_old.labels, v_old.icon,
    auth.uid(), auth.uid(), 1, v_order
  )
  returning * into v_new;

  insert into public.wiki_page_versions (
    page_id, version, title, content_md, content_text, labels, summary, source, author_id, word_count
  )
  values (
    v_new.id, 1, v_new.title, v_new.content_md, v_new.content_text, v_new.labels,
    'Создана копия', 'create', auth.uid(), public.wiki_word_count(v_new.content_text)
  );

  insert into public.wiki_page_watchers (page_id, user_id)
  values (v_new.id, auth.uid())
  on conflict do nothing;

  perform public.wiki_refresh_links(v_new.id);

  return v_new;
end
$$;

create or replace function public.wiki_archive_page(p_page uuid, p_archived boolean default true)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.wiki_set_page_meta(
    p_page,
    null,
    null,
    case when p_archived then 'archived' else 'published' end
  );
end
$$;

-- ------------------------------------------------------------
-- Корзина: мягкое удаление поддерева и восстановление
-- ------------------------------------------------------------
create or replace function public.wiki_delete_page(p_page uuid)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_page public.wiki_pages;
  v_batch uuid := gen_random_uuid();
begin
  select * into v_page from public.wiki_pages where id = p_page;
  if not found then raise exception 'wiki_page_not_found' using errcode = 'P0002'; end if;
  if not public.wiki_can_edit(v_page.project_id) then
    raise exception 'wiki_edit_forbidden' using errcode = '42501';
  end if;

  with recursive sub as (
    select id from public.wiki_pages where id = p_page
    union all
    select c.id from public.wiki_pages c join sub s on c.parent_id = s.id
  )
  update public.wiki_pages wp
  set deleted_at = now(), deleted_by = auth.uid(), delete_batch = v_batch
  from sub
  where wp.id = sub.id and wp.deleted_at is null;

  return v_batch;
end
$$;

create or replace function public.wiki_restore_page(p_page uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_page public.wiki_pages;
  v_batch uuid;
begin
  select * into v_page from public.wiki_pages where id = p_page;
  if not found then raise exception 'wiki_page_not_found' using errcode = 'P0002'; end if;
  if not public.wiki_can_edit(v_page.project_id) then
    raise exception 'wiki_edit_forbidden' using errcode = '42501';
  end if;

  v_batch := v_page.delete_batch;
  if v_batch is null then
    update public.wiki_pages
    set deleted_at = null, deleted_by = null, delete_batch = null
    where id = p_page;
    return;
  end if;

  update public.wiki_pages
  set deleted_at = null, deleted_by = null, delete_batch = null
  where delete_batch = v_batch;
end
$$;

create or replace function public.wiki_purge_page(p_page uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_page public.wiki_pages;
begin
  select * into v_page from public.wiki_pages where id = p_page;
  if not found then return; end if;
  if v_page.deleted_at is null then
    raise exception 'wiki_purge_requires_trash' using errcode = '22023';
  end if;
  if not public.wiki_can_edit(v_page.project_id) and v_page.author_id <> auth.uid() then
    raise exception 'wiki_edit_forbidden' using errcode = '42501';
  end if;

  delete from public.wiki_pages where id = p_page;
end
$$;

-- ------------------------------------------------------------
-- Восстановление версии
-- ------------------------------------------------------------
create or replace function public.wiki_restore_version(p_version uuid)
returns public.wiki_pages
language plpgsql
security definer
set search_path = public
as $$
declare
  v_ver public.wiki_page_versions;
  v_page public.wiki_pages;
  v_next integer;
  v_plain text;
begin
  select * into v_ver from public.wiki_page_versions where id = p_version;
  if not found then raise exception 'wiki_version_not_found' using errcode = 'P0002'; end if;

  select * into v_page from public.wiki_pages where id = v_ver.page_id for update;
  if not found then raise exception 'wiki_page_not_found' using errcode = 'P0002'; end if;
  if not public.wiki_can_edit(v_page.project_id) then
    raise exception 'wiki_edit_forbidden' using errcode = '42501';
  end if;

  v_plain := coalesce(nullif(btrim(v_ver.content_text), ''), public.wiki_plain_text(v_ver.content_md));
  v_next := v_page.version + 1;

  update public.wiki_pages
  set title = v_ver.title,
      content_md = v_ver.content_md,
      content_text = v_plain,
      excerpt = left(v_plain, 280),
      labels = v_ver.labels,
      version = v_next,
      updated_at = now(),
      last_editor_id = auth.uid(),
      status = case when status = 'archived' then 'published' else status end,
      archived_at = null
  where id = v_page.id
  returning * into v_page;

  insert into public.wiki_page_versions (
    page_id, version, title, content_md, content_text, labels, summary, source, author_id, word_count
  )
  values (
    v_page.id, v_next, v_page.title, v_page.content_md, v_page.content_text, v_page.labels,
    'Восстановлена версия ' || v_ver.version, 'restore', auth.uid(),
    public.wiki_word_count(v_plain)
  );

  perform public.wiki_refresh_links(v_page.id);

  return v_page;
end
$$;

-- ------------------------------------------------------------
-- Поиск
-- ------------------------------------------------------------
create or replace function public.wiki_search(
  p_query text,
  p_project uuid default null,
  p_limit integer default 30
)
returns table (
  id uuid,
  space_id uuid,
  project_id uuid,
  parent_id uuid,
  title text,
  kind text,
  status text,
  excerpt text,
  headline text,
  labels text[],
  updated_at timestamptz,
  rank real
)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_query text := btrim(coalesce(p_query, ''));
  v_limit integer := least(greatest(coalesce(p_limit, 30), 1), 100);
  v_tsq tsquery;
begin
  if auth.uid() is null then return; end if;

  if v_query = '' then
    return query
    select wp.id, wp.space_id, wp.project_id, wp.parent_id, wp.title, wp.kind, wp.status,
           wp.excerpt,
           left(wp.content_text, 220) as hl,
           wp.labels, wp.updated_at as upd, 0::real as search_rank
    from public.wiki_pages wp
    where wp.deleted_at is null
      and (
        (p_project is null and wp.project_id is null)
        or (p_project is not null and (wp.project_id = p_project or wp.project_id is null))
      )
    order by wp.updated_at desc
    limit v_limit;
    return;
  end if;

  v_tsq := websearch_to_tsquery('russian', v_query);

  return query
  select wp.id, wp.space_id, wp.project_id, wp.parent_id, wp.title, wp.kind, wp.status,
         wp.excerpt,
         ts_headline(
           'russian',
           left(wp.content_text, 20000),
           v_tsq,
           'StartSel=<mark>, StopSel=</mark>, MaxWords=45, MinWords=15'
         ) as hl,
         wp.labels, wp.updated_at as upd,
         ts_rank(wp.search_vector, v_tsq)::real as search_rank
  from public.wiki_pages wp
  where wp.deleted_at is null
    and (
      (p_project is null and wp.project_id is null)
      or (p_project is not null and (wp.project_id = p_project or wp.project_id is null))
    )
    and (
      wp.search_vector @@ v_tsq
      or wp.title ilike '%' || v_query || '%'
      or wp.content_text ilike '%' || v_query || '%'
    )
  order by
    (wp.title ilike '%' || v_query || '%') desc,
    search_rank desc,
    wp.updated_at desc
  limit v_limit;
end
$$;

-- ------------------------------------------------------------
-- Уведомления о комментариях
-- ------------------------------------------------------------
create or replace function public.wiki_comment_notify()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_page public.wiki_pages;
  v_author text;
begin
  select * into v_page from public.wiki_pages where id = new.page_id;
  select coalesce(full_name, 'Сотрудник') into v_author
  from public.profiles where id = new.author_id;

  insert into public.wiki_page_watchers (page_id, user_id)
  values (new.page_id, new.author_id)
  on conflict do nothing;

  insert into public.notifications (
    user_id, kind, title, body, entity_type, entity_id, project_id, dedupe_key
  )
  select distinct
    r.user_id,
    'wiki',
    'Комментарий в вики',
    left(coalesce(nullif(new.body_text, ''), new.body_md), 180),
    'wiki_page',
    new.page_id,
    v_page.project_id,
    'wiki-comment:' || new.id || ':' || r.user_id
  from (
    select w.user_id from public.wiki_page_watchers w where w.page_id = new.page_id
    union
    select v_page.author_id
    union
    select c.author_id from public.wiki_comments c where c.id = new.parent_id
  ) r
  where r.user_id is not null
    and r.user_id <> new.author_id
  on conflict (user_id, dedupe_key) do nothing;

  return new;
end
$$;

drop trigger if exists wiki_comments_notify_trg on public.wiki_comments;
create trigger wiki_comments_notify_trg
  after insert on public.wiki_comments
  for each row execute function public.wiki_comment_notify();

-- ------------------------------------------------------------
-- RLS
-- ------------------------------------------------------------
alter table public.wiki_spaces enable row level security;
alter table public.wiki_pages enable row level security;
alter table public.wiki_page_versions enable row level security;
alter table public.wiki_comments enable row level security;
alter table public.wiki_page_watchers enable row level security;
alter table public.wiki_favorites enable row level security;
alter table public.wiki_links enable row level security;
alter table public.wiki_templates enable row level security;

drop policy if exists wiki_spaces_select on public.wiki_spaces;
create policy wiki_spaces_select on public.wiki_spaces
  for select to authenticated
  using (public.wiki_can_read(project_id));

drop policy if exists wiki_spaces_update on public.wiki_spaces;
create policy wiki_spaces_update on public.wiki_spaces
  for update to authenticated
  using (
    (project_id is null and public.is_global_editor())
    or (project_id is not null and public.can_manage_project(project_id))
  )
  with check (
    (project_id is null and public.is_global_editor())
    or (project_id is not null and public.can_manage_project(project_id))
  );

drop policy if exists wiki_pages_select on public.wiki_pages;
create policy wiki_pages_select on public.wiki_pages
  for select to authenticated
  using (public.wiki_can_read(project_id));

drop policy if exists wiki_pages_insert on public.wiki_pages;
create policy wiki_pages_insert on public.wiki_pages
  for insert to authenticated
  with check (public.wiki_can_edit(project_id) and author_id = auth.uid());

drop policy if exists wiki_pages_update on public.wiki_pages;
create policy wiki_pages_update on public.wiki_pages
  for update to authenticated
  using (public.wiki_can_edit(project_id))
  with check (public.wiki_can_edit(project_id));

drop policy if exists wiki_pages_delete on public.wiki_pages;
create policy wiki_pages_delete on public.wiki_pages
  for delete to authenticated
  using (public.wiki_can_edit(project_id));

drop policy if exists wiki_versions_select on public.wiki_page_versions;
create policy wiki_versions_select on public.wiki_page_versions
  for select to authenticated
  using (public.wiki_can_read_page(page_id));

drop policy if exists wiki_comments_select on public.wiki_comments;
create policy wiki_comments_select on public.wiki_comments
  for select to authenticated
  using (public.wiki_can_read_page(page_id));

drop policy if exists wiki_comments_insert on public.wiki_comments;
create policy wiki_comments_insert on public.wiki_comments
  for insert to authenticated
  with check (author_id = auth.uid() and public.wiki_can_read_page(page_id));

drop policy if exists wiki_comments_update on public.wiki_comments;
create policy wiki_comments_update on public.wiki_comments
  for update to authenticated
  using (author_id = auth.uid() or public.wiki_can_edit_page(page_id))
  with check (author_id = auth.uid() or public.wiki_can_edit_page(page_id));

drop policy if exists wiki_comments_delete on public.wiki_comments;
create policy wiki_comments_delete on public.wiki_comments
  for delete to authenticated
  using (author_id = auth.uid() or public.wiki_can_edit_page(page_id));

drop policy if exists wiki_watchers_all on public.wiki_page_watchers;
create policy wiki_watchers_select on public.wiki_page_watchers
  for select to authenticated
  using (public.wiki_can_read_page(page_id));

drop policy if exists wiki_watchers_insert on public.wiki_page_watchers;
create policy wiki_watchers_insert on public.wiki_page_watchers
  for insert to authenticated
  with check (user_id = auth.uid() and public.wiki_can_read_page(page_id));

drop policy if exists wiki_watchers_delete on public.wiki_page_watchers;
create policy wiki_watchers_delete on public.wiki_page_watchers
  for delete to authenticated
  using (user_id = auth.uid());

drop policy if exists wiki_favorites_all on public.wiki_favorites;
create policy wiki_favorites_all on public.wiki_favorites
  for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid() and public.wiki_can_read_page(page_id));

drop policy if exists wiki_links_select on public.wiki_links;
create policy wiki_links_select on public.wiki_links
  for select to authenticated
  using (public.wiki_can_read_page(source_page_id));

drop policy if exists wiki_templates_select on public.wiki_templates;
create policy wiki_templates_select on public.wiki_templates
  for select to authenticated
  using (true);

drop policy if exists wiki_templates_write on public.wiki_templates;
create policy wiki_templates_write on public.wiki_templates
  for all to authenticated
  using (
    (space_id is null and public.is_global_editor())
    or (space_id is not null and exists (
      select 1 from public.wiki_spaces s
      where s.id = wiki_templates.space_id and public.wiki_can_edit(s.project_id)
    ))
  )
  with check (
    (space_id is null and public.is_global_editor())
    or (space_id is not null and exists (
      select 1 from public.wiki_spaces s
      where s.id = wiki_templates.space_id and public.wiki_can_edit(s.project_id)
    ))
  );

-- ------------------------------------------------------------
-- Гранты
-- ------------------------------------------------------------
grant select on public.wiki_spaces, public.wiki_pages, public.wiki_page_versions,
  public.wiki_links, public.wiki_templates to authenticated;
grant update on public.wiki_spaces to authenticated;
grant select, insert, update, delete on public.wiki_comments to authenticated;
grant select, insert, update, delete on public.wiki_page_watchers, public.wiki_favorites to authenticated;
grant insert, update, delete on public.wiki_templates to authenticated;

-- Страницы меняются только через RPC: так невозможно обойти версии и links.
revoke insert, update, delete on public.wiki_pages from authenticated;
revoke insert, update, delete on public.wiki_page_versions from authenticated;
revoke insert, update, delete on public.wiki_links from authenticated;

revoke all on function public.wiki_ensure_space(uuid) from public;
revoke all on function public.wiki_create_page(uuid, uuid, text, text, text, text, text[], text) from public;
revoke all on function public.wiki_import_page(uuid, uuid, text, text, text, text, text[], text) from public;
revoke all on function public.wiki_save_page(uuid, text, text, text, text[], text, text, text) from public;
revoke all on function public.wiki_autosave_page(uuid, text, text, text, text, text[]) from public;
revoke all on function public.wiki_set_page_meta(uuid, text, boolean, text) from public;
revoke all on function public.wiki_move_page(uuid, uuid, integer) from public;
revoke all on function public.wiki_duplicate_page(uuid) from public;
revoke all on function public.wiki_archive_page(uuid, boolean) from public;
revoke all on function public.wiki_delete_page(uuid) from public;
revoke all on function public.wiki_restore_page(uuid) from public;
revoke all on function public.wiki_purge_page(uuid) from public;
revoke all on function public.wiki_restore_version(uuid) from public;
revoke all on function public.wiki_search(text, uuid, integer) from public;
revoke all on function public.wiki_refresh_links(uuid) from public;

grant execute on function public.wiki_ensure_space(uuid) to authenticated;
grant execute on function public.wiki_create_page(uuid, uuid, text, text, text, text, text[], text) to authenticated;
grant execute on function public.wiki_import_page(uuid, uuid, text, text, text, text, text[], text) to authenticated;
grant execute on function public.wiki_save_page(uuid, text, text, text, text[], text, text, text) to authenticated;
grant execute on function public.wiki_autosave_page(uuid, text, text, text, text, text[]) to authenticated;
grant execute on function public.wiki_set_page_meta(uuid, text, boolean, text) to authenticated;
grant execute on function public.wiki_move_page(uuid, uuid, integer) to authenticated;
grant execute on function public.wiki_duplicate_page(uuid) to authenticated;
grant execute on function public.wiki_archive_page(uuid, boolean) to authenticated;
grant execute on function public.wiki_delete_page(uuid) to authenticated;
grant execute on function public.wiki_restore_page(uuid) to authenticated;
grant execute on function public.wiki_purge_page(uuid) to authenticated;
grant execute on function public.wiki_restore_version(uuid) to authenticated;
grant execute on function public.wiki_search(text, uuid, integer) to authenticated;

grant execute on function public.wiki_plain_text(text) to authenticated;
grant execute on function public.wiki_word_count(text) to authenticated;
grant execute on function public.wiki_can_read(uuid) to authenticated;
grant execute on function public.wiki_can_edit(uuid) to authenticated;
grant execute on function public.wiki_can_read_page(uuid) to authenticated;
grant execute on function public.wiki_can_edit_page(uuid) to authenticated;

-- ------------------------------------------------------------
-- Модуль проекта, функциональный флаг
-- ------------------------------------------------------------
alter table public.projects
  add column if not exists module_wiki_enabled boolean not null default true;

insert into public.feature_flags (key, name, description, enabled, min_plan, sort_order)
values ('wiki', 'Вики', 'Статьи, документы, версии и совместные правки', true, 'free', 55)
on conflict (key) do update
  set name = excluded.name,
      description = excluded.description,
      min_plan = excluded.min_plan,
      sort_order = excluded.sort_order;

-- ------------------------------------------------------------
-- Стартовые пространства, страница-приветствие и шаблоны
-- ------------------------------------------------------------
insert into public.wiki_spaces (id, project_id, name, key, description, icon, color, is_default)
select
  'a1000000-0000-4000-8000-000000000001'::uuid,
  null,
  'База знаний',
  'TEAM',
  'Общие статьи, инструкции и документы команды',
  'book-open',
  '#6366f1',
  true
where not exists (select 1 from public.wiki_spaces where project_id is null);

insert into public.wiki_spaces (project_id, name, key, description, icon, color, created_by)
select p.id,
       coalesce(nullif(btrim(p.name), ''), 'Проект'),
       'P-' || replace(p.id::text, '-', ''),
       'Документация проекта',
       'folder-kanban',
       '#0ea5e9',
       p.owner_id
from public.projects p
where p.deleted_at is null
  and not exists (select 1 from public.wiki_spaces s where s.project_id = p.id)
on conflict do nothing;

insert into public.wiki_templates (space_id, name, description, kind, content_md, icon, is_system)
select null, v.name, v.description, v.kind, v.content_md, v.icon, true
from (
  values
    (
      'Пустая статья',
      'Чистый лист для любой темы',
      'article',
      E'# Новый документ\n\nНачните писать. Используйте **Markdown** или панель форматирования.\n\n## Раздел\n\n- пункт списка\n- ещё один пункт\n',
      'file-text'
    ),
    (
      'Заметка со встречи',
      'Участники, повестка, решения и задачи',
      'note',
      E'# Встреча: тема\n\n**Дата:** \n**Участники:** \n\n## Повестка\n\n1. \n2. \n\n## Обсуждение\n\n\n## Решения\n\n- \n\n## Задачи\n\n- [ ] \n',
      'calendar-check'
    ),
    (
      'Техническое задание',
      'Цели, требования, критерии приёмки',
      'document',
      E'# Техническое задание: проект\n\n## 1. Цель\n\n\n## 2. Область работ\n\n\n## 3. Функциональные требования\n\n1. \n\n## 4. Нефункциональные требования\n\n- \n\n## 5. Критерии приёмки\n\n- [ ] \n\n## 6. Сроки и ответственные\n\n',
      'file-cog'
    ),
    (
      'Инструкция (How-to)',
      'Пошаговое руководство для команды',
      'article',
      E'# Как сделать …\n\n**Кому:** \n**Время:** \n\n## Что понадобится\n\n- \n\n## Шаги\n\n1. \n2. \n3. \n\n## Проверка результата\n\n- [ ] \n\n## Частые ошибки\n\n',
      'book-open'
    ),
    (
      'Архитектурное решение (ADR)',
      'Контекст, варианты, решение и последствия',
      'document',
      E'# ADR-001: Название решения\n\n**Статус:** предложено\n**Дата:** \n**Автор:** \n\n## Контекст\n\n\n## Рассмотренные варианты\n\n1. \n2. \n\n## Решение\n\n\n## Последствия\n\n- Плюсы: \n- Минусы: \n- Риски: \n',
      'file-check'
    ),
    (
      'Регламент / политика',
      'Правила, роли и ответственность',
      'document',
      E'# Регламент: название\n\n## Назначение\n\n\n## Область действия\n\n\n## Роли и ответственность\n\n| Роль | Ответственность |\n| --- | --- |\n|  |  |\n\n## Порядок действий\n\n1. \n\n## Контроль и пересмотр\n\n',
      'scale'
    )
) as v(name, description, kind, content_md, icon)
where not exists (select 1 from public.wiki_templates);

insert into public.wiki_pages (
  id, space_id, project_id, title, kind, status, content_md, content_text, excerpt,
  labels, icon, author_id, last_editor_id, version, is_pinned
)
select
  'a1000000-0000-4000-8000-000000000002'::uuid,
  s.id,
  null,
  'Добро пожаловать в Вики',
  'article',
  'published',
  E'# Добро пожаловать в Вики\n\nЭто общая база знаний команды. Здесь хранятся статьи, инструкции и документы проекта.\n\n## С чего начать\n\n1. Создайте страницу кнопкой **Новая страница**.\n2. Выберите шаблон — например, «Инструкция» или «Заметка со встречи».\n3. Пишите в редакторе: текст хранится в **Markdown**, поэтому его можно скачать и открыть в любом редакторе.\n4. Нажмите **Сохранить версию** — история правок сохранится.\n\n## Совместная работа\n\nЕсли страницу открывают несколько человек, вы видите соавторов и их курсоры. Правки синхронизируются автоматически и не затирают друг друга.\n\n## Полезно знать\n\n- `[[Название страницы]]` — ссылка на другую страницу.\n- `> [!NOTE]` — выделенный блок-заметка.\n- Вкладка **История** показывает версии и различия, любую версию можно восстановить.\n- Вкладка **Комментарии** — обсуждение страницы.\n',
  'Добро пожаловать в Вики Это общая база знаний команды. Здесь хранятся статьи, инструкции и документы проекта. С чего начать Создайте страницу кнопкой Новая страница. Выберите шаблон — например, «Инструкция» или «Заметка со встречи». Пишите в редакторе: текст хранится в Markdown, поэтому его можно скачать и открыть в любом редакторе. Нажмите Сохранить версию — история правок сохранится. Совместная работа Если страницу открывают несколько человек, вы видите соавторов и их курсоры. Правки синхронизируются автоматически и не затирают друг друга. Полезно знать [[Название страницы]] — ссылка на другую страницу. > [!NOTE] — выделенный блок-заметка. Вкладка История показывает версии и различия, любую версию можно восстановить. Вкладка Комментарии — обсуждение страницы.',
  'Вводная статья',
  array['home'],
  null,
  null,
  null,
  1,
  true
from public.wiki_spaces s
where s.project_id is null
  and not exists (select 1 from public.wiki_pages p where p.space_id = s.id);

insert into public.wiki_page_versions (
  page_id, version, title, content_md, content_text, labels, summary, source, word_count
)
select p.id, 1, p.title, p.content_md, p.content_text, p.labels, 'Создана страница', 'create',
       public.wiki_word_count(p.content_text)
from public.wiki_pages p
where p.id = 'a1000000-0000-4000-8000-000000000002'::uuid
  and not exists (select 1 from public.wiki_page_versions v where v.page_id = p.id);

-- Realtime для комментариев (страницы не подписываем: автосохранение слишком частое).
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'wiki_comments'
  ) then
    alter publication supabase_realtime add table public.wiki_comments;
  end if;
end $$;

comment on table public.wiki_pages is
  'Вики-страницы: статьи и документы в Markdown, с версиями и Yjs-состоянием для совместных правок.';
comment on table public.wiki_page_versions is
  'История версий вики-страниц: ручные сохранения, автосохранения и восстановления.';

-- Учим атомарное создание проекта учитывать модуль вики.
create or replace function public.create_project_full(
  p_name text,
  p_description text,
  p_columns jsonb,
  p_settings jsonb default '{}'::jsonb
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_project uuid;
  v_owner uuid := auth.uid();
  v_column record;
  v_count integer;
begin
  if v_owner is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;

  if length(btrim(coalesce(p_name, ''))) = 0 then
    raise exception 'project_name_required' using errcode = '22023';
  end if;

  if jsonb_typeof(p_columns) <> 'array' or jsonb_array_length(p_columns) = 0 then
    raise exception 'project_columns_required' using errcode = '22023';
  end if;

  if jsonb_array_length(p_columns) > 20 then
    raise exception 'too_many_project_columns' using errcode = '22023';
  end if;

  insert into public.projects (name, description, owner_id)
  values (btrim(p_name), nullif(btrim(coalesce(p_description, '')), ''), v_owner)
  returning id into v_project;

  insert into public.project_members (project_id, profile_id, role)
  values (v_project, v_owner, 'owner')
  on conflict do nothing;

  for v_column in
    select btrim(elem->>'title') as title,
           nullif(elem->>'responsible_id', '')::uuid as responsible_id,
           ord
    from jsonb_array_elements(p_columns) with ordinality as t(elem, ord)
  loop
    if length(btrim(coalesce(v_column.title, ''))) > 0 then
      insert into public.columns (project_id, title, position, responsible_id)
      values (v_project, btrim(v_column.title), v_column.ord, v_column.responsible_id);
    end if;
  end loop;

  select count(*) into v_count from public.columns where project_id = v_project;
  if v_count = 0 then
    raise exception 'project_columns_required' using errcode = '22023';
  end if;

  update public.projects
     set module_meetings_enabled = coalesce((p_settings->>'module_meetings_enabled')::boolean, module_meetings_enabled),
         module_whiteboard_enabled = coalesce((p_settings->>'module_whiteboard_enabled')::boolean, module_whiteboard_enabled),
         module_wiki_enabled = coalesce((p_settings->>'module_wiki_enabled')::boolean, module_wiki_enabled),
         module_gantt_enabled = coalesce((p_settings->>'module_gantt_enabled')::boolean, module_gantt_enabled),
         module_analytics_enabled = coalesce((p_settings->>'module_analytics_enabled')::boolean, module_analytics_enabled),
         task_planning_enabled = coalesce((p_settings->>'task_planning_enabled')::boolean, task_planning_enabled),
         task_milestones_enabled = coalesce((p_settings->>'task_milestones_enabled')::boolean, task_milestones_enabled),
         task_effort_enabled = coalesce((p_settings->>'task_effort_enabled')::boolean, task_effort_enabled),
         task_sprint_enabled = coalesce((p_settings->>'task_sprint_enabled')::boolean, task_sprint_enabled),
         task_dependencies_enabled = coalesce((p_settings->>'task_dependencies_enabled')::boolean, task_dependencies_enabled),
         task_relations_enabled = coalesce((p_settings->>'task_relations_enabled')::boolean, task_relations_enabled),
         task_checklist_enabled = coalesce((p_settings->>'task_checklist_enabled')::boolean, task_checklist_enabled),
         story_points_enabled = coalesce((p_settings->>'story_points_enabled')::boolean, story_points_enabled),
         methodology = coalesce(nullif(p_settings->>'methodology', ''), methodology),
         updated_at = now()
   where id = v_project;

  return v_project;
end;
$$;

grant execute on function public.create_project_full(text, text, jsonb, jsonb) to authenticated;
