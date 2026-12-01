-- 067: удалённые/неактивные сотрудники не участвуют в чате и Тайном Санте
-- Восстановление доступа возвращает сотрудника в команду, но участие в игре
-- нужно подтвердить заново (пожелания при этом сохраняются).

create or replace function public.chat_candidates()
returns table (
  id             uuid,
  full_name      text,
  color          text,
  telegram       text,
  role           text,
  position_title text
)
language sql
stable
security definer
set search_path = public
as $$
  select
    p.id,
    p.full_name,
    p.color,
    p.telegram,
    p.role,
    p.position_title
  from public.profiles p
  join auth.users u on u.id = p.id
  where auth.uid() is not null
    and p.deleted_at is null
    and coalesce(p.is_active, true)
  order by p.full_name nulls last;
$$;

grant execute on function public.chat_candidates() to authenticated;

alter table public.secret_santa_participants
  add column if not exists withdrawn_at timestamptz;

-- Уже удалённые сотрудники не должны попадать в жеребьёвку.
update public.secret_santa_participants p
   set withdrawn_at = now()
 where p.withdrawn_at is null
   and exists (
     select 1 from public.profiles pr
     where pr.id = p.user_id
       and (pr.deleted_at is not null or pr.is_active = false)
   );

create or replace function public.secret_santa_withdraw_on_profile_hide()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.deleted_at is not null or new.is_active = false then
    update public.secret_santa_participants
       set withdrawn_at = now()
     where user_id = new.id
       and withdrawn_at is null;
  end if;
  return new;
end;
$$;

drop trigger if exists secret_santa_withdraw_hidden_profile on public.profiles;
create trigger secret_santa_withdraw_hidden_profile
  after update of deleted_at, is_active on public.profiles
  for each row execute function public.secret_santa_withdraw_on_profile_hide();
