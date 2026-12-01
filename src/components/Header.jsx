import ThemeToggle from './ThemeToggle';
import ProjectSwitcher from './ProjectSwitcher';
import Avatar from './Avatar';
import {
  LayoutDashboard,
  CalendarDays,
  BarChart3,
  PenTool,
  BookOpen,
  LogOut,
  User,
  Lock,
  Users,
  UserCheck,
  Archive,
  Layers,
  X,
  AlarmClock,

  MessageSquare,
  Bell,
  Volume2,
  VolumeX,
  LifeBuoy,
  Video,
  Gift,
} from 'lucide-react';

export default function Header({
  theme,
  onToggleTheme,
  currentView,
  onViewChange,
  onLogout,
  user,
  profile,
  onProfileClick,
  filterMode,
  onFilterChange,
  onArchiveClick,
  onTeamClick,
  onChatClick,
  onMeetingsClick,
  meetingsCount = 0,
  meetingsEnabled = true,
  onSecretSantaClick,
  onHelpClick,
  chatUnread = 0,
  notificationsEnabled = true,
  notificationsCount = 0,
  onNotificationsClick,
  onToggleNotifications,
  teamCount = 0,
  memberFilter,
  onClearMemberFilter,
  overdueOnly = false,
  onClearOverdue,
  onHome,
  project,
  onProjectsClick,
  layout = 'classic',
  features = {},
}) {
  const displayName = profile?.full_name || user?.email || 'Профиль';

  return (
    <header className="sticky top-0 z-40 border-b border-slate-300/50 bg-white/55 backdrop-blur-2xl backdrop-saturate-150 dark:border-white/10 dark:bg-slate-950/55">
      <div className="header-layout mx-auto max-w-[1800px] px-4 py-2.5 sm:px-6">
        <div className="header-brand">
        {/* Логотип — всегда ведёт на главную */}
        <a
          href="/"
          onClick={(event) => {
            event.preventDefault();
            onHome?.();
          }}
          className="group -mx-1 flex items-center gap-2.5 rounded-2xl px-1 py-0.5 text-left no-underline transition hover:bg-white/40 focus-visible:ring-2 focus-visible:ring-indigo-400 focus-visible:outline-none dark:hover:bg-white/10"
          title="На главную"
          aria-label="Мой Канбан — на главную"
        >
          <span className="relative flex h-10 w-10 items-center justify-center">
            <span className="absolute -inset-1 -z-10 rounded-2xl bg-gradient-to-br from-indigo-500/25 to-sky-400/25 opacity-70 blur-md transition group-hover:opacity-100" />
            <img
              src="/logo-mark.png"
              alt=""
              className="h-10 w-10 object-contain transition-transform group-hover:scale-105"
              style={theme === 'dark' ? { filter: 'brightness(1.35) saturate(1.15)' } : undefined}
            />
          </span>
          <span className="leading-tight">
            <span className="block text-base font-bold tracking-tight">
              <span className="text-gradient">Мой Канбан</span>
            </span>
            <span className="hidden text-[0.65rem] text-slate-500 sm:block dark:text-slate-400">
              задачи · сроки · команда
            </span>
          </span>
        </a>

        {layout === 'classic' && onProjectsClick && features.projects !== false && (
          <ProjectSwitcher project={project} onClick={onProjectsClick} />
        )}
        </div>

        {/* Группа навигации: виды и фильтры могут переноситься вместе */}
        {currentView !== 'home' && (
        <div className="header-nav">
          {/* Вид */}
          <div className="glass-segment">
            <button
              type="button"
              className="glass-segment-btn"
              data-active={currentView === 'board'}
              onClick={() => onViewChange('board')}
            >
              <LayoutDashboard size={15} />
              <span className="hidden sm:inline">Канбан</span>
            </button>
            {features.calendar !== false && (
              <button
                type="button"
                className="glass-segment-btn"
                data-active={currentView === 'calendar'}
                onClick={() => onViewChange('calendar')}
              >
                <CalendarDays size={15} />
                <span className="hidden sm:inline">Календарь</span>
              </button>
            )}
            {features.gantt !== false && (
              <button
                type="button"
                className="glass-segment-btn"
                data-active={currentView === 'gantt'}
                onClick={() => onViewChange('gantt')}
                title="Диаграмма Ганта"
              >
                <BarChart3 size={15} />
                <span className="hidden sm:inline">Гант</span>
              </button>
            )}
            {features.whiteboard !== false && (
              <button
                type="button"
                className="glass-segment-btn"
                data-active={currentView === 'whiteboard'}
                onClick={() => onViewChange('whiteboard')}
                title="Командная доска"
              >
                <PenTool size={15} />
                <span className="hidden sm:inline">Доска</span>
              </button>
            )}
            {features.wiki !== false && (
              <button
                type="button"
                className="glass-segment-btn"
                data-active={currentView === 'wiki'}
                onClick={() => onViewChange('wiki')}
                title="Вики: статьи и документы"
              >
                <BookOpen size={15} />
                <span className="hidden sm:inline">Вики</span>
              </button>
            )}
          </div>

          {/* Фильтр задач */}
          <div className="glass-segment">
            <button
              type="button"
              className="glass-segment-btn"
              data-active={filterMode === 'all'}
              onClick={() => onFilterChange('all')}
              title="Все доступные задачи"
            >
              <Layers size={15} />
              <span className="hidden md:inline">Все</span>
            </button>
            <button
              type="button"
              className="glass-segment-btn"
              data-active={filterMode === 'team'}
              onClick={() => onFilterChange('team')}
              title="Командные задачи"
            >
              <Users size={15} />
              <span className="hidden md:inline">Команда</span>
            </button>
            <button
              type="button"
              className="glass-segment-btn"
              data-active={filterMode === 'personal'}
              onClick={() => onFilterChange('personal')}
              title="Мои личные задачи"
            >
              <Lock size={15} />
              <span className="hidden md:inline">Личное</span>
            </button>
            <button
              type="button"
              className="glass-segment-btn"
              data-active={filterMode === 'mine'}
              onClick={() => onFilterChange('mine')}
              title="Задачи, где я исполнитель или ответственный"
            >
              <UserCheck size={15} />
              <span className="hidden md:inline">Мои</span>
            </button>
          </div>

          {memberFilter && (
            <button
              type="button"
              onClick={onClearMemberFilter}
              className="glass-chip !py-1 !text-[0.7rem] hover:border-indigo-400/60"
              title="Сбросить фильтр по сотруднику"
            >
              <Avatar
                name={memberFilter.full_name}
                color={memberFilter.color}
                src={memberFilter.avatar_url}
                className="h-4 w-4 text-[0.5rem]"
              />
              {memberFilter.full_name || 'Сотрудник'}
              <X size={11} />
            </button>
          )}

          {overdueOnly && (
            <button
              type="button"
              onClick={onClearOverdue}
              className="glass-chip cursor-pointer !border-rose-400/60 !bg-rose-500/10 !py-1 !text-[0.7rem] !text-rose-700 hover:!border-rose-400 dark:!text-rose-200"
              title="Сбросить фильтр просроченных задач"
            >
              <AlarmClock size={11} /> Просроченные <X size={11} />
            </button>
          )}
        </div>
        )}

        <div className="header-actions">
          {features.notifications !== false && (
            <>
              <button
                type="button"
                onClick={onNotificationsClick}
                className="glass-btn relative !px-2.5 !py-1.5"
                title="Уведомления"
                aria-label={`Уведомления${notificationsCount > 0 ? `: ${notificationsCount}` : ''}`}
              >
                <Bell size={17} />
                <span className="hidden min-[1900px]:inline">Уведомления</span>
                {notificationsCount > 0 && (
                  <span className="absolute -top-1 -right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-500 px-1 text-[0.55rem] font-bold text-white shadow">
                    {notificationsCount > 9 ? '9+' : notificationsCount}
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={onToggleNotifications}
                className={`glass-btn !px-2.5 !py-1.5 ${notificationsEnabled ? '' : 'opacity-60'}`}
                title={
                  notificationsEnabled
                    ? 'Звук уведомлений включён'
                    : 'Звук уведомлений выключен — уведомления всё равно считаются'
                }
                aria-pressed={notificationsEnabled}
                aria-label={notificationsEnabled ? 'Выключить звук уведомлений' : 'Включить звук уведомлений'}
              >
                {notificationsEnabled ? <Volume2 size={17} /> : <VolumeX size={17} />}
              </button>
            </>
          )}

          {features.secret_santa !== false && onSecretSantaClick && (
            <button
              type="button"
              onClick={onSecretSantaClick}
              className="glass-btn !px-2.5 !py-1.5"
              title="Тайный Санта"
            >
              <Gift size={17} className="text-rose-500" />
              <span className="hidden xl:inline">Санта</span>
            </button>
          )}

          {meetingsEnabled && features.meetings !== false && (
            <button
              type="button"
              onClick={onMeetingsClick}
              className="glass-btn relative !px-2.5 !py-1.5"
              title="Встречи"
            >
              <Video size={17} />
              <span className="hidden lg:inline">Встречи</span>
              {meetingsCount > 0 && (
                <span className="absolute -top-1 -right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-indigo-500 px-1 text-[0.55rem] font-bold text-white shadow">
                  {meetingsCount > 9 ? '9+' : meetingsCount}
                </span>
              )}
            </button>
          )}

          {features.chat !== false && (
            <button
              type="button"
              onClick={onChatClick}
              className="glass-btn relative !px-2.5 !py-1.5"
              title="Внутренний чат"
            >
              <MessageSquare size={17} />
              <span className="hidden lg:inline">Чат</span>
              {chatUnread > 0 && (
                <span className="absolute -top-1 -right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-500 px-1 text-[0.55rem] font-bold text-white shadow">
                  {chatUnread > 9 ? '9+' : chatUnread}
                </span>
              )}
            </button>
          )}

          <button
            type="button"
            onClick={onTeamClick}
            className="glass-btn !px-2.5 !py-1.5"
            title="Список команды"
          >
            <Users size={17} />
            <span className="hidden lg:inline">Команда</span>
            {teamCount > 0 && (
              <span className="rounded-full bg-indigo-500/15 px-1.5 py-0.5 text-[0.62rem] font-bold text-indigo-700 dark:text-indigo-300">
                {teamCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={onArchiveClick}
            className="glass-btn !px-2.5 !py-1.5"
            title="Архив удалённых задач"
          >
            <Archive size={17} />
            <span className="hidden lg:inline">Архив</span>
          </button>

          <button
            type="button"
            onClick={onHelpClick}
            className="glass-btn !px-2.5 !py-1.5"
            title="Помощь: инструкция, новинки, идеи, поддержка"
            aria-label="Помощь"
          >
            <LifeBuoy size={17} />
          </button>

          <button
            type="button"
            onClick={onProfileClick}
            className="glass-btn !rounded-full !py-1 !pr-3 !pl-1"
            title="Мой профиль"
          >
            {profile?.full_name ? (
              <Avatar
                name={profile.full_name}
                color={profile.color}
                src={profile.avatar_url}
                className="h-7 w-7 text-[0.65rem]"
              />
            ) : (
              <span
                className="flex h-7 w-7 items-center justify-center rounded-full text-[0.65rem] font-bold text-white"
                style={{ backgroundColor: profile?.color || '#6366f1' }}
              >
                <User size={14} />
              </span>
            )}
            <span className="hidden max-w-[140px] truncate text-xs sm:block">{displayName}</span>
          </button>

          <ThemeToggle theme={theme} onToggle={onToggleTheme} />

          <button
            type="button"
            onClick={onLogout}
            className="glass-btn !rounded-full !p-2 hover:!border-rose-400/60 hover:!text-rose-500"
            title="Выйти"
          >
            <LogOut size={17} />
          </button>
        </div>
      </div>
    </header>
  );
}
