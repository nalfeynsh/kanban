-- 068_wiki_attachments_access_comments.sql
-- Вики v1.1:
--   1. Вложения страниц в приватном Storage bucket `wiki-files`.
--   2. Ограничения доступа к отдельным страницам и гостевая ссылка (read-only).
--   3. Anchor-поля для inline-комментариев к выделенному фрагменту.
--
-- Требует миграции 067_wiki.sql.

-- ------------------------------------------------------------
-- 1. Вложения
-- ------------------------------------------------------------
create table if not exists public.wiki_page_attachments (
  id uuid primary key default gen_random_uuid(),
  page_id uuid not null references public.wiki_pages(id) on delete cascade,
  storage_path text not null unique,
  file_name text not null,
  mime_type text,
  size_bytes bigint not null default 0,
  uploaded_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists wiki_attachments_page_idx
  on public.wiki_page_attachments (page_id, created_at);

alter table public.wiki_page_attachments enable row level security;

drop policy if exists wiki_attachments_select on public.wiki_page_attachments;
create policy wiki_attachments_select on public.wiki_page_attachments
  for select to authenticated
  using (public.wiki_can_read_page(page_id));

drop policy if exists wiki_attachments_insert on public.wiki_page_attachments;
create policy wiki_attachments_insert on public.wiki_page_attachments
  for insert to authenticated
  with check (
    uploaded_by = auth.uid()
    and public.wiki_can_edit_page(page_id)
    and storage_path like page_id::text || '/%'
  );

drop policy if exists wiki_attachments_delete on public.wiki_page_attachments;
create policy wiki_attachments_delete on public.wiki_page_attachments
  for delete to authenticated
  using (
    uploaded_by = auth.uid()
    or public.wiki_can_edit_page(page_id)
  );

grant select, insert, delete on public.wiki_page_attachments to authenticated;

-- Приватный bucket. Путь: <page_id>/<user_id>/<uuid>.<ext>
insert into storage.buckets (id, name, public, file_size_limit)
values ('wiki-files', 'wiki-files', false, 26214400)
on conflict (id) do update
  set public = false,
      file_size_limit = excluded.file_size_limit;

drop policy if exists wiki_files_insert on storage.objects;
create policy wiki_files_insert on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'wiki-files'
    and (storage.foldername(name))[2] = auth.uid()::text
    and public.wiki_can_edit_page(((storage.foldername(name))[1])::uuid)
  );

drop policy if exists wiki_files_read on storage.objects;
create policy wiki_files_read on storage.objects
  for select to authenticated
  using (
    bucket_id = 'wiki-files'
    and public.wiki_can_read_page(((storage.foldername(name))[1])::uuid)
  );

drop policy if exists wiki_files_delete on storage.objects;
create policy wiki_files_delete on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'wiki-files'
    and (
      (storage.foldername(name))[2] = auth.uid()::text
      or public.wiki_can_edit_page(((storage.foldername(name))[1])::uuid)
    )
  );

-- ------------------------------------------------------------
-- 2. Ограничения страниц и гостевой доступ
-- ------------------------------------------------------------
alter table public.wiki_pages
  add column if not exists visibility text not null default 'space',
  add column if not exists share_token text,
  add column if not exists share_enabled boolean not null default false,
  add column if not exists share_created_at timestamptz;

update public.wiki_pages
set visibility = 'space'
where visibility is null or visibility not in ('space', 'restricted');

create unique index if not exists wiki_pages_share_token_uidx
  on public.wiki_pages (share_token)
  where share_token is not null;

create table if not exists public.wiki_page_access (
  page_id uuid not null references public.wiki_pages(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (page_id, user_id)
);

create index if not exists wiki_page_access_user_idx
  on public.wiki_page_access (user_id);

alter table public.wiki_page_access enable row level security;

drop policy if exists wiki_page_access_select on public.wiki_page_access;
create policy wiki_page_access_select on public.wiki_page_access
  for select to authenticated
  using (user_id = auth.uid() or public.wiki_can_edit_page(page_id));

drop policy if exists wiki_page_access_insert on public.wiki_page_access;
create policy wiki_page_access_insert on public.wiki_page_access
  for insert to authenticated
  with check (public.wiki_can_edit_page(page_id));

drop policy if exists wiki_page_access_delete on public.wiki_page_access;
create policy wiki_page_access_delete on public.wiki_page_access
  for delete to authenticated
  using (public.wiki_can_edit_page(page_id));

grant select, insert, delete on public.wiki_page_access to authenticated;

-- Чтение с учётом ограничений страницы.
create or replace function public.wiki_can_read_page(p_page uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.wiki_pages p
    where p.id = p_page
      and p.deleted_at is null
      and public.wiki_can_read(p.project_id)
      and (
        p.visibility = 'space'
        or p.author_id = auth.uid()
        or public.is_global_editor()
        or exists (
          select 1 from public.wiki_page_access a
          where a.page_id = p.id and a.user_id = auth.uid()
        )
      )
  );
$$;

-- То же для корзины: удалённая страница должна быть видна тем,
-- кто имел к ней доступ, иначе восстановить её будет невозможно.
create or replace function public.wiki_can_read_page_any(p_page uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.wiki_pages p
    where p.id = p_page
      and public.wiki_can_read(p.project_id)
      and (
        p.visibility = 'space'
        or p.author_id = auth.uid()
        or public.is_global_editor()
        or exists (
          select 1 from public.wiki_page_access a
          where a.page_id = p.id and a.user_id = auth.uid()
        )
      )
  );
$$;

-- Редактирование: только те, кому страница доступна, плюс право на проект.
create or replace function public.wiki_can_edit_page(p_page uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.wiki_pages p
    where p.id = p_page
      and p.deleted_at is null
      and public.wiki_can_edit(p.project_id)
      and (
        p.visibility = 'space'
        or p.author_id = auth.uid()
        or public.is_global_editor()
        or exists (
          select 1 from public.wiki_page_access a
          where a.page_id = p.id and a.user_id = auth.uid()
        )
      )
  );
$$;

drop policy if exists wiki_pages_select on public.wiki_pages;
create policy wiki_pages_select on public.wiki_pages
  for select to authenticated
  using (public.wiki_can_read_page_any(id));

create or replace function public.wiki_set_page_visibility(
  p_page uuid,
  p_visibility text,
  p_user_ids uuid[] default '{}'
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_page public.wiki_pages;
  v_visibility text;
  v_ids uuid[];
begin
  select * into v_page from public.wiki_pages where id = p_page;
  if not found then
    raise exception 'wiki_page_not_found' using errcode = 'P0002';
  end if;
  if not public.wiki_can_edit_page(p_page) then
    raise exception 'wiki_edit_forbidden' using errcode = '42501';
  end if;

  v_visibility := case when p_visibility = 'restricted' then 'restricted' else 'space' end;

  update public.wiki_pages
  set visibility = v_visibility, updated_at = now()
  where id = p_page
  returning * into v_page;

  delete from public.wiki_page_access where page_id = p_page;

  if v_visibility = 'restricted' then
    select coalesce(array_agg(distinct u), '{}'::uuid[])
      into v_ids
    from unnest(coalesce(p_user_ids, '{}'::uuid[])) u
    join public.profiles pr on pr.id = u and pr.is_active is not false;

    insert into public.wiki_page_access (page_id, user_id, created_by)
    select p_page, u, auth.uid()
    from unnest(v_ids) u
    on conflict do nothing;

    -- Редактор, который ограничивает страницу, не должен потерять к ней доступ.
    if auth.uid() <> v_page.author_id and not public.is_global_editor() then
      insert into public.wiki_page_access (page_id, user_id, created_by)
      values (p_page, auth.uid(), auth.uid())
      on conflict do nothing;
    end if;
  end if;

  return jsonb_build_object(
    'page', to_jsonb(v_page),
    'user_ids', coalesce(
      (select jsonb_agg(user_id) from public.wiki_page_access where page_id = p_page),
      '[]'::jsonb
    )
  );
end
$$;

create or replace function public.wiki_share_page(
  p_page uuid,
  p_enabled boolean,
  p_token text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_page public.wiki_pages;
  v_token text;
begin
  select * into v_page from public.wiki_pages where id = p_page;
  if not found then
    raise exception 'wiki_page_not_found' using errcode = 'P0002';
  end if;
  if not public.wiki_can_edit_page(p_page) then
    raise exception 'wiki_edit_forbidden' using errcode = '42501';
  end if;

  if p_enabled then
    v_token := coalesce(
      nullif(btrim(p_token), ''),
      v_page.share_token,
      md5(random()::text || clock_timestamp()::text || p_page::text)
    );
    update public.wiki_pages
    set share_enabled = true,
        share_token = v_token,
        share_created_at = coalesce(share_created_at, now()),
        updated_at = now()
    where id = p_page
    returning * into v_page;
  else
    update public.wiki_pages
    set share_enabled = false,
        share_token = null,
        updated_at = now()
    where id = p_page
    returning * into v_page;
    v_token := null;
  end if;

  return jsonb_build_object(
    'enabled', v_page.share_enabled,
    'token', v_page.share_token,
    'page', to_jsonb(v_page)
  );
end
$$;

create or replace function public.wiki_public_page(p_token text)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'id', p.id,
    'title', p.title,
    'content_md', p.content_md,
    'kind', p.kind,
    'updated_at', p.updated_at,
    'author_name', (select pr.full_name from public.profiles pr where pr.id = p.author_id),
    'project_name', (select prj.name from public.projects prj where prj.id = p.project_id)
  )
  from public.wiki_pages p
  where p.share_enabled = true
    and p.share_token = nullif(btrim(p_token), '')
    and p.deleted_at is null;
$$;

-- Поиск не должен находить скрытые страницы.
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
      and public.wiki_can_read_page(wp.id)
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
    and public.wiki_can_read_page(wp.id)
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
-- 3. Inline-якоря комментариев
-- ------------------------------------------------------------
alter table public.wiki_comments
  add column if not exists anchor_prefix text not null default '',
  add column if not exists anchor_suffix text not null default '',
  add column if not exists anchor_occurrence integer not null default 1;

-- ------------------------------------------------------------
-- Гранты
-- ------------------------------------------------------------
revoke all on function public.wiki_set_page_visibility(uuid, text, uuid[]) from public;
revoke all on function public.wiki_share_page(uuid, boolean, text) from public;
revoke all on function public.wiki_public_page(text) from public;

grant execute on function public.wiki_set_page_visibility(uuid, text, uuid[]) to authenticated;
grant execute on function public.wiki_share_page(uuid, boolean, text) to authenticated;
grant execute on function public.wiki_public_page(text) to anon, authenticated;
grant execute on function public.wiki_can_read_page(uuid) to authenticated;
grant execute on function public.wiki_can_read_page_any(uuid) to authenticated;
grant execute on function public.wiki_can_edit_page(uuid) to authenticated;

comment on table public.wiki_page_attachments is
  'Вложения вики-страниц: метаданные объектов приватного bucket wiki-files.';
comment on table public.wiki_page_access is
  'Явный доступ сотрудников к страницам с visibility=restricted.';
