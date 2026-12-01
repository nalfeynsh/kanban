-- 065: Тайный Санта — мягкий отзыв участия, возврат с сохранением пожеланий
-- и прямое добавление участников администратором без подтверждения.

alter table public.secret_santa_participants
  add column if not exists withdrawn_at timestamptz;

create index if not exists secret_santa_participants_active_idx
  on public.secret_santa_participants (game_id)
  where withdrawn_at is null;

-- Вступление/возврат: строка участника остаётся, поэтому пожелания сохраняются.
create or replace function public.secret_santa_join(p_game_id uuid)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_status text;
  v_id uuid;
  v_title text;
begin
  if auth.uid() is null then
    raise exception 'secret_santa_not_authenticated' using errcode = '42501';
  end if;

  select status, title into v_status, v_title
  from public.secret_santa_games where id = p_game_id;

  if v_status is null then
    raise exception 'secret_santa_game_not_found' using errcode = 'P0002';
  end if;
  if v_status not in ('draft', 'collecting') then
    raise exception 'secret_santa_join_closed' using errcode = '22023';
  end if;

  insert into public.secret_santa_participants (game_id, user_id)
  values (p_game_id, auth.uid())
  on conflict (game_id, user_id) do update
    set withdrawn_at = null
  returning id into v_id;

  insert into public.notifications (user_id, kind, title, body, entity_type, entity_id, dedupe_key)
  values (
    auth.uid(), 'secret_santa', 'Вы участвуете в Тайном Санте',
    'Заявка принята. Пожелания можно изменить до жеребьёвки.',
    'secret_santa', p_game_id, 'secret_santa:joined:' || p_game_id || ':' || auth.uid()
  )
  on conflict (user_id, dedupe_key) do nothing;

  return v_id;
end;
$$;

-- Отзыв участия: не удаляем строку, чтобы сохранить вишлист и предпочтения.
create or replace function public.secret_santa_leave(p_game_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_status text;
begin
  if auth.uid() is null then
    raise exception 'secret_santa_not_authenticated' using errcode = '42501';
  end if;

  select status into v_status from public.secret_santa_games where id = p_game_id;
  if v_status is null then
    raise exception 'secret_santa_game_not_found' using errcode = 'P0002';
  end if;
  if v_status not in ('draft', 'collecting') then
    raise exception 'secret_santa_leave_after_draw' using errcode = '22023';
  end if;

  update public.secret_santa_participants
     set withdrawn_at = now()
   where game_id = p_game_id
     and user_id = auth.uid()
     and withdrawn_at is null;
end;
$$;

-- Прямое добавление администратором: без приглашения и подтверждения.
create or replace function public.secret_santa_admin_add_participant(
  p_game_id uuid,
  p_user_id uuid
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_status text;
  v_id uuid;
begin
  if auth.uid() is null then
    raise exception 'secret_santa_not_authenticated' using errcode = '42501';
  end if;
  if public.current_role() <> 'admin' then
    raise exception 'secret_santa_admin_required' using errcode = '42501';
  end if;

  select status into v_status from public.secret_santa_games where id = p_game_id;
  if v_status is null then
    raise exception 'secret_santa_game_not_found' using errcode = 'P0002';
  end if;
  if v_status not in ('draft', 'collecting') then
    raise exception 'secret_santa_join_closed' using errcode = '22023';
  end if;

  if not exists (
    select 1 from public.profiles
    where id = p_user_id and deleted_at is null
  ) then
    raise exception 'secret_santa_participant_not_found' using errcode = 'P0002';
  end if;

  insert into public.secret_santa_participants (game_id, user_id)
  values (p_game_id, p_user_id)
  on conflict (game_id, user_id) do update
    set withdrawn_at = null
  returning id into v_id;

  update public.secret_santa_invitations
     set status = 'accepted', responded_at = now()
   where game_id = p_game_id
     and invitee_id = p_user_id
     and status = 'pending';

  return v_id;
end;
$$;

-- Жеребьёвка учитывает только активных участников.
create or replace function public.secret_santa_draw(p_game_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_status text;
  v_n integer;
  v_givers uuid[];
  v_recipients uuid[];
  v_attempt integer;
  v_ok boolean;
  v_i integer;
begin
  if not public.secret_santa_can_manage(p_game_id) then
    raise exception 'secret_santa_manager_required' using errcode = '42501';
  end if;

  select status into v_status from public.secret_santa_games
  where id = p_game_id
  for update;
  if v_status is null then
    raise exception 'secret_santa_game_not_found' using errcode = 'P0002';
  end if;
  if v_status not in ('draft', 'collecting') then
    raise exception 'secret_santa_draw_closed' using errcode = '22023';
  end if;

  select array_agg(id order by joined_at, id) into v_givers
  from public.secret_santa_participants
  where game_id = p_game_id and withdrawn_at is null;
  v_n := coalesce(array_length(v_givers, 1), 0);
  if v_n < 3 then
    raise exception 'secret_santa_min_participants' using errcode = '22023';
  end if;

  v_ok := false;
  for v_attempt in 1..2000 loop
    select array_agg(id order by random()) into v_recipients
    from public.secret_santa_participants
    where game_id = p_game_id and withdrawn_at is null;

    v_ok := true;
    for v_i in 1..v_n loop
      if v_givers[v_i] = v_recipients[v_i] then
        v_ok := false;
        exit;
      end if;
      if exists (
        select 1 from public.secret_santa_exclusions e
        where e.game_id = p_game_id
          and (
            (e.participant_a = v_givers[v_i] and e.participant_b = v_recipients[v_i])
            or (e.participant_a = v_recipients[v_i] and e.participant_b = v_givers[v_i])
          )
      ) then
        v_ok := false;
        exit;
      end if;
    end loop;
    if v_ok then
      exit;
    end if;
  end loop;

  if not v_ok then
    raise exception 'secret_santa_draw_impossible' using errcode = '22023';
  end if;

  delete from public.secret_santa_assignments where game_id = p_game_id;
  insert into public.secret_santa_assignments (game_id, giver_participant_id, recipient_participant_id)
  select p_game_id, v_givers[s.i], v_recipients[s.i]
  from generate_subscripts(v_givers, 1) as s(i);

  update public.secret_santa_games
  set status = 'drawn', drawn_at = now(), drawn_by = auth.uid(), updated_at = now()
  where id = p_game_id;

  insert into public.notifications (
    user_id, kind, title, body, entity_type, entity_id, project_id, dedupe_key
  )
  select
    p.user_id,
    'secret_santa',
    U&'\0422\0430\0439\043D\044B\0439\0020\0421\0430\043D\0442\0430\003A\0020\0436\0435\0440\0435\0431\044C\0451\0432\043A\0430\0020\043F\0440\043E\0432\0435\0434\0435\043D\0430',
    g.title,
    'secret_santa_game',
    g.id,
    g.project_id,
    'secret_santa:' || g.id || ':' || p.id
  from public.secret_santa_participants p
  join public.secret_santa_games g on g.id = p.game_id
  where p.game_id = p_game_id and p.withdrawn_at is null
  on conflict (user_id, dedupe_key) do nothing;

  return jsonb_build_object('ok', true, 'participants', v_n);
end;
$$;

create or replace function public.secret_santa_my_assignment(p_game_id uuid)
returns table (
  recipient_user_id uuid,
  recipient_name text,
  recipient_avatar_url text,
  recipient_color text,
  wishlist text,
  wishlist_url text,
  preferences text,
  budget_min numeric,
  budget_max numeric,
  currency text,
  exchange_at timestamptz
)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_status text;
  v_me uuid;
begin
  select g.status into v_status
  from public.secret_santa_games g
  join public.secret_santa_participants p
    on p.game_id = g.id and p.user_id = auth.uid() and p.withdrawn_at is null
  where g.id = p_game_id;

  if v_status not in ('drawn', 'completed') then
    return;
  end if;

  select p.id into v_me
  from public.secret_santa_participants p
  where p.game_id = p_game_id
    and p.user_id = auth.uid()
    and p.withdrawn_at is null;

  if v_me is null then
    return;
  end if;

  return query
  select rp.user_id,
         pr.full_name,
         pr.avatar_url,
         pr.color,
         rp.wishlist,
         rp.wishlist_url,
         rp.preferences,
         g.budget_min,
         g.budget_max,
         g.currency,
         g.exchange_at
  from public.secret_santa_assignments a
  join public.secret_santa_participants rp on rp.id = a.recipient_participant_id
  join public.profiles pr on pr.id = rp.user_id
  join public.secret_santa_games g on g.id = a.game_id
  where a.game_id = p_game_id and a.giver_participant_id = v_me;
end;
$$;

revoke all on function public.secret_santa_join(uuid) from public;
revoke all on function public.secret_santa_leave(uuid) from public;
revoke all on function public.secret_santa_admin_add_participant(uuid, uuid) from public;
revoke all on function public.secret_santa_draw(uuid) from public;
revoke all on function public.secret_santa_my_assignment(uuid) from public;

grant execute on function public.secret_santa_join(uuid) to authenticated;
grant execute on function public.secret_santa_leave(uuid) to authenticated;
grant execute on function public.secret_santa_admin_add_participant(uuid, uuid) to authenticated;
grant execute on function public.secret_santa_draw(uuid) to authenticated;
grant execute on function public.secret_santa_my_assignment(uuid) to authenticated;
