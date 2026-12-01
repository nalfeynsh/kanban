-- 066: опросы и голосования
-- Настраиваемые опросы: все сотрудники или выбранные, с возможностью
-- показывать/скрывать результаты и список проголосовавших.

create table if not exists public.polls (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null references public.profiles(id) on delete cascade,
  title text not null,
  description text,
  audience text not null default 'all' check (audience in ('all', 'selected')),
  show_voters boolean not null default true,
  results_visibility text not null default 'after_vote'
    check (results_visibility in ('always', 'after_vote', 'author_only')),
  allow_revote boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint polls_title_length check (char_length(btrim(title)) between 1 and 200)
);

create table if not exists public.poll_options (
  id uuid primary key default gen_random_uuid(),
  poll_id uuid not null references public.polls(id) on delete cascade,
  text text not null,
  position integer not null default 0,
  constraint poll_options_text_length check (char_length(btrim(text)) between 1 and 300),
  unique (poll_id, position)
);

create table if not exists public.poll_audience (
  poll_id uuid not null references public.polls(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  primary key (poll_id, user_id)
);

create table if not exists public.poll_votes (
  id uuid primary key default gen_random_uuid(),
  poll_id uuid not null references public.polls(id) on delete cascade,
  option_id uuid not null references public.poll_options(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (poll_id, user_id)
);

create index if not exists polls_author_idx on public.polls (author_id, created_at desc);
create index if not exists poll_votes_poll_idx on public.poll_votes (poll_id);
create index if not exists poll_options_poll_idx on public.poll_options (poll_id, position);

alter table public.polls enable row level security;
alter table public.poll_options enable row level security;
alter table public.poll_audience enable row level security;
alter table public.poll_votes enable row level security;

create or replace function public.poll_can_view(p_poll_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.polls p
    where p.id = p_poll_id
      and auth.uid() is not null
      and (
        p.author_id = auth.uid()
        or public.current_role() = 'admin'
        or p.audience = 'all'
        or exists (
          select 1 from public.poll_audience a
          where a.poll_id = p.id and a.user_id = auth.uid()
        )
      )
  );
$$;

create or replace function public.poll_can_see_results(p_poll_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.polls p
    where p.id = p_poll_id
      and (
        p.author_id = auth.uid()
        or public.current_role() = 'admin'
        or p.results_visibility = 'always'
        or (
          p.results_visibility = 'after_vote'
          and exists (
            select 1 from public.poll_votes v
            where v.poll_id = p.id and v.user_id = auth.uid()
          )
        )
      )
  );
$$;

create or replace function public.poll_can_see_voters(p_poll_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.poll_can_see_results(p_poll_id)
    and exists (
      select 1 from public.polls p
      where p.id = p_poll_id and p.show_voters = true
    );
$$;

create or replace function public.poll_list()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', x.id,
        'title', x.title,
        'description', x.description,
        'author_id', x.author_id,
        'author_name', x.author_name,
        'audience', x.audience,
        'show_voters', x.show_voters,
        'results_visibility', x.results_visibility,
        'allow_revote', x.allow_revote,
        'created_at', x.created_at,
        'total_votes', x.total_votes,
        'my_option_id', x.my_option_id,
        'can_see_results', x.can_see_results,
        'can_see_voters', x.can_see_voters
      )
      order by x.created_at desc
    ),
    '[]'::jsonb
  )
  from (
    select p.*,
      pr.full_name as author_name,
      case when public.poll_can_see_results(p.id)
        then (select count(*)::integer from public.poll_votes v where v.poll_id = p.id)
        else 0
      end as total_votes,
      (select v.option_id from public.poll_votes v
       where v.poll_id = p.id and v.user_id = auth.uid()) as my_option_id,
      public.poll_can_see_results(p.id) as can_see_results,
      public.poll_can_see_voters(p.id) as can_see_voters
    from public.polls p
    join public.profiles pr on pr.id = p.author_id
    where public.poll_can_view(p.id)
  ) x;
$$;

create or replace function public.poll_get(p_poll_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'id', p.id,
    'title', p.title,
    'description', p.description,
    'author_id', p.author_id,
    'author_name', pr.full_name,
    'audience', p.audience,
    'show_voters', p.show_voters,
    'results_visibility', p.results_visibility,
    'allow_revote', p.allow_revote,
    'created_at', p.created_at,
    'can_see_results', public.poll_can_see_results(p.id),
    'can_see_voters', public.poll_can_see_voters(p.id),
    'total_votes', case when public.poll_can_see_results(p.id)
      then (select count(*)::integer from public.poll_votes v where v.poll_id = p.id)
      else 0
    end,
    'my_option_id', (select v.option_id from public.poll_votes v
      where v.poll_id = p.id and v.user_id = auth.uid()),
    'options', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', o.id,
        'text', o.text,
        'position', o.position,
        'votes', case when public.poll_can_see_results(p.id)
          then (select count(*)::integer from public.poll_votes v where v.option_id = o.id)
          else 0
        end
      ) order by o.position, o.id)
      from public.poll_options o
      where o.poll_id = p.id
    ), '[]'::jsonb),
    'voters', case when public.poll_can_see_voters(p.id) then coalesce((
      select jsonb_agg(jsonb_build_object(
        'option_id', v.option_id,
        'user_id', v.user_id,
        'full_name', vp.full_name,
        'avatar_url', vp.avatar_url
      ) order by v.created_at)
      from public.poll_votes v
      join public.profiles vp on vp.id = v.user_id
      where v.poll_id = p.id
    ), '[]'::jsonb) else '[]'::jsonb end
  )
  from public.polls p
  join public.profiles pr on pr.id = p.author_id
  where p.id = p_poll_id and public.poll_can_view(p.id);
$$;

create or replace function public.poll_create(
  p_title text,
  p_description text,
  p_options text[],
  p_audience text,
  p_user_ids uuid[],
  p_show_voters boolean,
  p_results_visibility text,
  p_allow_revote boolean
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
  v_option text;
  v_position integer := 0;
  v_count integer := 0;
  v_audience text := coalesce(p_audience, 'all');
begin
  if auth.uid() is null then
    raise exception 'poll_not_authenticated' using errcode = '42501';
  end if;
  if char_length(btrim(coalesce(p_title, ''))) = 0 then
    raise exception 'poll_title_required' using errcode = '22023';
  end if;
  if v_audience not in ('all', 'selected') then
    raise exception 'poll_audience_invalid' using errcode = '22023';
  end if;
  if coalesce(p_results_visibility, 'after_vote') not in ('always', 'after_vote', 'author_only') then
    raise exception 'poll_visibility_invalid' using errcode = '22023';
  end if;

  foreach v_option in array coalesce(p_options, array[]::text[]) loop
    if char_length(btrim(coalesce(v_option, ''))) > 0 then
      v_count := v_count + 1;
    end if;
  end loop;
  if v_count < 2 then
    raise exception 'poll_min_options' using errcode = '22023';
  end if;
  if v_count > 10 then
    raise exception 'poll_max_options' using errcode = '22023';
  end if;
  if v_audience = 'selected' and coalesce(array_length(p_user_ids, 1), 0) = 0 then
    raise exception 'poll_audience_required' using errcode = '22023';
  end if;

  insert into public.polls (author_id, title, description, audience, show_voters, results_visibility, allow_revote)
  values (
    auth.uid(),
    btrim(p_title),
    nullif(btrim(coalesce(p_description, '')), ''),
    v_audience,
    coalesce(p_show_voters, true),
    coalesce(p_results_visibility, 'after_vote'),
    coalesce(p_allow_revote, true)
  )
  returning id into v_id;

  v_position := 0;
  foreach v_option in array p_options loop
    if char_length(btrim(coalesce(v_option, ''))) > 0 then
      insert into public.poll_options (poll_id, text, position)
      values (v_id, btrim(v_option), v_position);
      v_position := v_position + 1;
    end if;
  end loop;

  if v_audience = 'selected' then
    insert into public.poll_audience (poll_id, user_id)
    select v_id, u
    from unnest(p_user_ids) u
    where exists (select 1 from public.profiles p where p.id = u and p.deleted_at is null)
    on conflict do nothing;
  end if;

  return v_id;
end;
$$;

create or replace function public.poll_vote(p_poll_id uuid, p_option_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_allow boolean;
begin
  if auth.uid() is null then
    raise exception 'poll_not_authenticated' using errcode = '42501';
  end if;
  if not public.poll_can_view(p_poll_id) then
    raise exception 'poll_forbidden' using errcode = '42501';
  end if;
  select allow_revote into v_allow from public.polls where id = p_poll_id;
  if exists (select 1 from public.poll_votes where poll_id = p_poll_id and user_id = auth.uid())
     and v_allow = false then
    raise exception 'poll_revote_disabled' using errcode = '22023';
  end if;
  if not exists (
    select 1 from public.poll_options
    where id = p_option_id and poll_id = p_poll_id
  ) then
    raise exception 'poll_option_invalid' using errcode = '22023';
  end if;

  insert into public.poll_votes (poll_id, option_id, user_id)
  values (p_poll_id, p_option_id, auth.uid())
  on conflict (poll_id, user_id)
  do update set option_id = excluded.option_id, created_at = now();
end;
$$;

create or replace function public.poll_delete(p_poll_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'poll_not_authenticated' using errcode = '42501';
  end if;
  delete from public.polls
  where id = p_poll_id
    and (author_id = auth.uid() or public.current_role() = 'admin');
  if not found then
    raise exception 'poll_forbidden' using errcode = '42501';
  end if;
end;
$$;

create policy polls_select on public.polls
  for select using (public.poll_can_view(id));
create policy poll_options_select on public.poll_options
  for select using (public.poll_can_view(poll_id));
create policy poll_audience_select on public.poll_audience
  for select using (public.poll_can_view(poll_id));
create policy poll_votes_select_own on public.poll_votes
  for select using (user_id = auth.uid());

revoke all on public.polls, public.poll_options, public.poll_audience, public.poll_votes from anon, authenticated;
grant select on public.polls, public.poll_options, public.poll_audience, public.poll_votes to authenticated;

revoke all on function public.poll_list() from public;
revoke all on function public.poll_get(uuid) from public;
revoke all on function public.poll_create(text, text, text[], text, uuid[], boolean, text, boolean) from public;
revoke all on function public.poll_vote(uuid, uuid) from public;
revoke all on function public.poll_delete(uuid) from public;

grant execute on function public.poll_list() to authenticated;
grant execute on function public.poll_get(uuid) to authenticated;
grant execute on function public.poll_create(text, text, text[], text, uuid[], boolean, text, boolean) to authenticated;
grant execute on function public.poll_vote(uuid, uuid) to authenticated;
grant execute on function public.poll_delete(uuid) to authenticated;
