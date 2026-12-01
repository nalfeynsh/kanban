-- 062: атомарное создание проекта из стартовой страницы с настройками пресета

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
