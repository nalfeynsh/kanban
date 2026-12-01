import { useEffect, useState } from 'react';
import {
  ArrowRight,
  BarChart3,
  BookOpen,
  Cake,
  CalendarDays,
  FolderKanban,
  Gift,
  LayoutGrid,
  Lock,
  MessageSquare,
  Plus,
  Sparkles,
  Users,
} from 'lucide-react';
import { LAST_PROJECT_STORAGE_PREFIX, MAIN_PROJECT_ID } from '../lib/projects';
import { fetchPolls } from '../lib/polls';
import { STATUS_LABELS } from '../features/secret-santa/utils';

const ROLE_LABELS = {
  owner: 'Руководитель',
  manager: 'Менеджер',
  member: 'Участник',
};

function formatDate(value) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' });
}

function ProjectCard({ project, userId, projectRole, onOpen, muted = false }) {
  const role = project.owner_id === userId ? 'owner' : projectRole || 'member';
  return (
    <button
      type="button"
      onClick={() => onOpen(project.id)}
      className={`group flex w-full flex-col rounded-2xl border p-4 text-left transition ${
        muted
          ? 'border-slate-300/60 bg-white/45 hover:border-slate-400/70 dark:border-white/10 dark:bg-white/5'
          : 'border-slate-300/70 bg-white/70 shadow-sm hover:-translate-y-0.5 hover:border-indigo-400/60 hover:shadow-md dark:border-white/10 dark:bg-white/[0.06]'
      }`}
    >
      <span className="flex w-full items-start justify-between gap-3">
        <span className="flex min-w-0 items-center gap-2">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-indigo-500/10 text-indigo-500 dark:bg-indigo-400/10 dark:text-indigo-300">
            {muted ? <Lock size={15} /> : <FolderKanban size={15} />}
          </span>
          <span className="min-w-0">
            <span className="block break-words text-sm font-semibold text-slate-800 dark:text-slate-100">
              {project.name}
            </span>
            <span className="block truncate text-[0.65rem] text-slate-500 dark:text-slate-400">
              {ROLE_LABELS[role] || 'Участник'}
            </span>
          </span>
        </span>
        <ArrowRight
          size={15}
          className="mt-1 shrink-0 text-slate-300 transition group-hover:translate-x-0.5 group-hover:text-indigo-500 dark:text-slate-600 dark:group-hover:text-indigo-300"
        />
      </span>
      <span className="mt-3 line-clamp-2 min-h-[2rem] text-xs leading-5 text-slate-500 dark:text-slate-400">
        {project.description || 'Проект без описания'}
      </span>
      <span className="mt-3 flex items-center gap-2 text-[0.62rem] text-slate-400 dark:text-slate-500">
        <Users size={11} /> Проектная доска
        {project.task_checklist_enabled !== false && <span className="text-slate-300 dark:text-slate-700">·</span>}
        {project.task_checklist_enabled !== false && <><LayoutGrid size={11} /> Задачи</>}
      </span>
    </button>
  );
}

export default function StartPage({
  profile,
  userId,
  projects = [],
  members = [],
  projectRoleMap = {},
  features = {},
  santaGames = [],
  currentRole = 'member',
  onCreateProject,
  onOpenProject,
  onOpenProjects,
  onOpenSanta,
  onOpenCalendar,
  onOpenTeam,
  onOpenChat,
  onOpenWiki,
  onOpenPoll,
}) {
  const [activePoll, setActivePoll] = useState(null);

  useEffect(() => {
    if (features.polls === false) return undefined;
    let alive = true;
    fetchPolls().then(({ polls }) => {
      if (alive) setActivePoll(polls[0] || null);
    });
    return () => { alive = false; };
  }, [features.polls]);

  const personalProjects = projects.filter((project) => (
    !project.is_community
    && (
      project.id === MAIN_PROJECT_ID
        ? project.owner_id === userId
        : (project.owner_id === userId || Boolean(projectRoleMap[project.id]))
    )
  ));
  const otherProjects = projects.filter((project) => (
    project.id !== MAIN_PROJECT_ID
    && !project.is_community
    && !personalProjects.some((item) => item.id === project.id)
  ));
  const generalProject = projects.find((project) => project.is_community)
    || projects.find((project) => project.name === 'Общая доска');
  const storedLastProjectId = userId
    ? localStorage.getItem(`${LAST_PROJECT_STORAGE_PREFIX}${userId}`)
    : null;
  const lastProject = projects.find((project) => (
    project.id === storedLastProjectId
    && (
      project.is_community
      || project.owner_id === userId
      || Boolean(projectRoleMap[project.id])
    )
  )) || personalProjects[0] || generalProject || null;
  const activeSanta = [...santaGames]
    .filter((game) => ['collecting', 'drawn', 'completed'].includes(game.status))
    .sort((a, b) => new Date(a.draw_at || a.exchange_at || 0) - new Date(b.draw_at || b.exchange_at || 0))[0];

  const today = new Date();
  const birthdayPeople = members
    .filter((member) => {
      if (!member?.birth_date || member.deleted_at || member.is_active === false) return false;
      const parts = String(member.birth_date).slice(0, 10).split('-');
      return Number(parts[1]) === today.getMonth() + 1 && Number(parts[2]) === today.getDate();
    })
    .sort((a, b) => String(a.full_name || '').localeCompare(String(b.full_name || ''), 'ru'));
  const birthdayNames = birthdayPeople
    .map((member) => member.full_name || member.work_email || 'Сотрудник')
    .join(', ');

  const firstName = (profile?.full_name || '').trim().split(/\s+/)[0] || 'коллега';
  const openSanta = () => onOpenSanta?.(activeSanta?.id || null);

  return (
    <div className="mx-auto w-full max-w-[1500px] px-4 py-5 sm:px-6">
      <section className="relative overflow-hidden rounded-3xl border border-indigo-300/40 bg-gradient-to-br from-indigo-500/[0.12] via-white/55 to-sky-400/[0.10] p-6 shadow-sm dark:border-indigo-300/15 dark:from-indigo-500/15 dark:via-slate-900/50 dark:to-sky-400/10 sm:p-8">
        <div className="absolute -right-8 -top-10 h-40 w-40 rounded-full bg-indigo-400/10 blur-2xl" />
        <div className="relative max-w-3xl">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-indigo-400/30 bg-white/60 px-2.5 py-1 text-[0.65rem] font-semibold text-indigo-600 dark:border-indigo-300/20 dark:bg-white/5 dark:text-indigo-300">
            <Sparkles size={12} /> Стартовая страница
          </span>
          <h1 className="mt-4 text-2xl font-bold tracking-tight text-slate-900 dark:text-white sm:text-3xl">
            Привет, {firstName}. С чего начнём?
          </h1>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-600 dark:text-slate-300">
            «Мой Канбан» — это проектные доски, задачи, календарь и команда в одном месте.
            Создайте свой проект или вернитесь к тому, над которым уже работали.
          </p>
          <div className="mt-5 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onCreateProject}
              className="glass-btn glass-btn-primary !px-4 !py-2.5 !text-sm"
            >
              <Plus size={16} /> Создать проект
            </button>
            {onOpenProjects && (
              <button type="button" onClick={onOpenProjects} className="glass-btn !px-3 !py-2.5 !text-xs">
                Все проекты <ArrowRight size={14} />
              </button>
            )}
          </div>
          <div className="mt-5 flex flex-wrap gap-3 text-[0.7rem] text-slate-500 dark:text-slate-400">
            <span className="rounded-full bg-white/55 px-2.5 py-1 dark:bg-white/5">
              <b className="text-slate-800 dark:text-slate-100">{personalProjects.length}</b> моих проектов
            </span>
            <span className="rounded-full bg-white/55 px-2.5 py-1 dark:bg-white/5">
              <b className="text-slate-800 dark:text-slate-100">{projects.length}</b> доступно досок
            </span>
            <span className="rounded-full bg-white/55 px-2.5 py-1 dark:bg-white/5">
              Проект можно создать за пару минут
            </span>
          </div>
        </div>
      </section>

      {birthdayPeople.length > 0 && (
        <section className="relative mt-4 overflow-hidden rounded-3xl border border-amber-300/60 bg-gradient-to-r from-amber-400/20 via-rose-400/10 to-emerald-400/15 p-5 shadow-sm dark:border-amber-300/20 dark:from-amber-400/15 dark:via-rose-400/10 dark:to-emerald-400/10 sm:p-6">
          <div className="absolute -right-6 -top-8 h-28 w-28 rounded-full bg-amber-300/25 blur-2xl" />
          <div className="relative flex flex-wrap items-center gap-4">
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-amber-400/25 text-amber-600 dark:text-amber-300">
              <Cake size={24} />
            </span>
            <div className="min-w-0 flex-1">
              <span className="text-[0.62rem] font-bold uppercase tracking-[0.18em] text-amber-600 dark:text-amber-300">
                {birthdayPeople.length === 1 ? 'Именинник' : 'Именинники'}
              </span>
              <h2 className="mt-0.5 break-words text-lg font-bold text-slate-900 dark:text-white">
                Сегодня день рождения: {birthdayNames}
              </h2>
              <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                Поздравляем с праздником! 🎉
              </p>
            </div>
          </div>
        </section>
      )}

      {features.secret_santa !== false && (
        <section
          role="button"
          tabIndex={0}
          onClick={openSanta}
          onKeyDown={(event) => {
            if (event.key === 'Enter' || event.key === ' ') {
              event.preventDefault();
              openSanta();
            }
          }}
          aria-label={`Общий праздник: ${activeSanta?.title || 'Тайный Санта'}`}
          className="mt-4 cursor-pointer overflow-hidden rounded-3xl border border-rose-300/40 bg-gradient-to-r from-rose-500/[0.12] via-white/55 to-emerald-400/[0.10] p-5 shadow-sm transition hover:-translate-y-0.5 hover:border-rose-400/60 hover:shadow-md focus-visible:ring-2 focus-visible:ring-rose-400 focus-visible:outline-none dark:border-rose-300/15 dark:from-rose-500/15 dark:via-slate-900/50 dark:to-emerald-400/10 sm:p-6"
        >
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex min-w-0 items-start gap-3">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-rose-500/15 text-rose-500 dark:bg-rose-400/15 dark:text-rose-300">
                <Gift size={22} />
              </span>
              <div className="min-w-0">
                <span className="text-[0.62rem] font-bold uppercase tracking-[0.18em] text-rose-500 dark:text-rose-300">
                  Общий праздник
                </span>
                <h2 className="truncate text-lg font-bold text-slate-900 dark:text-white">
                  {activeSanta?.title || 'Тайный Санта'}
                </h2>
                <p className="mt-1 max-w-2xl text-xs leading-5 text-slate-600 dark:text-slate-300">
                  {activeSanta
                    ? `Статус: ${STATUS_LABELS[activeSanta.status] || activeSanta.status}. Дедлайн и пожелания — внутри игры.`
                    : 'Обмен подарками для всей команды. Загляните внутрь — участие занимает пару минут.'}
                </p>
                {activeSanta && (
                  <div className="mt-2 flex flex-wrap gap-1.5 text-[0.62rem] text-slate-500 dark:text-slate-400">
                    <span className="rounded-full bg-white/60 px-2 py-0.5 dark:bg-white/5">
                      {activeSanta.participants?.length || 0} участников
                    </span>
                    {formatDate(activeSanta.draw_at) && (
                      <span className="rounded-full bg-white/60 px-2 py-0.5 dark:bg-white/5">
                        Жеребьёвка: {formatDate(activeSanta.draw_at)}
                      </span>
                    )}
                    {formatDate(activeSanta.exchange_at) && (
                      <span className="rounded-full bg-white/60 px-2 py-0.5 dark:bg-white/5">
                        Обмен: {formatDate(activeSanta.exchange_at)}
                      </span>
                    )}
                  </div>
                )}
              </div>
            </div>
            <span className="glass-btn shrink-0 !border-rose-400/50 !bg-rose-500/10 !px-3 !py-2 !text-xs !text-rose-700 dark:!text-rose-200">
              {activeSanta ? 'Открыть игру' : currentRole === 'admin' ? 'Создать игру' : 'Подробнее'} <ArrowRight size={14} />
            </span>
          </div>
        </section>
      )}

      {activePoll && (
        <section className="relative mt-4 overflow-hidden rounded-3xl border border-amber-300/50 bg-gradient-to-r from-amber-400/15 via-white/55 to-indigo-400/10 p-5 shadow-sm dark:border-amber-300/20 dark:from-amber-400/10 dark:via-slate-900/50 dark:to-indigo-400/10 sm:p-6">
          <div className="absolute -right-6 -top-8 h-28 w-28 rounded-full bg-amber-300/20 blur-2xl" />
          <div className="relative flex flex-wrap items-center gap-4">
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-amber-400/20 text-amber-600 dark:text-amber-300">
              <BarChart3 size={24} />
            </span>
            <div className="min-w-0 flex-1">
              <span className="text-[0.62rem] font-bold uppercase tracking-[0.18em] text-amber-600 dark:text-amber-300">
                Текущий опрос
              </span>
              <h2 className="mt-0.5 break-words text-lg font-bold text-slate-900 dark:text-white">{activePoll.title}</h2>
              <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                {activePoll.author_name || 'Сотрудник'} · проголосовало: {activePoll.total_votes || 0}
                {activePoll.my_option_id ? ' · вы уже голосовали' : ' · голосование открыто'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onOpenPoll?.(activePoll.id)}
              className="glass-btn glass-btn-primary shrink-0 !px-3.5 !py-2 !text-xs"
            >
              {activePoll.my_option_id ? 'Посмотреть' : 'Голосовать'} <ArrowRight size={14} />
            </button>
          </div>
        </section>
      )}

      <section className="mt-6">
        <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1.45fr)_minmax(18rem,1fr)] lg:gap-6">
          <div className="min-w-0">
            <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-white">Продолжить работу</h2>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  Последняя доска, где вы работали.
                </p>
              </div>
              {onOpenProjects && (
                <button type="button" onClick={onOpenProjects} className="text-xs font-semibold text-indigo-600 hover:underline dark:text-indigo-300">
                  Все проекты →
                </button>
              )}
            </div>
            {lastProject ? (
              <div>
                <ProjectCard
                  project={lastProject}
                  userId={userId}
                  projectRole={projectRoleMap[lastProject.id]}
                  onOpen={onOpenProject}
                />
              </div>
            ) : (
              <div className="rounded-2xl border border-dashed border-indigo-300/60 bg-white/45 p-6 text-center dark:border-indigo-300/20 dark:bg-white/[0.04]">
                <FolderKanban size={24} className="mx-auto text-indigo-400" />
                <p className="mt-2 text-sm font-semibold text-slate-800 dark:text-slate-100">
                  У вас пока нет своего проекта
                </p>
                <p className="mx-auto mt-1 max-w-md text-xs leading-5 text-slate-500 dark:text-slate-400">
                  Создайте доску под свою задачу: выберите готовый пресет, блоки и нужные функции.
                  Участников можно добавить позже.
                </p>
                <button type="button" onClick={onCreateProject} className="glass-btn glass-btn-primary mt-4 !px-4 !py-2 !text-xs">
                  <Plus size={14} /> Создать первый проект
                </button>
              </div>
            )}
          </div>

          {generalProject && (
            <div className="flex min-w-0 flex-col">
              <div className="mb-3">
                <h2 className="text-base font-bold text-slate-900 dark:text-white">Общая доска</h2>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  Для общих задач и объявлений команды.
                </p>
              </div>
              <div className="flex flex-col rounded-2xl border border-amber-300/50 bg-amber-400/[0.08] p-4 dark:border-amber-300/15 dark:bg-amber-400/[0.06]">
                <div className="flex items-start gap-2">
                  <Users size={15} className="mt-0.5 shrink-0 text-amber-600 dark:text-amber-300" />
                  <div>
                    <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">{generalProject.name}</p>
                    <p className="mt-1 text-xs leading-5 text-slate-600 dark:text-slate-300">
                      Отдельная общая доска команды — для общих задач, объявлений и идей.
                      Она не связана с вашей индивидуальной проектной доской.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onOpenProject(generalProject.id)}
                  className="glass-btn mt-3 !px-3 !py-1.5 !text-xs"
                >
                  Открыть общую доску <ArrowRight size={13} />
                </button>
              </div>
            </div>
          )}
        </div>
      </section>

      <section className="mt-6">
          <h2 className="mb-3 text-base font-bold text-slate-900 dark:text-white">Быстрый доступ</h2>
          <div className="grid gap-2 sm:grid-cols-3">
            {features.calendar !== false && (
            <button
              type="button"
              onClick={onOpenCalendar}
              disabled={!lastProject}
              className="glass-card flex flex-col items-start gap-2 rounded-2xl p-3 text-left transition hover:border-indigo-400/50 disabled:cursor-not-allowed disabled:opacity-50"
              title={lastProject ? 'Открыть календарь' : 'Сначала выберите или создайте проект'}
            >
              <CalendarDays size={18} className="text-sky-500" />
              <span className="text-xs font-semibold text-slate-800 dark:text-slate-100">Календарь</span>
              <span className="text-[0.62rem] text-slate-500 dark:text-slate-400">Задачи и встречи</span>
            </button>
            )}
            {features.team !== false && (
            <button
              type="button"
              onClick={onOpenTeam}
              className="glass-card flex flex-col items-start gap-2 rounded-2xl p-3 text-left transition hover:border-indigo-400/50"
            >
              <Users size={18} className="text-indigo-500" />
              <span className="text-xs font-semibold text-slate-800 dark:text-slate-100">Команда</span>
              <span className="text-[0.62rem] text-slate-500 dark:text-slate-400">Люди и роли</span>
            </button>
            )}
            {features.chat !== false && (
              <button
                type="button"
                onClick={onOpenChat}
                className="glass-card flex flex-col items-start gap-2 rounded-2xl p-3 text-left transition hover:border-indigo-400/50"
              >
                <MessageSquare size={18} className="text-emerald-500" />
                <span className="text-xs font-semibold text-slate-800 dark:text-slate-100">Чат</span>
                <span className="text-[0.62rem] text-slate-500 dark:text-slate-400">Команда и личные</span>
              </button>
            )}
            {features.wiki !== false && (
              <button
                type="button"
                onClick={onOpenWiki}
                className="glass-card flex flex-col items-start gap-2 rounded-2xl p-3 text-left transition hover:border-indigo-400/50"
              >
                <BookOpen size={18} className="text-amber-500" />
                <span className="text-xs font-semibold text-slate-800 dark:text-slate-100">Вики</span>
                <span className="text-[0.62rem] text-slate-500 dark:text-slate-400">Статьи и документы</span>
              </button>
            )}
          </div>
          {!lastProject && (
            <p className="mt-2 text-[0.65rem] text-slate-400 dark:text-slate-500">
              Календарь станет доступен после выбора проекта.
            </p>
          )}
      </section>

      {otherProjects.length > 0 && (
        <section className="mt-6">
          <h2 className="mb-3 text-base font-bold text-slate-900 dark:text-white">Доступные проекты</h2>
          <p className="mb-3 text-xs text-slate-500 dark:text-slate-400">
            Проекты других команд — только для чтения, если вы не участник.
          </p>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {otherProjects.slice(0, 6).map((project) => (
              <ProjectCard
                key={project.id}
                project={project}
                userId={userId}
                projectRole={projectRoleMap[project.id]}
                onOpen={onOpenProject}
                muted
              />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
