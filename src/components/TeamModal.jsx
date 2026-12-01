import { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { X, Users, Search, Send, ChevronRight, Mail, ShieldCheck, ListChecks, MessageSquare, Plug, BarChart3, ToggleLeft } from 'lucide-react';
import { roleLabel } from '../lib/priority';
import { telegramUrl } from '../lib/telegram';
import AccessModal from './AccessModal';
import IntegrationsPanel from './IntegrationsPanel';
import AnalyticsPanel from './AnalyticsPanel';
import PollsModal from './PollsModal';
import FeatureFlagsPanel from './FeatureFlagsPanel';
import PersonalFeaturesPanel from './PersonalFeaturesPanel';
import Avatar from './Avatar';

export default function TeamModal({
  isOpen,
  onClose,
  members = [],
  currentUserId,
  taskCountByUser,
  onSelectMember,
  onOpenChat,
  currentRole = 'member',
  canManageMembers = false,
  onRoleChange,
  roleSaving = false,
  roles = [],
  onRolesChange,
  tasks = [],
  archivedTasks = [],
  statusEvents = [],
  columns = [],
  projects = [],
  currentProjectId = null,
  features = {},
  featureAvailability = {},
  personalFeatures = {},
  onPersonalFeatureChange,
  onFeatureChange,
}) {
  const [query, setQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState('all');
  const [tab, setTab] = useState('members');
  const isProjectOwner = projects.some((project) => project.owner_id === currentUserId);
  const canAnalytics =
    (['admin', 'manager', 'deputy'].includes(currentRole) || isProjectOwner) &&
    features.analytics !== false;

  const matchesRole = (member) => {
    const hidden = Boolean(member.deleted_at) || member.is_active === false;
    if (hidden) return roleFilter === 'deleted';
    if (roleFilter === 'deleted') return false;
    if (roleFilter === 'admin') return member.role === 'admin';
    if (roleFilter === 'lead') return member.role === 'manager' || member.role === 'deputy';
    if (roleFilter === 'member') return !member.role || member.role === 'member';
    if (roleFilter.startsWith('custom:')) {
      return member.role === roleFilter.slice('custom:'.length);
    }
    return true;
  };

  const roleFilterOptions = [
    { key: 'all', label: 'Все' },
    { key: 'admin', label: 'Админы' },
    { key: 'lead', label: 'Руководители' },
    { key: 'member', label: 'Сотрудники' },
    ...(canManageMembers ? [{ key: 'deleted', label: 'Удалённые' }] : []),
    ...roles
      .filter((role) => !role.is_system)
      .map((role) => ({ key: `custom:${role.key}`, label: role.name })),
  ];

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const sorted = [...members].sort((a, b) => {
      const activeDelta = Number(b.is_active !== false) - Number(a.is_active !== false);
      if (activeDelta !== 0) return activeDelta;
      return (a.full_name || '').localeCompare(b.full_name || '', 'ru');
    });
    const byRole = sorted.filter(matchesRole);
    if (!q) return byRole;
    return byRole.filter((member) =>
      [member.full_name, member.work_email, member.position_title, member.telegram, member.role]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(q)),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [members, query, roleFilter]);

  if (!isOpen) return null;

  const activeMembers = members.filter((member) => !member.deleted_at && member.is_active !== false);
  const activeCount = activeMembers.length;
  const deletedCount = members.filter((member) => member.deleted_at || member.is_active === false).length;

  return createPortal(
    <div
      className="modal-overlay"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className={`modal-panel glass-panel flex max-h-[88vh] w-full flex-col overflow-hidden rounded-3xl ${tab === 'analytics' ? 'max-w-6xl' : 'max-w-5xl'}`}>
        <div className="flex items-start justify-between gap-4 border-b border-slate-300/50 px-4 py-4 sm:px-6 dark:border-white/10">
          <div>
            <h2 className="flex items-center gap-2 text-lg font-bold text-slate-900 dark:text-white">
              <Users size={20} className="text-indigo-500 dark:text-indigo-300" />
              Команда
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              {tab === 'access'
                ? 'Роли, приглашения и матрица прав'
                : tab === 'integrations'
                  ? 'API-токены и обмен задачами с внешними системами'
                  : tab === 'analytics'
                    ? 'Сроки, статусы и нагрузка по сотрудникам за период'
                  : tab === 'polls'
                    ? 'Опросы и голосования команды'
                    : `${activeCount} из ${members.length} активны${deletedCount ? ` · ${deletedCount} удалено` : ''} · нажмите на сотрудника, чтобы открыть профиль`}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl p-1.5 text-slate-500 transition hover:bg-white/60 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-white/10 dark:hover:text-white"
            title="Закрыть"
          >
            <X size={20} />
          </button>
        </div>

        <div className="team-tabs-bar flex flex-wrap items-center gap-2 px-4 pt-4 sm:px-6">
          <div className="glass-segment team-tabs">
            <button
              type="button"
              className="glass-segment-btn team-tab-btn"
              data-active={tab === 'members'}
              onClick={() => setTab('members')}
            >
              <Users size={14} />
              Сотрудники
            </button>
            {canAnalytics && (
              <button
                type="button"
                className="glass-segment-btn team-tab-btn"
                data-active={tab === 'analytics'}
                onClick={() => setTab('analytics')}
              >
                <BarChart3 size={14} />
                Аналитика
              </button>
            )}
            {features.polls !== false && (
              <button
                type="button"
                className="glass-segment-btn team-tab-btn"
                data-active={tab === 'polls'}
                onClick={() => setTab('polls')}
              >
                <BarChart3 size={14} />
                Опросы
              </button>
            )}
            <button
              type="button"
              className="glass-segment-btn team-tab-btn"
              data-active={tab === 'access'}
              onClick={() => setTab('access')}
            >
              <ShieldCheck size={14} />
              Доступ и права
            </button>
            <button
              type="button"
              className="glass-segment-btn team-tab-btn"
              data-active={tab === 'my-features'}
              onClick={() => setTab('my-features')}
            >
              <ToggleLeft size={14} />
              Мои функции
            </button>
            {currentRole === 'admin' && (
              <button
                type="button"
                className="glass-segment-btn team-tab-btn"
                data-active={tab === 'features'}
                onClick={() => setTab('features')}
              >
                <ToggleLeft size={14} />
                Функции
              </button>
            )}
            {currentRole === 'admin' && (
              <button
                type="button"
                className="glass-segment-btn team-tab-btn"
                data-active={tab === 'integrations'}
                onClick={() => setTab('integrations')}
              >
                <Plug size={14} />
                Интеграции
              </button>
            )}
          </div>
        </div>

        {tab === 'members' && (
          <>
        <div className="team-filters-bar flex flex-wrap items-center gap-2 px-4 pt-4 sm:px-6">
          <div className="relative min-w-[180px] flex-1">
            <Search size={15} className="absolute top-1/2 left-3 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Поиск по имени, почте, Telegram…"
              className="glass-input !pl-9"
            />
          </div>

          <div className="glass-segment team-filters">
            {roleFilterOptions.map((item) => (
              <button
                key={item.key}
                type="button"
                className="glass-segment-btn team-filter-btn !px-2 !text-[0.7rem]"
                data-active={roleFilter === item.key}
                onClick={() => setRoleFilter(item.key)}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>

        <div className="scrollbar-slim flex-1 overflow-y-auto px-4 py-4 sm:px-6">
          {filtered.length === 0 ? (
            <div className="py-14 text-center text-sm text-slate-500 dark:text-slate-400">
              <Users size={28} className="mx-auto mb-2 opacity-40" />
              Сотрудники не найдены
            </div>
          ) : (
            <ul className="grid min-w-0 gap-2.5 sm:grid-cols-2">
              {filtered.map((member) => {
                const isSelf = member.id === currentUserId;
                const tg = telegramUrl(member.telegram);
                const tasksCount = taskCountByUser?.get(member.id) ?? 0;

                return (
                  <li key={member.id} className="relative min-w-0">
                    <div
                      role="button"
                      tabIndex={0}
                      onClick={() => onSelectMember(member)}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter' || event.key === ' ') {
                          event.preventDefault();
                          onSelectMember(member);
                        }
                      }}
                      className="glass-card group flex h-full min-w-0 cursor-pointer items-center gap-3 rounded-2xl p-3 pr-20"
                    >
                      <Avatar
                        name={member.full_name}
                        color={member.color}
                        src={member.avatar_url}
                        shape="rounded-2xl"
                        className="h-11 w-11 text-xs avatar-ring"
                      />

                      <div className="min-w-0 flex-1">
                        <p className="flex items-center gap-1.5 truncate text-sm font-semibold text-slate-800 dark:text-slate-100">
                          {member.full_name || 'Без имени'}
                          {isSelf && (
                            <span className="rounded-full bg-indigo-500/15 px-1.5 py-0.5 text-[0.55rem] font-bold tracking-wide text-indigo-700 uppercase dark:text-indigo-300">
                              это вы
                            </span>
                          )}
                          {member.deleted_at ? (
                            <span className="rounded-full bg-rose-500/15 px-1.5 py-0.5 text-[0.55rem] font-bold tracking-wide text-rose-700 uppercase dark:text-rose-300">
                              удалён
                            </span>
                          ) : member.is_active === false && (
                            <span className="rounded-full bg-slate-500/15 px-1.5 py-0.5 text-[0.55rem] font-bold tracking-wide text-slate-600 uppercase dark:text-slate-300">
                              неактивен
                            </span>
                          )}
                        </p>

                        <p className="flex items-center gap-2 truncate text-[0.7rem] text-slate-500 dark:text-slate-400">
                          <ShieldCheck size={11} className="shrink-0" />
                          {roleLabel(member.role)}
                          {member.position_title ? ` · ${member.position_title}` : ''}
                        </p>
                        {member.deleted_at && (
                          <p className="truncate text-[0.62rem] text-rose-600 dark:text-rose-300">
                            Причина: {member.deleted_reason || 'не указана'}
                          </p>
                        )}

                        <div className="mt-1 flex flex-wrap items-center gap-1.5">
                          {tasksCount > 0 && (
                            <span className="glass-chip !text-[0.62rem]">
                              <ListChecks size={10} /> {tasksCount}
                            </span>
                          )}
                          {tg && (
                            <a
                              href={tg}
                              target="_blank"
                              rel="noopener noreferrer"
                              onClick={(event) => event.stopPropagation()}
                              className="flex items-center gap-1 rounded-full border border-sky-400/50 bg-sky-500/15 px-2 py-0.5 text-[0.62rem] font-medium text-sky-700 transition hover:bg-sky-500/25 dark:text-sky-300"
                              title={`Написать в Telegram ${member.telegram}`}
                            >
                              <Send size={10} /> Telegram
                            </a>
                          )}
                          {member.work_email && (
                            <span className="flex min-w-0 max-w-full items-center gap-1 text-[0.62rem] text-slate-500 dark:text-slate-400">
                              <Mail size={10} className="shrink-0" />
                              <span className="truncate">{member.work_email}</span>
                            </span>
                          )}
                        </div>
                      </div>

                    </div>

                    <div className="absolute top-1/2 right-2 flex -translate-y-1/2 items-center gap-1">
                      {!isSelf && (
                        <button
                          type="button"
                          onClick={() => onOpenChat?.(member)}
                          className="rounded-xl p-2 text-slate-400 transition hover:bg-indigo-500/15 hover:text-indigo-600 dark:hover:text-indigo-300"
                          title={`Написать в чат: ${member.full_name || 'сотрудник'}`}
                          aria-label={`Написать в чат: ${member.full_name || 'сотрудник'}`}
                        >
                          <MessageSquare size={16} />
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => onSelectMember(member)}
                        className="rounded-xl p-2 text-slate-400 transition hover:bg-white/50 hover:text-indigo-500 dark:hover:bg-white/5"
                        title={`Открыть профиль: ${member.full_name || 'сотрудник'}`}
                        aria-label={`Открыть профиль: ${member.full_name || 'сотрудник'}`}
                      >
                        <ChevronRight size={16} />
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
          </>
        )}

        {tab === 'my-features' && (
          <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
            <PersonalFeaturesPanel
              featureAvailability={featureAvailability}
              personalFeatures={personalFeatures}
              currentRole={currentRole}
              onToggle={onPersonalFeatureChange}
            />
          </div>
        )}

        {tab === 'features' && currentRole === 'admin' && (
          <div className="flex min-h-0 flex-1 flex-col">
            <FeatureFlagsPanel onChanged={onFeatureChange} />
          </div>
        )}

        {tab === 'integrations' && currentRole === 'admin' && (
          <div className="flex min-h-0 flex-1 flex-col">
            <IntegrationsPanel />
          </div>
        )}

        {tab === 'analytics' && canAnalytics && (
          <div className="flex min-h-0 flex-1 flex-col">
            <AnalyticsPanel
              tasks={tasks}
              archivedTasks={archivedTasks}
              statusEvents={statusEvents}
              columns={columns}
              members={activeMembers}
              projects={projects}
              currentProjectId={currentProjectId}
            />
          </div>
        )}

        {tab === 'polls' && features.polls !== false && (
          <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
            <PollsModal
              isOpen
              embedded
              onClose={onClose}
              currentUserId={currentUserId}
              currentRole={currentRole}
              members={activeMembers}
            />
          </div>
        )}

        {tab === 'access' && (
          <div className="flex min-h-0 flex-1 flex-col">
            <AccessModal
              embedded
              isOpen
              onClose={onClose}
              members={members}
              currentUserId={currentUserId}
              currentRole={currentRole}
              onRoleChange={onRoleChange}
              roleSaving={roleSaving}
              roles={roles}
              onRolesChange={onRolesChange}
            />
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}

