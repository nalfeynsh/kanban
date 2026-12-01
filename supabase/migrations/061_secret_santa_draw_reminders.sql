-- 061: напоминания администраторам о жеребьёвке Тайного Санты

create or replace function public.secret_santa_send_draw_reminders()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_count integer := 0;
  v_added integer := 0;
begin
  -- За 24 часа: окно в один час, чтобы cron успел сработать.
  insert into public.notifications (user_id, kind, title, body, entity_type, entity_id, project_id, dedupe_key)
  select a.id,
         'secret_santa',
         U&'\0422\0430\0439\043D\044B\0439 \0421\0430\043D\0442\0430: \0436\0435\0440\0435\0431\044C\0451\0432\043A\0430 \0447\0435\0440\0435\0437 24 \0447\0430\0441\0430',
         g.title || ' - ' || to_char(g.draw_at at time zone 'Europe/Moscow', 'DD.MM.YYYY HH24:MI'),
         'secret_santa_game', g.id, g.project_id,
         'secret_santa:reminder24:' || g.id || ':' || a.id
  from public.secret_santa_games g
  cross join public.profiles a
  where g.status in ('draft', 'collecting')
    and g.draw_at is not null
    and g.draw_at > now() + interval '23 hours'
    and g.draw_at <= now() + interval '24 hours'
    and a.role = 'admin'
    and a.deleted_at is null
  on conflict (user_id, dedupe_key) do nothing;
  get diagnostics v_added = row_count;
  v_count := v_count + v_added;

  -- За 1 час.
  insert into public.notifications (user_id, kind, title, body, entity_type, entity_id, project_id, dedupe_key)
  select a.id,
         'secret_santa',
         U&'\0422\0430\0439\043D\044B\0439 \0421\0430\043D\0442\0430: \0436\0435\0440\0435\0431\044C\0451\0432\043A\0430 \0447\0435\0440\0435\0437 1 \0447\0430\0441',
         g.title || ' - ' || to_char(g.draw_at at time zone 'Europe/Moscow', 'DD.MM.YYYY HH24:MI'),
         'secret_santa_game', g.id, g.project_id,
         'secret_santa:reminder1:' || g.id || ':' || a.id
  from public.secret_santa_games g
  cross join public.profiles a
  where g.status in ('draft', 'collecting')
    and g.draw_at is not null
    and g.draw_at > now()
    and g.draw_at <= now() + interval '1 hour'
    and a.role = 'admin'
    and a.deleted_at is null
  on conflict (user_id, dedupe_key) do nothing;
  get diagnostics v_added = row_count;
  v_count := v_count + v_added;

  return v_count;
end;
$$;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    if exists (select 1 from cron.job where jobname = 'secret-santa-draw-reminders') then
      perform cron.unschedule('secret-santa-draw-reminders');
    end if;
    perform cron.schedule(
      'secret-santa-draw-reminders',
      '*/15 * * * *',
      'select public.secret_santa_send_draw_reminders();'
    );
  end if;
exception when others then
  null;
end;
$$;
