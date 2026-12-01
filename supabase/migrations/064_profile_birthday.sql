-- День рождения сотрудника. Дата не обязательна.
alter table public.profiles
  add column if not exists birth_date date;

comment on column public.profiles.birth_date is 'Дата рождения сотрудника; показывается команде в день рождения.';
