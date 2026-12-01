import { useEffect, useMemo, useState } from 'react';
import MobileHeader from './MobileHeader';
import MobileTabBar from './MobileTabBar';
import MobileBoard from './MobileBoard';
import MobileMoreSheet from './MobileMoreSheet';
import CalendarView from '../CalendarView';
import TaskDetailModal from '../TaskDetailModal';
import TeamModal from '../TeamModal';
import ChatView from '../ChatView';

const MEMBERS = [
  { id: 'u1', full_name: 'Владимир Соколов', color: '#6366f1' },
  { id: 'u2', full_name: 'Анна Морозова', color: '#ec4899' },
  { id: 'u3', full_name: 'Игорь Лебедев', color: '#0ea5e9' },
];

const DEMO_NOW = Date.now();

const at = (days, hour = 18) => {
  const date = new Date();
  date.setDate(date.getDate() + days);
  date.setHours(hour, 0, 0, 0);
  return date.toISOString();
};

const TASKS = [
  {
    id: 't1',
    title: 'Подготовить мобильную версию доски',
    description: 'Одна колонка на экран, свайп между этапами, крупные карточки.',
    column_id: 'c1',
    created_by: 'u1',
    assignee_id: 'u1',
    due_at: at(0, 18),
    priority: 3,
    progress_percent: 35,
    links: [{ id: 'l1', title: 'Макет', url: 'https://example.com' }],
    files: [],
  },
  {
    id: 't2',
    title: 'Проверить свайп между этапами на Android',
    column_id: 'c1',
    created_by: 'u1',
    assignee_id: 'u2',
    due_at: at(1, 12),
    priority: 2,
    progress_percent: 0,
    links: [],
    files: [],
  },
  {
    id: 't3',
    title: 'Добавить поиск по задачам и номерам',
    column_id: 'c1',
    created_by: 'u3',
    assignee_id: 'u3',
    due_at: at(4, 16),
    priority: 1,
    progress_percent: 10,
    links: [],
    files: [],
  },
  {
    id: 't4',
    title: 'Карточка задачи на весь экран',
    column_id: 'c2',
    created_by: 'u1',
    assignee_id: 'u1',
    due_at: at(0, 20),
    priority: 3,
    progress_percent: 70,
    links: [],
    files: [],
  },
  {
    id: 't5',
    title: 'Нижняя навигация и «Ещё»',
    column_id: 'c2',
    created_by: 'u2',
    assignee_id: 'u2',
    due_at: at(2, 19),
    priority: 2,
    progress_percent: 45,
    links: [],
    files: [],
  },
  {
    id: 't6',
    title: 'Проверка длинных названий задач',
    column_id: 'c3',
    created_by: 'u3',
    assignee_id: 'u3',
    due_at: at(-1, 15),
    priority: 2,
    progress_percent: 100,
    links: [],
    files: [],
  },
  {
    id: 't7',
    title: 'Собрать первый APK',
    column_id: 'c4',
    created_by: 'u1',
    assignee_id: 'u1',
    due_at: at(3, 18),
    priority: 1,
    progress_percent: 0,
    links: [],
    files: [],
  },
];

const COLUMNS = [
  { id: 'c1', title: 'Сделать', responsible_id: 'u1' },
  { id: 'c2', title: 'В работе', responsible_id: 'u2' },
  { id: 'c3', title: 'На тестировании', responsible_id: 'u3' },
  { id: 'c4', title: 'Готово', responsible_id: 'u1' },
];

const MEETINGS = [
  {
    id: 'm1',
    title: 'Демо мобильного приложения',
    status: 'scheduled',
    organizer_id: 'u1',
    start_at: at(0, 15),
    end_at: at(0, 16),
  },
];

const TEAM_MEMBERS = [
  { id: 'u1', full_name: 'Щербаков Владимир Валерьевич', role: 'admin', color: '#4f46e5', work_email: 'mr.klive@yandex.ru', telegram: '@klive' },
  { id: 'u2', full_name: 'Катерина', role: 'member', color: '#166534' },
  { id: 'u3', full_name: 'Костюк Андрей', role: 'member', color: '#2563eb' },
  { id: 'u4', full_name: 'Новый пользователь', role: 'admin', color: '#2563eb', work_email: 'igor.pelin@yandex.ru' },
  { id: 'u5', full_name: 'Филиппова Полина Сергеевна', role: 'member', color: '#2563eb' },
  { id: 'u6', full_name: 'Щербаков Владимир Валерьевич', role: 'member', color: '#a3a300', telegram: '@vladimir', work_email: 'mr.klive@yandex.ru' },
];

const CHAT_DIALOGS = [
  { conversation_id: 'team', is_team: true, member_count: 9, last_message: 'Обсуждаем релиз', last_message_at: new Date().toISOString(), unread: 0 },
  { conversation_id: 'p1', peer_id: 'u2', peer_name: 'Катерина', peer_color: '#166534', last_message: 'Привет! Посмотри задачу', last_message_at: new Date().toISOString(), unread: 2 },
  { conversation_id: 'p2', peer_id: 'u3', peer_name: 'Костюк Андрей', peer_color: '#2563eb', last_message: 'Готово', last_message_at: new Date(Date.now() - 86400000).toISOString(), unread: 0 },
];

export default function MobilePreview() {
  const params = useMemo(() => new URLSearchParams(window.location.search), []);
  const [screen, setScreen] = useState(params.get('screen') || 'board');
  const [isMoreOpen, setIsMoreOpen] = useState(params.get('more') === '1');
  const [theme, setTheme] = useState(params.get('theme') === 'dark' ? 'dark' : 'light');
  const [task, setTask] = useState(params.get('task') === '1' ? TASKS[0] : null);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    document.documentElement.dataset.previewTheme = theme;
  }, [theme]);

  const numberById = useMemo(() => new Map(TASKS.map((task, index) => [task.id, 112 + index])), []);
  const authorById = useMemo(() => new Map(MEMBERS.map((member) => [member.id, member])), []);
  const columns = useMemo(
    () =>
      COLUMNS.map((column) => ({
        ...column,
        tasks: TASKS.filter((task) => task.column_id === column.id),
      })),
    [],
  );

  const stats = useMemo(
    () => ({
      total: TASKS.length,
      overdue: TASKS.filter((task) => {
        const due = new Date(task.due_at).getTime();
        return due < DEMO_NOW && task.column_id !== 'c4';
      }).length,
      personal: 0,
    }),
    [],
  );

  if (params.get('ui') === 'team') {
    return (
      <TeamModal
        isOpen
        onClose={() => {}}
        members={TEAM_MEMBERS}
        currentUserId="u1"
        currentRole="admin"
        canManageMembers
        taskCountByUser={new Map([['u1', 20], ['u2', 4], ['u3', 7]])}
        features={{ analytics: true }}
        projects={[]}
        onSelectMember={() => {}}
        onOpenChat={() => {}}
        onRoleChange={() => {}}
        onFeatureChange={() => {}}
      />
    );
  }

  if (params.get('ui') === 'chat') {
    const active = params.get('active') === 'team' ? 'team' : null;
    return (
      <ChatView
        dialogs={CHAT_DIALOGS}
        activeId={active}
        messages={
          active
            ? [
                {
                  id: 'm1',
                  body: 'Коллеги, привет! Напоминаю про релиз в пятницу.',
                  author_id: 'u2',
                  created_at: new Date().toISOString(),
                },
                {
                  id: 'm2',
                  body: 'Принято, задачи в работе.',
                  author_id: 'u1',
                  created_at: new Date().toISOString(),
                },
              ]
            : []
        }
        candidates={TEAM_MEMBERS.filter((member) => member.id !== 'u1')}
        profilesById={new Map(TEAM_MEMBERS.map((member) => [member.id, member]))}
        currentUserId="u1"
        onSelect={() => {}}
        onClose={() => {}}
        onBack={() => {}}
        onSend={() => {}}
        onSendFiles={() => {}}
        onStartDialog={() => {}}
        onOpenProfile={() => {}}
        onOpenTask={() => {}}
      />
    );
  }

  return (
    <div className="app-bg mobile-shell mobile-preview">
      <MobileHeader
        project={{ name: 'Мой Канбан' }}
        profile={MEMBERS[0]}
        user={{ email: 'vladimir@example.com' }}
        notificationsCount={3}
        onProjectsClick={() => {}}
        onNotificationsClick={() => {}}
        onProfileClick={() => {}}
      />

      <main className={`mobile-main ${screen === 'board' ? 'mobile-main-fixed' : 'mobile-main-scroll'}`}>
        {screen === 'board' && (
          <MobileBoard
            columns={columns}
            numberById={numberById}
            authorById={authorById}
            taskFeatures={{ planning: true, checklist: true }}
            stats={stats}
            filterMode="all"
            onFilterChange={() => {}}
            onToggleOverdue={() => {}}
            onOpenTask={setTask}
            onNewTask={() => {}}
            onRefresh={async () => {}}
          />
        )}

        {screen === 'calendar' && (
          <CalendarView
            tasks={TASKS}
            meetings={MEETINGS}
            numberById={numberById}
            onTaskClick={() => {}}
            onMeetingClick={() => {}}
            onSlotSelect={() => {}}
            onTaskDateChange={async () => true}
            onMeetingDateChange={async () => true}
            currentUserId="u1"
            compact
          />
        )}

        {screen !== 'board' && screen !== 'calendar' && (
          <div className="mobile-empty">
            <p className="mobile-empty-title">Демо-экран</p>
            <p className="mobile-empty-text">В приложении раздел открывается на весь экран.</p>
            <button type="button" className="mobile-demo-back" onClick={() => setScreen('board')}>
              Вернуться на доску
            </button>
          </div>
        )}
      </main>

      <MobileTabBar
        active={screen === 'board' || screen === 'calendar' ? screen : 'more'}
        chatUnread={2}
        onTab={(tab) => {
          if (tab === 'more') {
            setIsMoreOpen(true);
            return;
          }
          setScreen(tab);
        }}
      />

      <MobileMoreSheet
        open={isMoreOpen}
        onClose={() => setIsMoreOpen(false)}
        features={{}}
        theme={theme}
        onToggleTheme={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
        notificationsCount={3}
        onProjects={() => {}}
        onMeetings={() => {}}
        onArchive={() => {}}
        onNotifications={() => {}}
        onTeam={() => {}}
        onHelp={() => {}}
        onSecretSanta={() => {}}
        onGantt={() => {}}
        onWhiteboard={() => {}}
        onProfile={() => {}}
        onLogout={() => {}}
        onRefresh={() => {}}
      />

      {task && (
        <TaskDetailModal
          isOpen
          onClose={() => setTask(null)}
          task={task}
          number={numberById.get(task.id)}
          onSaveTask={async () => setTask(null)}
          onDeleteTask={() => setTask(null)}
          allProfiles={MEMBERS}
          allowedFields={new Set([
            'title',
            'description',
            'due_at',
            'start_at',
            'assignee_id',
            'priority',
            'links',
            'files',
            'column_id',
            'story_points',
            'progress_percent',
            'is_milestone',
            'milestone_date',
            'effort_hours',
            'actual_hours',
            'sprint_id',
            'recurrence_freq',
            'recurrence_until',
          ])}
          currentUserId="u1"
          columns={COLUMNS}
          taskFeatures={{ planning: true, checklist: true, milestones: true, effort: true }}
          checklistItems={[
            { id: 'cl1', text: 'Собрать макет', is_done: true, position: 0 },
            { id: 'cl2', text: 'Проверить на Android', is_done: false, position: 1 },
          ]}
        />
      )}

      <p className="mobile-preview-note">
        Демо интерфейса · <a href="/">открыть приложение</a>
      </p>
    </div>
  );
}
