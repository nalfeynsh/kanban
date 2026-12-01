-- 069_wiki_private_realtime_inheritance.sql
-- 1. Наследование ограничений доступа дочерними страницами.
-- 2. Приватные Realtime-каналы для страниц с ограниченным доступом.
--
-- Требует миграции 068.

-- ------------------------------------------------------------
-- 1. Наследование restricted-доступа
-- ------------------------------------------------------------
create or replace function public.wiki_page_chain_allowed(p_page uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  with recursive chain as (
    select p.id, p.parent_id, p.visibility, p.author_id
    from public.wiki_pages p
    where p.id = p_page
    union
    select p.id, p.parent_id, p.visibility, p.author_id
    from public.wiki_pages p
    join chain c on p.id = c.parent_id
  )
  select
    exists (
      select 1
      from public.wiki_pages root
      where root.id = p_page
        and public.wiki_can_read(root.project_id)
    )
    and not exists (
      select 1
      from chain c
      where c.visibility = 'restricted'
        and c.author_id is distinct from auth.uid()
        and not public.is_global_editor()
        and not exists (
          select 1
          from public.wiki_page_access a
          where a.page_id = c.id and a.user_id = auth.uid()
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
    where p.id = p_page and p.deleted_at is null
  )
  and public.wiki_page_chain_allowed(p_page);
$$;

create or replace function public.wiki_can_read_page_any(p_page uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.wiki_pages p where p.id = p_page
  )
  and public.wiki_page_chain_allowed(p_page);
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
    where p.id = p_page and p.deleted_at is null
  )
  and exists (
    select 1 from public.wiki_pages p
    where p.id = p_page and public.wiki_can_edit(p.project_id)
  )
  and public.wiki_page_chain_allowed(p_page);
$$;

-- ------------------------------------------------------------
-- 2. Приватные Realtime-каналы
-- ------------------------------------------------------------
-- В Supabase RLS на realtime.messages уже включён платформой, а таблица
-- принадлежит supabase_realtime_admin. ALTER TABLE здесь не нужен и упадёт
-- с 42501; достаточно политик.

drop policy if exists wiki_collab_select on realtime.messages;
create policy wiki_collab_select on realtime.messages
  for select to authenticated
  using (
    realtime.topic() like 'wiki:collab:%'
    and public.wiki_can_read_page(
      case
        when split_part(realtime.topic(), ':', 3) ~ '^[0-9a-fA-F-]{36}$'
          then split_part(realtime.topic(), ':', 3)::uuid
        else null
      end
    )
  );

drop policy if exists wiki_collab_insert on realtime.messages;
create policy wiki_collab_insert on realtime.messages
  for insert to authenticated
  with check (
    realtime.topic() like 'wiki:collab:%'
    and public.wiki_can_read_page(
      case
        when split_part(realtime.topic(), ':', 3) ~ '^[0-9a-fA-F-]{36}$'
          then split_part(realtime.topic(), ':', 3)::uuid
        else null
      end
    )
  );

-- ------------------------------------------------------------
-- Гранты
-- ------------------------------------------------------------
revoke all on function public.wiki_page_chain_allowed(uuid) from public;
grant execute on function public.wiki_page_chain_allowed(uuid) to authenticated;
grant execute on function public.wiki_can_read_page(uuid) to authenticated;
grant execute on function public.wiki_can_read_page_any(uuid) to authenticated;
grant execute on function public.wiki_can_edit_page(uuid) to authenticated;

comment on function public.wiki_page_chain_allowed(uuid) is
  'Страница и все её родители доступны: restricted-предки требуют явного доступа.';
