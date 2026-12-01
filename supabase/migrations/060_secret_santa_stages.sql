-- 060: этапы Тайного Санта, возврат на предыдущий этап и управление только администратором

alter table public.secret_santa_games
  add column if not exists previous_status text;

create or replace function public.secret_santa_set_status(p_game_id uuid, p_status text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_current text;
  v_previous text;
begin
  if auth.uid() is null then
    raise exception 'secret_santa_not_authenticated' using errcode = '42501';
  end if;
  if public.current_role() <> 'admin' then
    raise exception 'secret_santa_admin_required' using errcode = '42501';
  end if;
  if p_status not in ('draft', 'collecting', 'drawn', 'completed', 'cancelled') then
    raise exception 'secret_santa_status_invalid' using errcode = '22023';
  end if;

  select status, previous_status into v_current, v_previous
  from public.secret_santa_games where id = p_game_id;
  if v_current is null then
    raise exception 'secret_santa_game_not_found' using errcode = 'P0002';
  end if;

  if p_status = 'cancelled' then
    update public.secret_santa_games
       set status = 'cancelled',
           previous_status = case when v_current = 'cancelled' then v_previous else v_current end,
           updated_at = now()
     where id = p_game_id;
    return;
  end if;

  if v_current = 'cancelled' and p_status = 'collecting' then
    -- После возврата с отмены разрешаем набор заново.
    null;
  end if;

  if p_status in ('draft', 'collecting') and v_current in ('drawn', 'completed') then
    delete from public.secret_santa_assignments where game_id = p_game_id;
  end if;

  update public.secret_santa_games
     set status = p_status,
         previous_status = null,
         updated_at = now()
   where id = p_game_id;
end;
$$;

create or replace function public.secret_santa_delete_game(p_game_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'secret_santa_not_authenticated' using errcode = '42501';
  end if;
  if public.current_role() <> 'admin' then
    raise exception 'secret_santa_admin_required' using errcode = '42501';
  end if;
  delete from public.secret_santa_games where id = p_game_id;
  if not found then
    raise exception 'secret_santa_game_not_found' using errcode = 'P0002';
  end if;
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
    on p.game_id = g.id and p.user_id = auth.uid()
  where g.id = p_game_id;

  if v_status not in ('drawn', 'completed') then
    return;
  end if;

  select p.id into v_me
  from public.secret_santa_participants p
  where p.game_id = p_game_id and p.user_id = auth.uid();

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

grant execute on function public.secret_santa_set_status(uuid, text) to authenticated;
grant execute on function public.secret_santa_delete_game(uuid) to authenticated;
grant execute on function public.secret_santa_my_assignment(uuid) to authenticated;
