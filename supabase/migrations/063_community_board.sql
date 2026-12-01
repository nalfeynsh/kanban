-- 063: отдельная общая доска команды (не «Мой Канбан»)

alter table public.projects
  add column if not exists is_community boolean not null default false;

do $$
declare
  v_project uuid;
  v_owner uuid;
begin
  select id into v_project
  from public.projects
  where is_community = true and deleted_at is null
  order by created_at
  limit 1;

  if v_project is null then
    select id into v_owner
    from public.profiles
    where role = 'admin' and deleted_at is null
    order by created_at
    limit 1;

    if v_owner is null then
      select id into v_owner from public.profiles where deleted_at is null order by created_at limit 1;
    end if;

    insert into public.projects (name, description, owner_id, is_community)
    values (
      U&'\041E\0431\0449\0430\044F\0020\0434\043E\0441\043A\0430',
      U&'\041E\0431\0449\0438\0435\0020\0437\0430\0434\0430\0447\0438\0020\0438\0020\043E\0431\044A\044F\0432\043B\0435\043D\0438\044F\0020\043A\043E\043C\0430\043D\0434\044B',
      v_owner,
      true
    )
    returning id into v_project;

    insert into public.columns (project_id, title, position)
    values
      (v_project, U&'\0421\0434\0435\043B\0430\0442\044C', 1),
      (v_project, U&'\0412\0020\0440\0430\0431\043E\0442\0435', 2),
      (v_project, U&'\0413\043E\0442\043E\0432\043E', 3);
  end if;
end;
$$;

insert into public.project_members (project_id, profile_id, role)
select p.id, pr.id,
       case when pr.id = p.owner_id then 'owner' else 'member' end
from public.projects p
cross join public.profiles pr
where p.is_community = true
  and p.deleted_at is null
  and pr.deleted_at is null
on conflict (project_id, profile_id) do nothing;

create or replace function public.add_profile_to_community_board()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.project_members (project_id, profile_id, role)
  select p.id, new.id, 'member'
  from public.projects p
  where p.is_community = true and p.deleted_at is null
  on conflict (project_id, profile_id) do nothing;
  return new;
end;
$$;

drop trigger if exists profiles_add_to_community_board on public.profiles;
create trigger profiles_add_to_community_board
after insert on public.profiles
for each row execute function public.add_profile_to_community_board();
