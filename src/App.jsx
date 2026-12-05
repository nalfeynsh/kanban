import { useCallback, useEffect, useMemo, useRef, useState, lazy, Suspense } from 'react';
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  pointerWithin,
  useSensor,
  useSensors,
} from '@dnd-kit/core';
import { AlertTriangle, X, ListChecks, AlarmClock, UserRound, UserCheck, Loader2, LayoutGrid, CheckSquare, ArrowLeft, WifiOff } from 'lucide-react';

import Header from './components/Header';
import ProjectSwitcher from './components/ProjectSwitcher';
import Column from './components/Column';
import GanttSprintsModal from './components/GanttSprintsModal';
import GanttScrumModal from './components/GanttScrumModal';
import GanttCalendarModal from './components/GanttCalendarModal';
import ProjectsModal from './components/ProjectsModal';
import ProjectCreateWizard from './components/ProjectCreateWizard';
import TaskDetailModal from './components/TaskDetailModal';
import LoginPage from './components/LoginPage';
import ResetPasswordPage from './components/ResetPasswordPage';
import ProfileModal from './components/ProfileModal';
import WelcomePasswordModal from './components/WelcomePasswordModal';
import ErrorBoundary from './components/ErrorBoundary';
import ArchiveModal from './components/ArchiveModal';
import TeamModal from './components/TeamModal';
import StartPage from './components/StartPage';
import ProjectWorkflowModal from './components/ProjectWorkflowModal';
import MemberProfileModal from './components/MemberProfileModal';
import PollsModal from './components/PollsModal';
import AdminPasswordResetModal from './components/AdminPasswordResetModal';
import BulkActions from './components/BulkActions';
import ChatModal from './components/ChatModal';
import HelpModal from './components/HelpModal';
import Toasts from './components/Toasts';
import NotificationsModal from './components/NotificationsModal';
import MeetingModal from './components/MeetingModal';
import MeetingsModal from './components/MeetingsModal';
import MeetingDetailsModal from './components/MeetingDetailsModal';
import MeetingChatModal from './components/MeetingChatModal';
import CalendarFeedModal from './components/CalendarFeedModal';
import MeetingRoomPage from './components/MeetingRoomPage';
import GuestMeetingPage from './components/GuestMeetingPage';
import VkAuthPage from './components/VkAuthPage';
import MobilePrototype from './components/MobilePrototype';
import MobileHeader from './components/mobile/MobileHeader';
import MobileTabBar from './components/mobile/MobileTabBar';
import MobileBoard from './components/mobile/MobileBoard';
import MobileMoreSheet from './components/mobile/MobileMoreSheet';
import { applyNativeTheme, hideSplash, initNativeChrome, isNativeApp } from './lib/native';
import { handleMobileBack, setMobileBackFallback } from './lib/mobileBack';
import { FORCED_NATIVE, openExternal } from './lib/appConfig';
import {
  playChime,
  requestNotifications,
  showSystemNotification,
  unlockAudio,
} from './lib/notifications';
import { TaskCardView } from './components/TaskCard';
import { supabase } from './supabaseClient';
import { collectFields, mergeFields, pickFields, profileFields, supports, taskFields } from './lib/schema';
import { buildTaskQuote, stripTaskMarker } from './lib/quote';
import {
  fetchProjects,
  PROJECT_STORAGE_KEY,
  LAST_PROJECT_STORAGE_PREFIX,
  MAIN_PROJECT_ID,
  fetchProjectNotices,
  markProjectNoticeRead,
  softDeleteProject,
  restoreProject,
} from './lib/projects';
import { DEFAULT_FEATURES, fetchFeatureFlags, readPersonalFeatures, rowsToFeatures, writePersonalFeature } from './lib/features';
import { fetchSecretSantaGames } from './features/secret-santa/api';
import { STATUS_LABELS as SANTA_STATUS_LABELS } from './features/secret-santa/utils';
import {
  createNotification,
  fetchNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from './lib/notificationCenter';
import { readOAuthError, explainOAuthError, cleanOAuthUrl } from './lib/oauth';
import { canSeeTask, matchesMode } from './lib/access';
import { byPosition, isTaskOverdue } from './lib/format';
import { moveColumn } from './lib/columns';
import { normalizePriority } from './lib/priority';
import { registerRoleDefinitions, can } from './lib/permissions';
import { clearLocalTelegram, getLocalTelegram, setLocalTelegram } from './lib/localProfile';
import { applyTaskUpdates, planTaskMove } from './lib/dnd';

const SecretSantaModal = lazy(() => import('./features/secret-santa/SecretSantaModal'));
const CalendarView = lazy(() => import('./components/CalendarView'));
const GanttView = lazy(() => import('./components/GanttView'));
const WhiteboardView = lazy(() => import('./features/whiteboard/WhiteboardView'));
const WikiView = lazy(() => import('./features/wiki/WikiView'));
const WikiPublicPage = lazy(() => import('./features/wiki/WikiPublicPage'));
const MobilePreview = lazy(() => import('./components/mobile/MobilePreview'));

const ViewFallback = () => (
  <div className="flex min-h-[40vh] items-center justify-center gap-2 text-sm text-slate-500 dark:text-slate-400">
    <Loader2 size={20} className="animate-spin" /> Загрузка…
  </div>
);


/** Приводим задачу к безопасному виду (старые записи могут иметь null) */
function sanitizeTask(task) {
  if (!task) return task;
  return {
    ...task,
    links: Array.isArray(task.links) ? task.links : [],
    files: Array.isArray(task.files) ? task.files : [],
    position: Number.isFinite(Number(task.position)) ? Number(task.position) : 0,
    is_private: task.is_private === true,
  };
}

function initialsOf(name) {
  if (!name) return '?';
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join('');
}

export default function App() {
  const [session, setSession] = useState(null);
  const [profile, setProfile] = useState(null);
  const [columns, setColumns] = useState([]);
  const [draggedColumnId, setDraggedColumnId] = useState(null);
  const [columnDragOverId, setColumnDragOverId] = useState(null);
  const [tasks, setTasks] = useState([]);
  const [archivedTasks, setArchivedTasks] = useState([]);
  const [statusEvents, setStatusEvents] = useState([]);
  const [ganttSprints, setGanttSprints] = useState([]);
  const [taskDependencies, setTaskDependencies] = useState([]);
  const [ganttBaselines, setGanttBaselines] = useState([]);
  const [ganttBaselineTasks, setGanttBaselineTasks] = useState([]);
  const [activeBaselineId, setActiveBaselineId] = useState(null);
  const [checklistByTask, setChecklistByTask] = useState({});
  const [taskRelations, setTaskRelations] = useState([]);
  const [projectCalendar, setProjectCalendar] = useState(null);
  const [memberHoursByUser, setMemberHoursByUser] = useState({});
  const [allProfiles, setAllProfiles] = useState([]);
  const [projects, setProjects] = useState([]);
  const [projectRoleMap, setProjectRoleMap] = useState({});
  const [trashedProjects, setTrashedProjects] = useState([]);
  const [projectNotices, setProjectNotices] = useState([]);
  const [currentProjectId, setCurrentProjectId] = useState(null);
  const [isProjectsOpen, setIsProjectsOpen] = useState(false);
  const [isCreateProjectOpen, setIsCreateProjectOpen] = useState(false);
  const [isSecretSantaOpen, setIsSecretSantaOpen] = useState(false);
  const [secretSantaGameId, setSecretSantaGameId] = useState(null);
  const [santaCalendarGames, setSantaCalendarGames] = useState([]);
  const [workflowProject, setWorkflowProject] = useState(null);
  const [features, setFeatures] = useState(DEFAULT_FEATURES);
  const [personalFeatureVersion, setPersonalFeatureVersion] = useState(0);
  const [loading, setLoading] = useState(true);
  const [projectsReady, setProjectsReady] = useState(false);
  const [banner, setBanner] = useState('');
  const [permissionRequested, setPermissionRequested] = useState(false);
  const [oauthNotice, setOauthNotice] = useState(() => {
    const error = readOAuthError();
    if (!error) return '';
    const info = explainOAuthError(error);
    return `${info?.title || 'Вход не завершён'}. ${info?.text || error.description || error.code}`;
  });

  const [selectedTask, setSelectedTask] = useState(null);
  const [draftKey, setDraftKey] = useState(0);
  const [selectedMember, setSelectedMember] = useState(null);
  const [passwordResetInfo, setPasswordResetInfo] = useState(null);
  const [isProfileOpen, setIsProfileOpen] = useState(false);
  const [passwordRecovery, setPasswordRecovery] = useState(() => {
    const hash = window.location.hash || '';
    const query = new URLSearchParams(window.location.search);
    return hash.includes('type=recovery') || query.get('type') === 'recovery';
  });
  const [welcomePasswordOpen, setWelcomePasswordOpen] = useState(() => (
    new URLSearchParams(window.location.search).get('welcome') === '1'
  ));
  const [isArchiveOpen, setIsArchiveOpen] = useState(false);
  const [isTeamOpen, setIsTeamOpen] = useState(false);
  const [isHelpOpen, setIsHelpOpen] = useState(false);
  const [isChatOpen, setIsChatOpen] = useState(false);
  const [isMeetingsOpen, setIsMeetingsOpen] = useState(false);
  const [isPollsOpen, setIsPollsOpen] = useState(false);
  const [pollInitialId, setPollInitialId] = useState(null);
  const [isGanttSprintsOpen, setIsGanttSprintsOpen] = useState(false);
  const [isGanttScrumOpen, setIsGanttScrumOpen] = useState(false);
  const [isGanttCalendarOpen, setIsGanttCalendarOpen] = useState(false);
  const [isMeetingModalOpen, setIsMeetingModalOpen] = useState(false);
  const [selectedMeeting, setSelectedMeeting] = useState(null);
  const [editingMeeting, setEditingMeeting] = useState(null);
  const [meetingChat, setMeetingChat] = useState(null);
  const [calendarFeedToken, setCalendarFeedToken] = useState('');
  const [isCalendarFeedOpen, setIsCalendarFeedOpen] = useState(false);
  const [meetings, setMeetings] = useState([]);
  const [meetingParticipants, setMeetingParticipants] = useState([]);
  const [meetingAttendance, setMeetingAttendance] = useState([]);
  const [meetingRecordings, setMeetingRecordings] = useState([]);
  const [meetingsSupported, setMeetingsSupported] = useState(true);
  const [chatPeerId, setChatPeerId] = useState(null);
  const [chatConversationId, setChatConversationId] = useState(null);
  const [chatDraft, setChatDraft] = useState('');
  const [activeChatId, setActiveChatId] = useState(null);
  const [chatUnread, setChatUnread] = useState(0);
  const [toasts, setToasts] = useState([]);
  const [notifications, setNotifications] = useState([]);
  const [isNotificationsOpen, setIsNotificationsOpen] = useState(false);
  const [notificationsEnabled, setNotificationsEnabled] = useState(() => {
    try {
      return localStorage.getItem('kanban.notifications') !== 'off';
    } catch {
      return true;
    }
  });
  const [roleSaving, setRoleSaving] = useState(false);
  const [roles, setRoles] = useState([]);

  const [currentView, setCurrentView] = useState(() => {
    const hash = window.location.hash;
    if (hash.startsWith('#wiki-public')) return 'home';
    if (hash.startsWith('#wiki')) return 'wiki';
    return hash.startsWith('#whiteboard') ? 'whiteboard' : 'home';
  });
  const [publicWikiToken] = useState(() => {
    const match = window.location.hash.match(/^#wiki-public\/([0-9a-f]{16,})/i);
    return match ? match[1] : null;
  });
  const [wikiTargetPageId, setWikiTargetPageId] = useState(() => {
    const match = window.location.hash.match(/^#wiki\/([0-9a-f-]{36})/i);
    return match ? match[1] : null;
  });
  const [headerLayout] = useState(() => {
    const requested = new URLSearchParams(window.location.search).get('header');
    if (requested === 'classic' || requested === 'centered') {
      localStorage.setItem('kanban.headerLayout', requested);
      return requested;
    }
    return localStorage.getItem('kanban.headerLayout') === 'classic' ? 'classic' : 'centered';
  });
  const [filterMode, setFilterMode] = useState('all');
  const [overdueOnly, setOverdueOnly] = useState(false);
  const [memberFilter, setMemberFilter] = useState(null);
  const [activeTask, setActiveTask] = useState(null);
  const [dropPreview, setDropPreview] = useState(null);
  const lastDropRef = useRef(null);
  const doneCleanupRef = useRef(false);
  const meetingRemindedRef = useRef(new Set());
  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState(() => new Set());

  const [taskSchema, setTaskSchema] = useState(new Set());
  const [profileSchema, setProfileSchema] = useState(new Set());

  const userId = session?.user?.id ?? null;

  useEffect(() => {
    if (!userId) return undefined;
    let active = true;
    supabase
      .from('project_members')
      .select('project_id,role')
      .eq('profile_id', userId)
      .then(({ data }) => {
        if (!active) return;
        const next = {};
        (data || []).forEach((row) => { next[row.project_id] = row.role; });
        setProjectRoleMap(next);
      });
    return () => { active = false; };
  }, [userId]);

  // Сотрудники нужны на стартовой для «Команды» и уведомлений, даже до загрузки доски.
  useEffect(() => {
    if (!userId) return undefined;
    let active = true;
    supabase
      .from('profiles')
      .select('*')
      .then(({ data }) => {
        if (active && Array.isArray(data)) setAllProfiles(data);
      });
    return () => { active = false; };
  }, [userId]);

  const loadSantaCalendar = useCallback(async () => {
    if (!userId) return;
    const { games } = await fetchSecretSantaGames();
    setSantaCalendarGames(Array.isArray(games) ? games : []);
  }, [userId]);

  useEffect(() => {
    if (!userId) return undefined;
    const timer = window.setTimeout(loadSantaCalendar, 0);
    return () => window.clearTimeout(timer);
  }, [userId, loadSantaCalendar]);

  const santaCalendarEvents = useMemo(() => (
    santaCalendarGames
      .filter((game) => game.draw_at || game.exchange_at)
      .map((game) => {
        const startDate = new Date(game.draw_at || game.exchange_at);
        const endSource = new Date(game.exchange_at || game.draw_at);
        if (Number.isNaN(startDate.getTime()) || Number.isNaN(endSource.getTime())) return null;
        const endDate = new Date(endSource);
        endDate.setDate(endDate.getDate() + 1);
        const dateOnly = (date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
        const colors = game.status === 'cancelled'
          ? { backgroundColor: '#64748b', borderColor: '#475569' }
          : game.status === 'completed'
            ? { backgroundColor: '#047857', borderColor: '#10b981' }
            : game.status === 'drawn'
              ? { backgroundColor: '#be123c', borderColor: '#fb7185' }
              : { backgroundColor: '#4338ca', borderColor: '#818cf8' };
        return {
          id: `santa-${game.id}`,
          title: `🎁 ${game.title} · ${SANTA_STATUS_LABELS[game.status] || game.status}`,
          start: dateOnly(startDate),
          end: dateOnly(endDate),
          allDay: true,
          ...colors,
          textColor: '#ffffff',
          eventOrder: '00-santa',
          extendedProps: { isSanta: true, gameId: game.id },
        };
      })
      .filter(Boolean)
  ), [santaCalendarGames]);

  const personalFeatures = useMemo(() => {
    void personalFeatureVersion;
    return readPersonalFeatures(userId);
  }, [userId, personalFeatureVersion]);

  const effectiveFeatures = useMemo(() => ({
    ...features,
    ...personalFeatures,
    // ВКС по умолчанию включена администратору; остальные включают её себе
    // в «Команда → Мои функции». Глобальный флаг при этом остаётся главным.
    meetings: features.meetings !== false && (
      profile?.role === 'admin'
        ? personalFeatures.meetings !== false
        : personalFeatures.meetings === true
    ),
  }), [features, personalFeatures, profile?.role]);
  const userEmail = session?.user?.email ?? '';
  const roomToken = useMemo(() => {
    const match = window.location.pathname.match(/^\/meet\/([^/]+)\/?$/);
    return match ? decodeURIComponent(match[1]) : null;
  }, []);
  const guestToken = useMemo(() => {
    const match = window.location.pathname.match(/^\/g\/([^/]+)\/?$/);
    return match ? decodeURIComponent(match[1]) : null;
  }, []);
  const isVkAuth =
    window.location.pathname.replace(/\/+$/, '') === '/vk-auth' ||
    /(?:^#|&)access_token=/.test(window.location.hash);
  const isMobilePrototype =
    window.location.pathname.replace(/\/+$/, '') === '/mobile-prototype';
  const isMobilePreview =
    window.location.pathname.replace(/\/+$/, '') === '/mobile-preview';

  // --- Мобильное приложение / PWA ---
  const [isMobile, setIsMobile] = useState(() => {
    try {
      return window.matchMedia('(max-width: 900px)').matches;
    } catch {
      return false;
    }
  });
  const [isMoreOpen, setIsMoreOpen] = useState(false);
  const [isOffline, setIsOffline] = useState(
    typeof navigator !== 'undefined' && navigator.onLine === false,
  );

  useEffect(() => {
    const query = window.matchMedia('(max-width: 900px)');
    const onChange = () => setIsMobile(query.matches);
    query.addEventListener?.('change', onChange);
    return () => query.removeEventListener?.('change', onChange);
  }, []);

  useEffect(() => {
    const update = () => setIsOffline(navigator.onLine === false);
    const onNetwork = (event) => setIsOffline(event.detail?.connected === false);
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    window.addEventListener('kanban:network', onNetwork);
    return () => {
      window.removeEventListener('online', update);
      window.removeEventListener('offline', update);
      window.removeEventListener('kanban:network', onNetwork);
    };
  }, []);

  // --- Тема ---
  const [theme, setTheme] = useState(() => localStorage.getItem('theme') || 'light');

  useEffect(() => {
    // /mobile-preview — отдельная демонстрация со своей темой.
    if (isMobilePreview) return;
    document.documentElement.classList.toggle('dark', theme === 'dark');
    localStorage.setItem('theme', theme);
    applyNativeTheme(theme);
  }, [theme, isMobilePreview]);

  const toggleTheme = () => setTheme((prev) => (prev === 'light' ? 'dark' : 'light'));

  // Нативная оболочка: статус-бар, кнопка «Назад», клавиатура, внешние ссылки.
  useEffect(() => {
    let dispose = () => {};
    let alive = true;
    initNativeChrome().then((cleanup) => {
      if (alive) dispose = cleanup;
      else cleanup?.();
    });
    return () => {
      alive = false;
      dispose?.();
    };
  }, []);

  useEffect(() => {
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event) => {
      if (event === 'PASSWORD_RECOVERY') setPasswordRecovery(true);
    });
    return () => subscription.unsubscribe();
  }, []);

  // Прячем splash, когда закончилась загрузка сессии и данных.
  useEffect(() => {
    if (!loading) hideSplash();
  }, [loading]);

  // --- Авторизация ---
  useEffect(() => {
    let alive = true;

    supabase.auth.getSession().then(({ data: { session: nextSession } }) => {
      if (!alive) return;
      setSession(nextSession);
      if (!nextSession) setLoading(false);
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
      if (!nextSession) {
        setProfile(null);
        setAllProfiles([]);
        setColumns([]);
        setTasks([]);
        setArchivedTasks([]);
        setStatusEvents([]);
        setProjects([]);
        setCurrentProjectId(null);
        localStorage.removeItem(PROJECT_STORAGE_KEY);
        setSelectedTask(null);
        setMeetings([]);
        setMeetingParticipants([]);
        setSelectedMeeting(null);
        setEditingMeeting(null);
        setMeetingChat(null);
        setCalendarFeedToken('');
        setIsCalendarFeedOpen(false);
        setMeetingAttendance([]);
        setMeetingRecordings([]);
        setMemberFilter(null);
        setLoading(false);
      }
    });

    return () => {
      alive = false;
      subscription.unsubscribe();
    };
  }, []);

  // Ошибку OAuth из URL показываем один раз и убираем из адреса.
  // Параллельно отправляем её на сервер — так видно точный текст ошибки
  // даже если пользователь не открывает DevTools.
  useEffect(() => {
    const error = readOAuthError();
    if (!error) return;
    fetch('/client-oauth-error', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        code: error.code,
        description: error.description,
        href: window.location.href,
      }),
    }).catch(() => {});
    cleanOAuthUrl();
  }, []);

  // --- Роли и права ---
  const refreshRoles = useCallback(async () => {
    const { data, error } = await supabase
      .from('roles')
      .select('key,name,rank,permissions,is_system')
      .order('rank', { ascending: false });
    if (error) return [];
    const nextRoles = data ?? [];
    registerRoleDefinitions(nextRoles);
    setRoles(nextRoles);
    return nextRoles;
  }, []);

  useEffect(() => {
    if (!userId) return undefined;
    const timer = window.setTimeout(refreshRoles, 0);
    return () => window.clearTimeout(timer);
  }, [userId, refreshRoles]);

  // --- Профиль ---
  useEffect(() => {
    if (!userId) return undefined;
    let alive = true;

    (async () => {
      const { data, error } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', userId)
        .maybeSingle();

      if (!alive) return;
      if (error) {
        setBanner(`Профиль не загружен: ${error.message}`);
        return;
      }

      if (data) {
        if (data.deleted_at) {
          await supabase.auth.signOut();
          window.location.assign('/?deleted=1');
          return;
        }
        let merged = data;
        const localTelegram = getLocalTelegram(userId);

        if (localTelegram) {
          if ('telegram' in data) {
            // Колонка уже есть: переносим локальное значение в базу
            if (!data.telegram) {
              const { error: syncError } = await supabase
                .from('profiles')
                .update({ telegram: localTelegram })
                .eq('id', userId);
              if (!syncError) {
                merged = { ...data, telegram: localTelegram };
                clearLocalTelegram(userId);
              }
            } else {
              clearLocalTelegram(userId);
            }
          } else {
            // Колонки ещё нет — показываем локальное значение
            merged = { ...data, telegram: localTelegram };
          }
        }

        if (!alive) return;
        setProfile(merged);
        setProfileSchema((prev) => mergeFields(prev, collectFields([merged])));
        return;
      }

      // Строки профиля может не быть (триггер не сработал) — создаём её сами.
      const seed = {
        id: userId,
        full_name: userEmail ? userEmail.split('@')[0] : 'Сотрудник',
      };
      const { data: created, error: createError } = await supabase
        .from('profiles')
        .upsert(seed, { onConflict: 'id' })
        .select()
        .maybeSingle();

      if (!alive) return;
      if (createError) {
        // Модалка всё равно должна открываться — работаем с тем, что есть
        setProfile(seed);
        setProfileSchema((prev) => mergeFields(prev, collectFields([seed])));
        setBanner(
          `Профиль не создан автоматически: ${createError.message}. Примените RLS-политики из миграции.`,
        );
        return;
      }

      setProfile(created || seed);
      setProfileSchema((prev) => mergeFields(prev, collectFields([created || seed])));
    })();

    return () => {
      alive = false;
    };
  }, [userId, userEmail]);

  // --- Проекты ---
  useEffect(() => {
    if (!userId) return undefined;

    let alive = true;
    (async () => {
      const { projects: allProjects, error } = await fetchProjects({ includeDeleted: true });
      if (!alive) return;
      if (error) {
        setBanner(`Не удалось загрузить проекты: ${error.message}`);
        setProjects([]);
        setTrashedProjects([]);
        setProjectsReady(true);
        setLoading(false);
        return;
      }

      const list = allProjects.filter((project) => !project.deleted_at);
      const deleted = allProjects.filter((project) => project.deleted_at);
      setProjects(list);
      setTrashedProjects(deleted);
      setProjectsReady(true);
      const saved = localStorage.getItem(PROJECT_STORAGE_KEY);
      const requestedProject = new URLSearchParams(window.location.search).get('project');
      const wantsWhiteboard = window.location.hash.startsWith('#whiteboard');
      let next =
        (requestedProject ? list.find((project) => project.id === requestedProject) : null) ||
        (saved ? list.find((project) => project.id === saved) : null) ||
        null;
      // Старая ссылка /#whiteboard без project: выбираем проект, где доска включена.
      if (!next && wantsWhiteboard && list.length) {
        next = list.find((project) => project.module_whiteboard_enabled !== false) || list[0];
      }
      if (next && (requestedProject === next.id || wantsWhiteboard)) {
        localStorage.setItem(PROJECT_STORAGE_KEY, next.id);
      }
      setCurrentProjectId(next?.id ?? null);
      if (!next) {
        setLoading(false);
        if (wantsWhiteboard) setCurrentView('home');
      }
    })();

    return () => {
      alive = false;
    };
  }, [userId]);

  useEffect(() => {
    if (!userId) return undefined;
    let alive = true;
    fetchProjectNotices().then(({ notices }) => {
      if (alive) setProjectNotices(notices);
    });
    return () => {
      alive = false;
    };
  }, [userId]);

  useEffect(() => {
    if (!userId) return undefined;
    let alive = true;
    const notificationTimer = window.setTimeout(() => {
      fetchNotifications().then(({ notifications: rows }) => {
        if (alive) setNotifications(rows);
      });
    }, 1200);

    const channel = supabase
      .channel(`notification-center-${userId}`)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'notifications', filter: `user_id=eq.${userId}` },
        (payload) => {
          if (!payload.new?.id) return;
          setNotifications((prev) => [
            payload.new,
            ...prev.filter((item) => item.id !== payload.new.id),
          ].slice(0, 100));
        },
      )
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'notifications', filter: `user_id=eq.${userId}` },
        (payload) => {
          if (!payload.new?.id) return;
          setNotifications((prev) =>
            prev.map((item) => (item.id === payload.new.id ? payload.new : item)),
          );
        },
      )
      .subscribe();

    return () => {
      alive = false;
      window.clearTimeout(notificationTimer);
      supabase.removeChannel(channel);
    };
  }, [userId]);

  const unreadNotificationCount = useMemo(
    () => notifications.filter((notification) => !notification.read_at).length,
    [notifications],
  );

  // Функциональные флаги: при ошибке оставляем всё включённым.
  useEffect(() => {
    if (!userId) return undefined;
    let alive = true;
    fetchFeatureFlags().then(({ rows, error }) => {
      if (!alive || error) return;
      setFeatures(rowsToFeatures(rows));
    });
    return () => {
      alive = false;
    };
  }, [userId]);

  // --- Данные текущего проекта ---
  const loadData = useCallback(async () => {
    if (!userId || !currentProjectId) return;
    if (currentView === 'wiki') {
      // Вики сама загружает пространства и страницы; доска ей не нужна.
      setLoading(false);
      return;
    }
    const isWhiteboard = currentView === 'whiteboard';
    try {
      const [columnsResult, profilesResult] = await Promise.all([
        supabase
          .from('columns')
          .select('*')
          .eq('project_id', currentProjectId)
          .order('position', { ascending: true }),
        supabase.from('profiles').select('*'),
      ]);

      if (columnsResult.error) throw columnsResult.error;

      const columnIds = (columnsResult.data ?? []).map((column) => column.id);
      let activeRows = [];
      let archiveRows = [];

      if (columnIds.length > 0) {
        const [activeResult, archiveResult] = await Promise.all([
          supabase
            .from('tasks')
            .select('*')
            .in('column_id', columnIds)
            .is('deleted_at', null)
            .order('position', { ascending: true }),
          isWhiteboard
            ? Promise.resolve({ data: [], error: null })
            : supabase
                .from('tasks')
                .select('*')
                .in('column_id', columnIds)
                .not('deleted_at', 'is', null)
                .order('deleted_at', { ascending: false }),
        ]);
        if (activeResult.error) throw activeResult.error;
        if (archiveResult.error) throw archiveResult.error;
        activeRows = (activeResult.data ?? []).map(sanitizeTask);
        archiveRows = (archiveResult.data ?? []).map(sanitizeTask);
      }

      const profileRows = profilesResult.data ?? [];
      const taskIds = [...activeRows, ...archiveRows].map((task) => task.id);

      if (isWhiteboard) {
        setColumns(columnsResult.data ?? []);
        setTasks(activeRows);
        setArchivedTasks([]);
        setAllProfiles(profileRows);
        setTaskSchema((prev) => mergeFields(prev, taskFields(activeRows)));
        setProfileSchema((prev) =>
          mergeFields(prev, profileFields([...profileRows, ...(profile ? [profile] : [])])),
        );
        setBanner('');
        return;
      }

      const [sprintsResult, dependenciesResult] = await Promise.all([
        supabase
          .from('gantt_sprints')
          .select('*')
          .eq('project_id', currentProjectId)
          .order('start_date', { ascending: true }),
        taskIds.length
          ? supabase.from('task_dependencies').select('*').in('task_id', taskIds)
          : Promise.resolve({ data: [], error: null }),
      ]);

      const { data: baselineRows } = await supabase
        .from('gantt_baselines')
        .select('*')
        .eq('project_id', currentProjectId)
        .order('created_at', { ascending: false });
      const baselineIds = (baselineRows ?? []).map((baseline) => baseline.id);
      const { data: baselineTaskRows } = baselineIds.length
        ? await supabase.from('gantt_baseline_tasks').select('*').in('baseline_id', baselineIds)
        : { data: [] };

      const [{ data: checklistRows }, { data: relationRows }] = await Promise.all([
        taskIds.length
          ? supabase
              .from('task_checklist_items')
              .select('*')
              .in('task_id', taskIds)
              .order('position', { ascending: true })
          : Promise.resolve({ data: [] }),
        taskIds.length
          ? supabase.from('task_relations').select('*').in('task_id', taskIds)
          : Promise.resolve({ data: [] }),
      ]);
      const [{ data: calendarRow }, { data: memberHourRows }] = await Promise.all([
        supabase.from('project_calendars').select('*').eq('project_id', currentProjectId).maybeSingle(),
        supabase.from('project_members').select('profile_id,workday_hours').eq('project_id', currentProjectId),
      ]);
      const hourMap = {};
      (profileRows ?? []).forEach((profileRow) => {
        if (profileRow.workday_hours != null) hourMap[profileRow.id] = Number(profileRow.workday_hours);
      });
      (memberHourRows ?? []).forEach((row) => {
        if (row.workday_hours != null) hourMap[row.profile_id] = Number(row.workday_hours);
      });
      const checklistMap = {};
      (checklistRows ?? []).forEach((item) => {
        if (!checklistMap[item.task_id]) checklistMap[item.task_id] = [];
        checklistMap[item.task_id].push(item);
      });

      setColumns(columnsResult.data ?? []);
      setTasks(activeRows);
      setArchivedTasks(archiveRows);
      setAllProfiles(profileRows);
      setGanttSprints(sprintsResult.error ? [] : sprintsResult.data ?? []);
      setTaskDependencies(dependenciesResult.error ? [] : dependenciesResult.data ?? []);
      setGanttBaselines(baselineRows ?? []);
      setGanttBaselineTasks(baselineTaskRows ?? []);
      setChecklistByTask(checklistMap);
      setTaskRelations(relationRows ?? []);
      setProjectCalendar(calendarRow || null);
      setMemberHoursByUser(hourMap);
      setActiveBaselineId((prev) =>
        (baselineRows ?? []).some((baseline) => baseline.id === prev)
          ? prev
          : baselineRows?.[0]?.id ?? null,
      );
      setTaskSchema((prev) => mergeFields(prev, taskFields([...activeRows, ...archiveRows])));
      setProfileSchema((prev) => mergeFields(prev, profileFields([...profileRows, ...(profile ? [profile] : [])])));
      setBanner('');
    } catch (error) {
      const offline = typeof navigator !== 'undefined' && navigator.onLine === false;
      const networkFailure = offline || /Failed to fetch|NetworkError|Load failed|fetch failed/i.test(String(error?.message || ''));
      setBanner(
        networkFailure
          ? 'Нет подключения к интернету. Показана сохранённая версия приложения; данные могут быть неактуальны. Проверьте сеть и нажмите «Обновить».'
          : `Не удалось загрузить данные: ${error.message}`,
      );
    } finally {
      setLoading(false);
    }
    // profile намеренно не в зависимостях: иначе цикл перезагрузок
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId, currentProjectId, currentView]);

  useEffect(() => {
    // Загрузка данных — внешний побочный эффект; setState происходит после await.
    if (!userId || !currentProjectId || currentView === 'home') return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    loadData();
  }, [loadData, userId, currentProjectId, currentView]);

  // --- Встречи (Phase 1 ВКС) ---
  const loadMeetings = useCallback(async () => {
    if (!userId) return;
    const [meetingsResult, participantsResult] = await Promise.all([
      supabase.from('meetings').select('*').order('start_at', { ascending: true }),
      supabase.from('meeting_participants').select('*'),
    ]);
    const error = meetingsResult.error || participantsResult.error;
    if (error) {
      if (['42P01', 'PGRST205'].includes(error.code)) {
        setMeetingsSupported(false);
        return;
      }
      setBanner(`Встречи не загружены: ${error.message}`);
      return;
    }
    setMeetings(meetingsResult.data ?? []);
    setMeetingParticipants(participantsResult.data ?? []);
    setMeetingsSupported(true);
  }, [userId]);

  useEffect(() => {
    if (!userId) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    loadMeetings();
  }, [userId, loadMeetings]);

  const handleOpenMeeting = useCallback(async (meeting) => {
    setIsMeetingsOpen(false);
    setSelectedMeeting(meeting);
    setMeetingAttendance([]);
    setMeetingRecordings([]);
    const [{ data: attendance }, { data: recordings }] = await Promise.all([
      supabase.from('meeting_attendance').select('*').eq('meeting_id', meeting.id),
      supabase.from('meeting_recordings').select('*').eq('meeting_id', meeting.id).order('created_at', { ascending: false }),
    ]);
    setMeetingAttendance(attendance || []);
    setMeetingRecordings(recordings || []);
  }, []);

  // Напоминания о встречах: 30 и 5 минут. Работают, пока открыта вкладка.
  useEffect(() => {
    if (!userId || meetings.length === 0 || effectiveFeatures.meetings === false) return undefined;

    const checkReminders = () => {
      const now = Date.now();
      const stages = [
        { key: '30', minutes: 30, from: 29, label: 'через 30 минут' },
        { key: '5', minutes: 5, from: 4, label: 'через 5 минут' },
      ];

      meetings.forEach((meeting) => {
        if (meeting.status !== 'scheduled') return;
        const participation = meetingParticipants.find(
          (item) => item.meeting_id === meeting.id && item.user_id === userId,
        );
        if (!participation || participation.status === 'declined') return;

        const startsIn = (new Date(meeting.start_at).getTime() - now) / 60_000;
        stages.forEach((stage) => {
          if (startsIn > stage.minutes || startsIn <= stage.from) return;
          const reminderKey = `${meeting.id}:${stage.key}`;
          if (meetingRemindedRef.current.has(reminderKey)) return;
          meetingRemindedRef.current.add(reminderKey);

          const toast = {
            id: `meeting-toast-${reminderKey}`,
            meetingId: meeting.id,
            title: `Встреча ${stage.label}`,
            body: meeting.title,
            color: '#0ea5e9',
          };

          void createNotification({
            userId,
            kind: 'meeting',
            title: toast.title,
            body: meeting.title,
            entityType: 'meeting',
            entityId: meeting.id,
            meetingId: meeting.id,
            dedupeKey: `meeting:${reminderKey}`,
          }).then(({ notification }) => {
            if (notification) {
              setNotifications((prev) => [
                notification,
                ...prev.filter((item) => item.id !== notification.id),
              ].slice(0, 100));
            }
          });

          if (notificationsEnabled) {
            setToasts((prev) => [...prev.filter((item) => item.id !== toast.id), toast].slice(-3));
            playChime();
            window.setTimeout(() => {
              setToasts((prev) => prev.filter((item) => item.id !== toast.id));
            }, 12_000);

            if (document.hidden) {
              showSystemNotification({
                title: toast.title,
                body: toast.body,
                tag: toast.id,
                onClick: () => handleOpenMeeting(meeting),
              });
            }
          }
        });
      });
    };

    checkReminders();
    const timer = window.setInterval(checkReminders, 30_000);
    return () => window.clearInterval(timer);
    // handleOpenMeeting стабилен (useCallback), meetings обновляют замыкание
  }, [meetings, meetingParticipants, userId, notificationsEnabled, handleOpenMeeting, effectiveFeatures.meetings]);

  // Приглашение на встречу приходит в реальном времени.
  useEffect(() => {
    if (!userId || effectiveFeatures.meetings === false) return undefined;
    const channel = supabase
      .channel(`meeting-invites-${userId}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'meeting_participants',
          filter: `user_id=eq.${userId}`,
        },
        async (payload) => {
          await loadMeetings();
          const { data } = await supabase
            .from('meetings')
            .select('*')
            .eq('id', payload.new.meeting_id)
            .maybeSingle();
          if (!data || data.organizer_id === userId) return;

          const toast = {
            id: `meeting-invite-${data.id}`,
            meetingId: data.id,
            title: 'Приглашение на встречу',
            body: data.title,
            color: '#0ea5e9',
          };
          setToasts((prev) => [...prev.filter((item) => item.id !== toast.id), toast].slice(-3));
          playChime();
          window.setTimeout(() => {
            setToasts((prev) => prev.filter((item) => item.id !== toast.id));
          }, 12_000);

          if (notificationsEnabled) {
            showSystemNotification({
              title: toast.title,
              body: toast.body,
              tag: toast.id,
              onClick: () => handleOpenMeeting(data),
            });
          }
        },
      )
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'meetings' },
        async (payload) => {
          const nextMeeting = payload.new;
          setSelectedMeeting((prev) => (prev?.id === nextMeeting.id ? nextMeeting : prev));
          if (nextMeeting.organizer_id === userId) return;

          await loadMeetings();
          const cancelled = nextMeeting.status === 'cancelled';
          const toast = {
            id: `meeting-update-${nextMeeting.id}-${nextMeeting.status}-${nextMeeting.start_at}`,
            meetingId: nextMeeting.id,
            title: cancelled ? 'Встреча отменена' : 'Встреча изменена',
            body: nextMeeting.title,
            color: cancelled ? '#f43f5e' : '#0ea5e9',
          };
          setToasts((prev) => [...prev.filter((item) => item.id !== toast.id), toast].slice(-3));
          playChime();
          window.setTimeout(() => {
            setToasts((prev) => prev.filter((item) => item.id !== toast.id));
          }, 12_000);

          if (notificationsEnabled) {
            showSystemNotification({
              title: toast.title,
              body: toast.body,
              tag: toast.id,
              onClick: () => handleOpenMeeting(nextMeeting),
            });
          }
        },
      )
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [userId, loadMeetings, notificationsEnabled, handleOpenMeeting, effectiveFeatures.meetings]);

  // Автоочистка «Готово»: задачи, пробывшие там дольше 3 дней, уходят в архив.
  // Основная проверка живёт в pg_cron (миграция 011); это дублирующий запуск
  // при входе администратора/менеджера на случай, если cron не установлен.
  useEffect(() => {
    if (doneCleanupRef.current) return;
    if (loading || !userId || !supports(taskSchema, 'done_at')) return;
    if (!['admin', 'manager'].includes(profile?.role)) return;

    const doneColumn = columns.find((column) =>
      /^(готово|done)$/i.test(String(column.title || '').trim()),
    );
    if (!doneColumn) return;

    doneCleanupRef.current = true;

    (async () => {
      const cutoff = new Date(Date.now() - 3 * 24 * 60 * 60 * 1000).toISOString();
      const payload = { deleted_at: new Date().toISOString() };
      if (supports(taskSchema, 'deleted_by')) payload.deleted_by = userId;

      const { data, error } = await supabase
        .from('tasks')
        .update(payload)
        .eq('column_id', doneColumn.id)
        .is('deleted_at', null)
        .lt('done_at', cutoff)
        .select('*');

      if (error) {
        setBanner(`Не удалось очистить «Готово»: ${error.message}`);
        return;
      }

      const rows = (data ?? []).map(sanitizeTask);
      if (!rows.length) return;

      const ids = new Set(rows.map((task) => task.id));
      setTasks((prev) => prev.filter((task) => !ids.has(task.id)));
      setArchivedTasks((prev) => [...rows, ...prev]);
      setBanner(`Блок «Готово»: ${rows.length} задач(и) старше 3 дней перенесены в архив.`);
    })();
  }, [loading, userId, profile?.role, columns, taskSchema]);

  // --- Производные данные ---
  const authorById = useMemo(() => new Map(allProfiles.map((item) => [item.id, item])), [allProfiles]);
  const activeProfiles = useMemo(
    () => allProfiles.filter((item) => !item.deleted_at && item.is_active !== false),
    [allProfiles],
  );

  const relationCountByTask = useMemo(() => {
    const map = new Map();
    taskRelations.forEach((relation) => {
      [relation.task_id, relation.related_task_id].filter(Boolean).forEach((taskId) => {
        map.set(taskId, (map.get(taskId) || 0) + 1);
      });
    });
    return map;
  }, [taskRelations]);

  const numberById = useMemo(() => {
    const ordered = [...tasks, ...archivedTasks].sort(
      (a, b) => (Date.parse(a.created_at) || 0) - (Date.parse(b.created_at) || 0),
    );
    const map = new Map();
    ordered.forEach((task, index) => {
      const explicit = Number(task.task_no);
      map.set(task.id, Number.isFinite(explicit) && task.task_no != null ? explicit : index + 1);
    });
    return map;
  }, [tasks, archivedTasks]);

  const doneColumnId = useMemo(
    () => columns.find((column) => /^(готово|done)$/i.test(String(column.title || '').trim()))?.id || null,
    [columns],
  );

  const scopedTasks = useMemo(
    () =>
      tasks.filter(
        (task) =>
          matchesMode(task, filterMode, userId) &&
          (!memberFilter || task.created_by === memberFilter.id),
      ),
    [tasks, filterMode, userId, memberFilter],
  );

  const overdueTasks = useMemo(
    () => scopedTasks.filter((task) => isTaskOverdue(task, doneColumnId)),
    [scopedTasks, doneColumnId],
  );

  const dueNotificationRef = useRef(new Set());
  useEffect(() => {
    if (!userId || tasks.length === 0 || effectiveFeatures.notifications === false) return undefined;

    const checkDueTasks = async () => {
      const now = Date.now();
      for (const task of tasks) {
        if (!task?.due_at || task.deleted_at) continue;
        if (task.column_id === doneColumnId) continue;
        if (task.assignee_id !== userId && task.created_by !== userId) continue;

        const due = new Date(task.due_at).getTime();
        if (!Number.isFinite(due)) continue;
        const minutesLeft = (due - now) / 60_000;
        if (minutesLeft > 24 * 60) continue;

        const stage = minutesLeft <= 0 ? 'overdue' : minutesLeft <= 60 ? '1h' : '24h';
        const dedupeKey = `task-due:${task.id}:${stage}`;
        if (dueNotificationRef.current.has(dedupeKey)) continue;
        dueNotificationRef.current.add(dedupeKey);

        const { notification, error } = await createNotification({
          userId,
          kind: stage === 'overdue' ? 'task_overdue' : 'task_due',
          title: stage === 'overdue' ? 'Задача просрочена' : 'Срок задачи приближается',
          body: task.title,
          entityType: 'task',
          entityId: task.id,
          taskId: task.id,
          dedupeKey,
        });
        if (error) continue;
        if (notification) {
          setNotifications((prev) => [
            notification,
            ...prev.filter((item) => item.id !== notification.id),
          ].slice(0, 100));
        }

        if (!notificationsEnabled) continue;
        const toast = {
          id: `task-toast-${task.id}-${stage}`,
          taskId: task.id,
          title: stage === 'overdue' ? 'Задача просрочена' : 'Скоро срок задачи',
          body: task.title,
          color: stage === 'overdue' ? '#f43f5e' : '#f59e0b',
        };
        setToasts((prev) => [...prev.filter((item) => item.id !== toast.id), toast].slice(-3));
        playChime();
        window.setTimeout(() => {
          setToasts((prev) => prev.filter((item) => item.id !== toast.id));
        }, 10_000);
        if (document.hidden) {
          showSystemNotification({
            title: toast.title,
            body: toast.body,
            tag: toast.id,
            onClick: () => setSelectedTask(task),
          });
        }
      }
    };

    checkDueTasks();
    const timer = window.setInterval(checkDueTasks, 60_000);
    return () => window.clearInterval(timer);
  }, [tasks, userId, doneColumnId, notificationsEnabled, effectiveFeatures.notifications]);


  const visibleTasks = useMemo(
    () => (overdueOnly ? overdueTasks : scopedTasks),
    [overdueOnly, overdueTasks, scopedTasks],
  );

  const boardColumns = useMemo(
    () =>
      columns.map((column) => ({
        ...column,
        tasks: visibleTasks.filter((task) => task.column_id === column.id).sort(byPosition),
      })),
    [columns, visibleTasks],
  );

  const handleColumnDragStart = (columnId) => {
    if (!canManageCurrentProject) return;
    setDraggedColumnId(columnId);
    setColumnDragOverId(null);
  };

  const clearColumnDrag = () => {
    setDraggedColumnId(null);
    setColumnDragOverId(null);
  };

  const handleColumnDragOver = (columnId) => {
    if (!draggedColumnId || draggedColumnId === columnId) return;
    if (columnDragOverId !== columnId) setColumnDragOverId(columnId);
  };

  const handleColumnDrop = async (targetColumnId) => {
    const sourceColumnId = draggedColumnId;
    clearColumnDrag();
    if (!sourceColumnId || sourceColumnId === targetColumnId || !canManageCurrentProject) return;

    const previous = columns;
    const normalized = moveColumn(columns, sourceColumnId, targetColumnId);
    if (normalized === columns) return;
    setColumns(normalized);

    const results = await Promise.all(
      normalized.map((column) =>
        supabase
          .from('columns')
          .update({ position: column.position })
          .eq('id', column.id),
      ),
    );
    const failed = results.find((result) => result.error)?.error;
    if (failed) {
      setColumns(previous);
      setBanner(`Не удалось изменить порядок блоков: ${failed.message}`);
    }
  };

  const currentProject = useMemo(
    () => projects.find((project) => project.id === currentProjectId) || null,
    [projects, currentProjectId],
  );

  const projectFeatures = useMemo(() => ({
    ...effectiveFeatures,
    meetings: effectiveFeatures.meetings && currentProject?.module_meetings_enabled !== false,
    whiteboard: effectiveFeatures.whiteboard !== false && currentProject?.module_whiteboard_enabled !== false,
    gantt: effectiveFeatures.gantt !== false && currentProject?.module_gantt_enabled !== false,
    wiki: effectiveFeatures.wiki !== false && currentProject?.module_wiki_enabled !== false,
    secret_santa: effectiveFeatures.secret_santa !== false,
    analytics: effectiveFeatures.analytics !== false && currentProject?.module_analytics_enabled !== false,
  }), [effectiveFeatures, currentProject]);

  const meetingsAvailable = features.meetings !== false && currentProject?.module_meetings_enabled !== false;
  const featureAvailability = useMemo(() => ({
    ...features,
    meetings: meetingsAvailable,
    gantt: features.gantt !== false && currentProject?.module_gantt_enabled !== false,
    whiteboard: features.whiteboard !== false && currentProject?.module_whiteboard_enabled !== false,
    wiki: features.wiki !== false && currentProject?.module_wiki_enabled !== false,
    analytics: features.analytics !== false && currentProject?.module_analytics_enabled !== false,
  }), [features, currentProject, meetingsAvailable]);

  const canEditCurrentProject = useMemo(() => {
    if (!currentProject) return true;
    if (['admin', 'manager', 'deputy'].includes(profile?.role)) return true;
    if (currentProject.id === MAIN_PROJECT_ID) return false;
    return Boolean(projectRoleMap[currentProject.id]);
  }, [currentProject, profile?.role, projectRoleMap]);

  const canManageCurrentProject = !currentProject
    ? false
    : ['admin', 'manager', 'deputy'].includes(profile?.role)
      ? true
      : currentProject.id === MAIN_PROJECT_ID
        ? false
        : ['owner', 'manager'].includes(projectRoleMap[currentProject.id]);

  const taskFeatures = useMemo(
    () => ({
      planning: currentProject?.task_planning_enabled !== false,
      milestones: currentProject?.task_milestones_enabled !== false,
      effort: currentProject?.task_effort_enabled !== false,
      sprint: currentProject?.task_sprint_enabled !== false,
      dependencies: currentProject?.task_dependencies_enabled !== false,
      relations: currentProject?.task_relations_enabled !== false,
      checklist: currentProject?.task_checklist_enabled !== false,
    }),
    [currentProject],
  );

  const handleSelectProject = (projectId) => {
    setIsProjectsOpen(false);
    setWorkflowProject(null);
    if (!projectId) return;
    if (projectId) {
      localStorage.setItem(`${LAST_PROJECT_STORAGE_PREFIX}${userId}`, projectId);
    }
    if (projectId !== currentProjectId) {
      localStorage.setItem(PROJECT_STORAGE_KEY, projectId);
      setCurrentProjectId(projectId);
      setSelectedTask(null);
      setTasks([]);
      setArchivedTasks([]);
      setColumns([]);
      setSelectedIds(new Set());
      setLoading(true);
    } else if (currentView === 'home') {
      setLoading(true);
    }
    if (window.location.hash) {
      window.history.replaceState({}, '', window.location.pathname + window.location.search);
    }
    setCurrentView('board');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // Глубокая ссылка на вики-страницу другого проекта: переключаем проект,
  // иначе страница откроется без своего пространства и прав.
  useEffect(() => {
    if (!wikiTargetPageId) return undefined;
    let alive = true;
    supabase
      .from('wiki_pages')
      .select('project_id')
      .eq('id', wikiTargetPageId)
      .maybeSingle()
      .then(({ data }) => {
        if (!alive || !data?.project_id || data.project_id === currentProjectId) return;
        handleSelectProject(data.project_id);
        setCurrentView('wiki');
      });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wikiTargetPageId, currentProjectId]);

  const handleProjectCreated = async (projectId) => {    const { projects: allProjects, error } = await fetchProjects({ includeDeleted: true });
    if (error) {
      setBanner(`Не удалось обновить проекты: ${error.message}`);
      setIsCreateProjectOpen(false);
      return;
    }
    setProjects(allProjects.filter((project) => !project.deleted_at));
    setTrashedProjects(allProjects.filter((project) => project.deleted_at));
    setIsProjectsOpen(false);
    setIsCreateProjectOpen(false);
    if (projectId) {
      localStorage.setItem(`${LAST_PROJECT_STORAGE_PREFIX}${userId}`, projectId);
      localStorage.setItem(PROJECT_STORAGE_KEY, projectId);
      setCurrentProjectId(projectId);
      setSelectedTask(null);
      setTasks([]);
      setArchivedTasks([]);
      setColumns([]);
      setCurrentView('board');
      setLoading(true);
      if (window.location.hash) {
        window.history.replaceState({}, '', window.location.pathname + window.location.search);
      }
    }
  };

  const reloadProjectLists = useCallback(async () => {
    const { projects: allProjects, error } = await fetchProjects({ includeDeleted: true });
    if (error) return { error };
    const active = allProjects.filter((project) => !project.deleted_at);
    const deleted = allProjects.filter((project) => project.deleted_at);
    setProjects(active);
    setTrashedProjects(deleted);
    return { active, deleted, error: null };
  }, []);

  const handleDeleteProject = async (projectId) => {
    const { result, error } = await softDeleteProject(projectId);
    if (error) return { error };
    const lists = await reloadProjectLists();
    if (lists.error) return { error: lists.error };
    if (projectId === currentProjectId) {
      const next = lists.active[0] || null;
      setCurrentProjectId(next?.id ?? null);
      setSelectedTask(null);
      setTasks([]);
      setArchivedTasks([]);
      setColumns([]);
      setSelectedIds(new Set());
      if (next) localStorage.setItem(PROJECT_STORAGE_KEY, next.id);
      else localStorage.removeItem(PROJECT_STORAGE_KEY);
    }
    const { notices } = await fetchProjectNotices();
    setProjectNotices(notices);
    return { result, error: null };
  };

  const handleRestoreProject = async (projectId) => {
    const { result, error } = await restoreProject(projectId);
    if (error) return { error };
    const lists = await reloadProjectLists();
    if (lists.error) return { error: lists.error };
    const restored = lists.active.find((project) => project.id === projectId);
    if (restored) {
      localStorage.setItem(`${LAST_PROJECT_STORAGE_PREFIX}${userId}`, restored.id);
      localStorage.setItem(PROJECT_STORAGE_KEY, restored.id);
      setCurrentProjectId(restored.id);
      setSelectedTask(null);
      setTasks([]);
      setArchivedTasks([]);
      setColumns([]);
      setLoading(true);
    }
    const { notices } = await fetchProjectNotices();
    setProjectNotices(notices);
    return { result, error: null };
  };

  const handleMarkProjectNoticeRead = async (noticeId) => {
    await markProjectNoticeRead(noticeId);
    setProjectNotices((prev) =>
      prev.map((notice) =>
        notice.id === noticeId ? { ...notice, read_at: new Date().toISOString() } : notice,
      ),
    );
  };

  const handleManageWorkflow = (project) => {
    setIsProjectsOpen(false);
    setWorkflowProject(project);
  };



  const archivedVisible = useMemo(
    () =>
      archivedTasks.filter(
        (task) =>
          canSeeTask(task, userId) && (!memberFilter || task.created_by === memberFilter.id),
      ),
    [archivedTasks, userId, memberFilter],
  );

  const taskCountByUser = useMemo(() => {
    const map = new Map();
    tasks.forEach((task) => {
      if (!task.created_by) return;
      map.set(task.created_by, (map.get(task.created_by) ?? 0) + 1);
    });
    return map;
  }, [tasks]);

  const mineTaskCount = useMemo(
    () => tasks.filter((task) => matchesMode(task, 'mine', userId)).length,
    [tasks, userId],
  );

  const stats = useMemo(() => {
    const personal = scopedTasks.filter((task) => task.is_private).length;
    return {
      total: scopedTasks.length,
      overdue: overdueTasks.length,
      personal,
      mine: mineTaskCount,
    };
  }, [scopedTasks, overdueTasks, mineTaskCount]);

  // Перетаскивание полос в Ганте возможно, только если есть и начало, и срок
  const canEditGantt = useMemo(
    () =>
      supports(taskSchema, 'start_at') &&
      (supports(taskSchema, 'due_at') || supports(taskSchema, 'date')),
    [taskSchema],
  );

  const canManageRoles = can(profile, 'roles.manage');
  const canManageMembers = can(profile, 'team.remove') || currentProject?.owner_id === userId;

  const handleGanttSettingsChange = async (patch) => {
    if (!currentProjectId) return;
    const { data, error } = await supabase
      .from('projects')
      .update({ ...patch, updated_at: new Date().toISOString() })
      .eq('id', currentProjectId)
      .select()
      .maybeSingle();
    if (error) {
      setBanner(`Не удалось изменить настройки Ганта: ${error.message}`);
      return;
    }
    if (data) setProjects((prev) => prev.map((project) => (project.id === data.id ? { ...project, ...data } : project)));
    if (data) {
      if (patch.module_gantt_enabled === false && currentView === 'gantt') setCurrentView('board');
      if (patch.module_whiteboard_enabled === false && currentView === 'whiteboard') setCurrentView('board');
      if (patch.module_wiki_enabled === false && currentView === 'wiki') setCurrentView('board');
      if (patch.module_meetings_enabled === false) setIsMeetingsOpen(false);
      if (patch.module_secret_santa_enabled === false) {
        setIsSecretSantaOpen(false);
        setSecretSantaGameId(null);
      }
    }
  };

  const refreshGanttSprints = useCallback(async () => {
    if (!currentProjectId) return;
    const { data, error } = await supabase
      .from('gantt_sprints')
      .select('*')
      .eq('project_id', currentProjectId)
      .order('start_date', { ascending: true });
    if (error) {
      setBanner(`Не удалось загрузить спринты: ${error.message}`);
      return;
    }
    setGanttSprints(data ?? []);
  }, [currentProjectId]);

  const handleSaveDependencies = async (taskId, ids = []) => {
    if (!taskId) return;
    const normalized = (Array.isArray(ids) ? ids : [])
      .map((item) => (typeof item === 'string'
        ? { id: item, relation_type: 'FS', lag_days: 0 }
        : {
            id: item.id,
            relation_type: ['FS', 'SS', 'FF', 'SF'].includes(item.relation_type) ? item.relation_type : 'FS',
            lag_days: Number(item.lag_days) || 0,
          }))
      .filter((item) => item.id && item.id !== taskId);
    const unique = [...new Map(normalized.map((item) => [item.id, item])).values()];
    const { error: deleteError } = await supabase.from('task_dependencies').delete().eq('task_id', taskId);
    if (deleteError) {
      setBanner(`Не удалось сохранить зависимости: ${deleteError.message}`);
      return;
    }
    if (unique.length > 0) {
      const { data, error } = await supabase
        .from('task_dependencies')
        .insert(unique.map((item) => ({
          task_id: taskId,
          depends_on_task_id: item.id,
          relation_type: item.relation_type,
          lag_days: item.lag_days,
          created_by: userId,
        })))
        .select();
      if (error) {
        setBanner(`Не удалось сохранить зависимости: ${error.message}`);
        return;
      }
      setTaskDependencies((prev) => [
        ...prev.filter((item) => item.task_id !== taskId),
        ...(data ?? []),
      ]);
    } else {
      setTaskDependencies((prev) => prev.filter((item) => item.task_id !== taskId));
    }
  };

  const handleSaveChecklist = async (taskId, items = []) => {
    if (!taskId) return;
    const { error: deleteError } = await supabase.from('task_checklist_items').delete().eq('task_id', taskId);
    if (deleteError) {
      setBanner(`Не удалось сохранить чек-лист: ${deleteError.message}`);
      return;
    }
    let saved = [];
    if (items.length > 0) {
      const { data, error } = await supabase
        .from('task_checklist_items')
        .insert(
          items.map((item, index) => ({
            task_id: taskId,
            title: String(item.title || '').trim() || 'Пункт',
            is_done: Boolean(item.is_done),
            position: index,
          })),
        )
        .select();
      if (error) {
        setBanner(`Не удалось сохранить чек-лист: ${error.message}`);
        return;
      }
      saved = data ?? [];
    }
    const total = saved.length;
    const done = saved.filter((item) => item.is_done).length;
    const progress = total > 0 ? Math.round((done / total) * 100) : 0;
    const currentTask = tasks.find((task) => task.id === taskId);
    const shouldComplete =
      progress === 100 && total > 0 && doneColumnId && currentTask && currentTask.column_id !== doneColumnId;
    const patch = {
      progress_percent: progress,
      ...(shouldComplete
        ? {
            column_id: doneColumnId,
            position: tasks.filter((task) => task.column_id === doneColumnId && !task.deleted_at).length,
          }
        : {}),
    };
    const { error: progressError } = await supabase
      .from('tasks')
      .update(patch)
      .eq('id', taskId);
    if (progressError) {
      setBanner(`Не удалось обновить прогресс: ${progressError.message}`);
      return;
    }
    setChecklistByTask((prev) => ({ ...prev, [taskId]: saved }));
    setTasks((prev) =>
      prev.map((task) =>
        task.id === taskId
          ? {
              ...task,
              progress_percent: progress,
              ...(shouldComplete ? { column_id: doneColumnId, position: patch.position } : {}),
            }
          : task,
      ),
    );
    if (shouldComplete) setBanner('Чек-лист выполнен на 100% — задача перемещена в «Готово».');
  };

  const handleSaveRelations = async (taskId, ids = []) => {
    if (!taskId) return;
    const { error: deleteError } = await supabase.from('task_relations').delete().eq('task_id', taskId);
    if (deleteError) {
      setBanner(`Не удалось сохранить связи: ${deleteError.message}`);
      return;
    }
    const uniqueIds = [...new Set(ids)].filter((id) => id && id !== taskId);
    if (uniqueIds.length === 0) {
      setTaskRelations((prev) => prev.filter((item) => item.task_id !== taskId));
      return;
    }
    const { data, error } = await supabase
      .from('task_relations')
      .insert(uniqueIds.map((id) => ({ task_id: taskId, related_task_id: id, created_by: userId })))
      .select();
    if (error) {
      setBanner(`Не удалось сохранить связи: ${error.message}`);
      return;
    }
    setTaskRelations((prev) => [...prev.filter((item) => item.task_id !== taskId), ...(data ?? [])]);
  };

  const handleAddSubtask = async (parentTaskId, { title, assignee_id, due_at }) => {
    if (!parentTaskId || !title?.trim() || !columns[0]?.id) return null;
    const targetColumn = columns[0].id;
    const position = tasks.filter((task) => task.column_id === targetColumn && !task.deleted_at).length;
    const payload = pickFields(
      {
        title: title.trim(),
        description: '',
        links: [],
        files: [],
        is_private: false,
        column_id: targetColumn,
        position,
        created_by: userId,
        parent_task_id: parentTaskId,
        assignee_id: assignee_id || null,
        due_at: due_at ? new Date(`${due_at}T18:00:00`).toISOString() : null,
        start_at: new Date().toISOString(),
        priority: 0,
      },
      taskSchema,
    );
    const { data, error } = await supabase.from('tasks').insert([payload]).select().single();
    if (error) {
      setBanner(`Не удалось создать подзадачу: ${error.message}`);
      return null;
    }
    const created = sanitizeTask(data);
    setTasks((prev) => [...prev, created]);
    return created;
  };

  const handleSaveCalendar = async (calendar) => {
    if (!currentProjectId) return;
    const { data, error } = await supabase
      .from('project_calendars')
      .upsert(
        {
          project_id: currentProjectId,
          year: Number(calendar.year) || new Date().getFullYear(),
          workdays: calendar.workdays || [1, 2, 3, 4, 5],
          holidays: calendar.holidays || [],
          short_days: calendar.shortDays || calendar.short_days || {},
          source: calendar.source || 'manual',
          updated_by: userId,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'project_id' },
      )
      .select()
      .maybeSingle();
    if (error) {
      setBanner(`Не удалось сохранить календарь: ${error.message}`);
      return null;
    }
    setProjectCalendar(data);
    setBanner('Производственный календарь сохранён.');
    return data;
  };

  const handleSaveBaseline = async (name = 'Базовый план') => {    if (!currentProjectId || tasks.length === 0) return;
    const { data: baseline, error: baselineError } = await supabase
      .from('gantt_baselines')
      .insert({
        project_id: currentProjectId,
        name: name.trim() || 'Базовый план',
        created_by: userId,
      })
      .select()
      .maybeSingle();
    if (baselineError || !baseline) {
      setBanner(`Не удалось сохранить базовый план: ${baselineError?.message || 'нет данных'}`);
      return;
    }

    const snapshots = tasks.map((task) => ({
      baseline_id: baseline.id,
      task_id: task.id,
      start_at: task.start_at || null,
      due_at: task.is_milestone && task.milestone_date ? task.milestone_date : task.due_at || null,
      effort_hours: task.effort_hours ?? null,
    }));
    const { data: baselineTasks, error: itemsError } = await supabase
      .from('gantt_baseline_tasks')
      .insert(snapshots)
      .select();
    if (itemsError) {
      setBanner(`Не удалось сохранить базовый план: ${itemsError.message}`);
      return;
    }

    setGanttBaselines((prev) => [baseline, ...prev]);
    setGanttBaselineTasks((prev) => [...prev, ...(baselineTasks ?? [])]);
    setActiveBaselineId(baseline.id);
    setBanner(`Базовый план «${baseline.name}» зафиксирован.`);
  };

  const handleDeleteBaseline = async (baselineId) => {
    if (!baselineId) return;
    if (!window.confirm('Удалить выбранный базовый план?')) return;
    const { error } = await supabase.from('gantt_baselines').delete().eq('id', baselineId);
    if (error) {
      setBanner(`Не удалось удалить базовый план: ${error.message}`);
      return;
    }
    setGanttBaselines((prev) => prev.filter((baseline) => baseline.id !== baselineId));
    setGanttBaselineTasks((prev) => prev.filter((item) => item.baseline_id !== baselineId));
    setActiveBaselineId((prev) => (prev === baselineId ? null : prev));
  };


  const upcomingMeetingCount = useMemo(() => {
    if (effectiveFeatures.meetings === false) return 0;
    const declined = new Set(
      meetingParticipants
        .filter((item) => item.user_id === userId && item.status === 'declined')
        .map((item) => item.meeting_id),
    );
    return meetings.filter(
      (meeting) => meeting.status === 'scheduled' && !declined.has(meeting.id),
    ).length;
  }, [meetings, meetingParticipants, userId, effectiveFeatures.meetings]);

  const handleCreateMeeting = async ({
    title,
    description,
    external_join_url,
    start_at,
    end_at,
    participantIds = [],
    host_id,
  }) => {
    if (!userId) return false;
    const meetingId = crypto.randomUUID();
    const hostId = host_id || userId;
    const { error } = await supabase
      .from('meetings')
      .insert({
        id: meetingId,
        title,
        description,
        external_join_url: external_join_url || null,
        start_at,
        end_at,
        organizer_id: userId,
        host_id: hostId,
      });

    if (error) {
      setBanner(`Не удалось создать встречу: ${error.message}`);
      return false;
    }

    const inviteIds = [...new Set([...participantIds, hostId])].filter((id) => id !== userId);
    if (inviteIds.length > 0) {
      const { error: inviteError } = await supabase.from('meeting_participants').insert(
        inviteIds.map((id) => ({ meeting_id: meetingId, user_id: id, status: 'invited' })),
      );
      if (inviteError) {
        setBanner(`Встреча создана, но приглашения не отправлены: ${inviteError.message}`);
      }
    }

    await loadMeetings();
    return true;
  };

  const handleUpdateMeeting = async ({
    meetingId,
    title,
    description,
    external_join_url,
    start_at,
    end_at,
    participantIds = [],
    host_id,
  }) => {
    if (!userId) return false;
    const meeting = meetings.find((item) => item.id === meetingId);
    if (!meeting || meeting.organizer_id !== userId) return false;
    const hostId = host_id || meeting.host_id || meeting.organizer_id;

    const { error } = await supabase
      .from('meetings')
      .update({
        title,
        description,
        external_join_url: external_join_url || null,
        start_at,
        end_at,
        host_id: hostId,
      })
      .eq('id', meetingId);
    if (error) {
      setBanner(`Не удалось сохранить встречу: ${error.message}`);
      return false;
    }

    const currentIds = meetingParticipants
      .filter((item) => item.meeting_id === meetingId && item.user_id !== userId)
      .map((item) => item.user_id);
    const nextIds = [...new Set([...participantIds, hostId])].filter((id) => id !== userId);
    const removeIds = currentIds.filter((id) => !nextIds.includes(id));
    const addIds = nextIds.filter((id) => !currentIds.includes(id));

    if (removeIds.length > 0) {
      const { error: removeError } = await supabase
        .from('meeting_participants')
        .delete()
        .eq('meeting_id', meetingId)
        .in('user_id', removeIds);
      if (removeError) {
        setBanner(`Встреча сохранена, но участники не удалены: ${removeError.message}`);
      }
    }

    if (addIds.length > 0) {
      const { error: addError } = await supabase.from('meeting_participants').insert(
        addIds.map((id) => ({ meeting_id: meetingId, user_id: id, status: 'invited' })),
      );
      if (addError) {
        setBanner(`Встреча сохранена, но приглашения не отправлены: ${addError.message}`);
      }
    }

    await loadMeetings();
    return true;
  };

  const handleEnableGuestAccess = async (meetingId) => {
    const { data, error } = await supabase.rpc('enable_meeting_guest_access', {
      p_meeting_id: meetingId,
    });
    if (error) {
      setBanner(`Не удалось открыть гостевой доступ: ${error.message}`);
      return false;
    }
    setSelectedMeeting((prev) =>
      prev?.id === meetingId ? { ...prev, guest_access: true, guest_token: data } : prev,
    );
    await loadMeetings();
    return true;
  };

  const handleDisableGuestAccess = async (meetingId) => {
    const { error } = await supabase.rpc('disable_meeting_guest_access', {
      p_meeting_id: meetingId,
    });
    if (error) {
      setBanner(`Не удалось закрыть гостевой доступ: ${error.message}`);
      return false;
    }
    setSelectedMeeting((prev) =>
      prev?.id === meetingId ? { ...prev, guest_access: false, guest_token: null } : prev,
    );
    await loadMeetings();
    return true;
  };

  const handleOpenTeam = async () => {
    setIsTeamOpen(true);
    const { data, error } = await supabase
      .from('task_status_events')
      .select('*')
      .order('moved_at', { ascending: false })
      .limit(20000);
    setStatusEvents(error ? [] : data ?? []);
  };

  const handleOpenCalendarFeed = async () => {
    const { data, error } = await supabase.rpc('get_or_create_calendar_feed');
    if (error) {
      setBanner(`Не удалось получить ссылку календаря: ${error.message}`);
      return;
    }
    setCalendarFeedToken(data);
    setIsMeetingsOpen(false);
    setIsCalendarFeedOpen(true);
  };

  const handleRespondMeeting = async (meetingId, status) => {
    if (!userId) return false;
    const { error } = await supabase
      .from('meeting_participants')
      .update({ status, responded_at: new Date().toISOString() })
      .eq('meeting_id', meetingId)
      .eq('user_id', userId);
    if (error) {
      setBanner(`Не удалось сохранить ответ: ${error.message}`);
      return false;
    }
    await loadMeetings();
    return true;
  };

  const handleCancelMeeting = async (meetingId) => {
    const { error } = await supabase
      .from('meetings')
      .update({ status: 'cancelled' })
      .eq('id', meetingId);
    if (error) {
      setBanner(`Не удалось отменить встречу: ${error.message}`);
      return false;
    }
    await loadMeetings();
    return true;
  };

  // --- Drag & Drop ---
  const visibleTaskIds = useMemo(() => new Set(visibleTasks.map((task) => task.id)), [visibleTasks]);
  const columnIdSet = useMemo(() => new Set(columns.map((column) => column.id)), [columns]);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor),
  );

  /**
   * Коллизии: сначала ищем карточку под курсором, потом колонку.
   * Без этого пустая область колонки не принимала задачу,
   * а карточка из другой колонки не находилась.
   */
  const collisionDetection = useCallback(
    (args) => {
      const pointerHits = pointerWithin(args);
      if (pointerHits.length > 0) {
        const overTask = pointerHits.find((hit) => visibleTaskIds.has(hit.id));
        if (overTask) return [overTask];
        const overColumn = pointerHits.find((hit) => columnIdSet.has(hit.id));
        if (overColumn) return [overColumn];
        return pointerHits;
      }

      const closest = closestCenter(args);
      const closestTask = closest.find((hit) => visibleTaskIds.has(hit.id));
      return closestTask ? [closestTask] : closest;
    },
    [visibleTaskIds, columnIdSet],
  );

  const handleDragStart = (event) => {
    lastDropRef.current = null;
    setDropPreview(null);
    const task = tasks.find((item) => item.id === event.active.id);
    if (task) setActiveTask(task);
  };

  const resolveDropTarget = (event) => {
    const over = event.over;
    if (!over) return null;
    const overId = String(over.id);
    if (String(event.active.id) === overId) return null;

    if (columnIdSet.has(overId)) {
      return { columnId: overId, overTaskId: null, after: true };
    }

    const overTask = tasks.find((task) => task.id === overId);
    if (!overTask) return null;

    const activeRect = event.active.rect.current?.translated;
    const overRect = over.rect;
    const after =
      activeRect && overRect
        ? activeRect.top + activeRect.height / 2 > overRect.top + overRect.height / 2
        : false;

    return { columnId: overTask.column_id, overTaskId: overTask.id, after };
  };

  const handleDragOver = (event) => {
    const next = resolveDropTarget(event);
    setDropPreview(next);
    lastDropRef.current = next;
  };

  const persistPositions = useCallback(async (updates) => {
    if (updates.length === 0) return true;
    const results = await Promise.all(
      updates.map((update) =>
        supabase
          .from('tasks')
          .update({ column_id: update.column_id, position: update.position })
          .eq('id', update.id),
      ),
    );
    const failed = results.find((result) => result.error);
    if (failed) {
      setBanner(`Не удалось сохранить порядок задач: ${failed.error.message}`);
      return false;
    }
    return true;
  }, []);

  const handleDragEnd = async (event) => {
    if (!canEditCurrentProject) return;
    const { active } = event;
    setActiveTask(null);
    setDropPreview(null);

    const preview = resolveDropTarget(event) || lastDropRef.current;
    lastDropRef.current = null;
    if (!preview) return;

    const activeId = String(active.id);
    const overId = preview.overTaskId || preview.columnId;
    if (!overId || activeId === overId) return;

    const moving = tasks.find((task) => task.id === activeId);
    if (!moving) return;

    const columnsToTaskIds = {};
    boardColumns.forEach((column) => {
      columnsToTaskIds[column.id] = column.tasks.map((task) => task.id);
    });

    const plan = planTaskMove({
      activeId,
      overId,
      isColumnTarget: !preview.overTaskId,
      sourceColumnId: moving.column_id,
      overColumnId: preview.columnId,
      columnsToTaskIds,
      insertAfter: preview.after,
    });
    if (!plan) return;

    // Оптимистичное обновление, затем сохранение; при ошибке — откат через reload
    setTasks((prev) => applyTaskUpdates(prev, plan.updates));
    const ok = await persistPositions(plan.updates);
    if (!ok) await loadData();

    const activeUpdate = plan.updates.find((update) => update.id === activeId);
    if (ok && activeUpdate?.column_id === doneColumnId && moving.recurrence_freq) {
      // Триггер БД уже создал следующую копию — подтягиваем её в состояние
      await loadData();
    }
  };

  // --- CRUD задач ---
  const handleNewTask = (columnId) => {
    if (!canEditCurrentProject) return;
    setDraftKey((key) => key + 1);
    setSelectedTask({
      id: null,
      title: '',
      description: '',
      due_at: null,
      links: [],
      files: [],
      column_id: columnId ?? columns[0]?.id ?? null,
      is_private: filterMode === 'personal',
      priority: 0,
      assignee_id: '',
    });
  };

  /** Перетаскивание задачи в календаре: меняем дату начала и/или срока */
  const handleCalendarTaskDateChange = async (taskId, patch) => {
    if (!canEditCurrentProject) return false;
    const task = tasks.find((item) => item.id === taskId);
    if (!task) return false;

    const payload = {};
    if (supports(taskSchema, 'due_at') && patch.due_at) payload.due_at = patch.due_at;
    if (supports(taskSchema, 'start_at') && patch.start_at) payload.start_at = patch.start_at;
    if (supports(taskSchema, 'date') && patch.due_at) payload.date = String(patch.due_at).slice(0, 10);

    if (Object.keys(payload).length === 0) return false;

    const { data, error } = await supabase
      .from('tasks')
      .update(payload)
      .eq('id', taskId)
      .select()
      .maybeSingle();

    if (error) {
      setBanner(`Не удалось перенести задачу: ${error.message}`);
      return false;
    }

    const updated = sanitizeTask(data) || { ...task, ...payload };
    setTasks((prev) => prev.map((item) => (item.id === taskId ? { ...item, ...updated } : item)));
    return true;
  };

  /** Перенос встречи из календаря: разрешён только организатору (RLS встречи). */
  const handleCalendarMeetingDateChange = async (meetingId, startAt, endAt) => {
    const meeting = meetings.find((item) => item.id === meetingId);
    if (!meeting || !userId || meeting.organizer_id !== userId) return false;
    if (!startAt || !endAt || new Date(endAt) <= new Date(startAt)) return false;

    const { data, error } = await supabase
      .from('meetings')
      .update({ start_at: startAt, end_at: endAt })
      .eq('id', meetingId)
      .select()
      .maybeSingle();

    if (error) {
      setBanner(`Не удалось перенести встречу: ${error.message}`);
      return false;
    }

    const updated = data || { ...meeting, start_at: startAt, end_at: endAt };
    setMeetings((prev) => prev.map((item) => (item.id === meetingId ? { ...item, ...updated } : item)));
    setSelectedMeeting((prev) =>
      prev?.id === meetingId ? { ...prev, ...updated } : prev,
    );
    return true;
  };

  /** Клик по слоту календаря: создаём задачу/встречу на выбранное время */
  const handleCalendarSlot = ({ start, due }) => {
    setDraftKey((key) => key + 1);
    setSelectedTask({
      id: null,
      title: '',
      description: '',
      start_at: start,
      due_at: due,
      links: [],
      files: [],
      column_id: columns[0]?.id ?? null,
      is_private: filterMode === 'personal',
      priority: 0,
      assignee_id: '',
    });
  };

  const handleSaveTask = async (taskToSave, columnId) => {
    if (!userId || !canEditCurrentProject) return;

    const due = taskToSave.due_at || null;
    const isNew = !taskToSave.id;
    const startValue = taskToSave.start_at || (isNew ? new Date().toISOString() : null);
    const effortForActual = Number(taskToSave.effort_hours);
    const progressForActual = Math.max(0, Math.min(100, Number(taskToSave.progress_percent) || 0));
    const computedActualHours =
      Number.isFinite(effortForActual) && effortForActual > 0
        ? Math.round(effortForActual * (progressForActual / 100) * 100) / 100
        : null;

    const payloadBase = {
      title: taskToSave.title.trim(),
      description: taskToSave.description || '',
      links: Array.isArray(taskToSave.links) ? taskToSave.links : [],
      files: Array.isArray(taskToSave.files) ? taskToSave.files : [],
      is_private: Boolean(taskToSave.is_private),
      ...(supports(taskSchema, 'due_at') ? { due_at: due } : {}),
      ...(supports(taskSchema, 'start_at') ? { start_at: startValue } : {}),
      ...(supports(taskSchema, 'date') ? { date: due ? String(due).slice(0, 10) : null } : {}),
      ...(supports(taskSchema, 'priority')
        ? { priority: normalizePriority(taskToSave.priority) }
        : {}),
      ...(supports(taskSchema, 'assignee_id')
        ? { assignee_id: taskToSave.assignee_id || null }
        : {}),
      ...(supports(taskSchema, 'story_points')
        ? {
            story_points:
              taskToSave.story_points === '' || taskToSave.story_points == null
                ? null
                : Math.max(0, Number(taskToSave.story_points)),
          }
        : {}),
      ...(supports(taskSchema, 'progress_percent')
        ? { progress_percent: Math.max(0, Math.min(100, Number(taskToSave.progress_percent) || 0)) }
        : {}),
      ...(supports(taskSchema, 'is_milestone')
        ? { is_milestone: Boolean(taskToSave.is_milestone) }
        : {}),
      ...(supports(taskSchema, 'milestone_date')
        ? { milestone_date: taskToSave.is_milestone ? taskToSave.milestone_date || null : null }
        : {}),
      ...(supports(taskSchema, 'effort_hours')
        ? {
            effort_hours:
              taskToSave.effort_hours === '' || taskToSave.effort_hours == null
                ? null
                : Math.max(0, Number(taskToSave.effort_hours)),
          }
        : {}),
      ...(supports(taskSchema, 'dependency_lag_days')
        ? { dependency_lag_days: Math.max(0, Number(taskToSave.dependency_lag_days) || 0) }
        : {}),
      ...(supports(taskSchema, 'actual_hours')
        ? {
            actual_hours:
              taskToSave.actual_hours === '' || taskToSave.actual_hours == null
                ? computedActualHours
                : Math.max(0, Number(taskToSave.actual_hours)),
          }
        : {}),
      ...(supports(taskSchema, 'sprint_id')
        ? { sprint_id: taskToSave.sprint_id || null }
        : {}),
      ...(supports(taskSchema, 'parent_task_id')
        ? { parent_task_id: taskToSave.parent_task_id || null }
        : {}),
      ...(supports(taskSchema, 'recurrence_freq')
        ? { recurrence_freq: due ? taskToSave.recurrence_freq || null : null }
        : {}),
      ...(supports(taskSchema, 'recurrence_interval')
        ? { recurrence_interval: Math.max(1, Number(taskToSave.recurrence_interval) || 1) }
        : {}),
      ...(supports(taskSchema, 'recurrence_until')
        ? {
            recurrence_until:
              due && taskToSave.recurrence_freq ? taskToSave.recurrence_until || null : null,
          }
        : {}),
    };

    if (!taskToSave.id) {
      const targetColumn = columnId || columns[0]?.id;
      if (!targetColumn) {
        setBanner('Сначала создайте хотя бы одну колонку.');
        return;
      }

      const position = tasks.filter((task) => task.column_id === targetColumn).length;
      const payload = pickFields(
        { ...payloadBase, column_id: targetColumn, position, created_by: userId },
        taskSchema,
      );

      const { data, error } = await supabase.from('tasks').insert([payload]).select().single();
      if (error) {
        setBanner(`Не удалось создать задачу: ${error.message}`);
        return;
      }

      setTasks((prev) => [...prev, sanitizeTask(data)]);
      setSelectedTask(null);
      return sanitizeTask(data);
    }

    const payload = pickFields(payloadBase, taskSchema);
    const { data, error } = await supabase
      .from('tasks')
      .update(payload)
      .eq('id', taskToSave.id)
      .select()
      .maybeSingle();

    if (error) {
      setBanner(`Не удалось сохранить задачу: ${error.message}`);
      return;
    }

    const updated = sanitizeTask(data) || { ...taskToSave, ...payload };
    setTasks((prev) => prev.map((task) => (task.id === updated.id ? { ...task, ...updated } : task)));
    setSelectedTask(null);
    return updated;
  };

  const handleDeleteMeeting = async (meetingId) => {
    const meeting = meetings.find((item) => item.id === meetingId);
    if (!meeting) return false;
    if (meeting.organizer_id !== userId) {
      setBanner('Удалить встречу может только её автор.');
      return false;
    }
    // Сначала убираем файлы записей из приватного Storage, затем саму встречу.
    const { data: recordings } = await supabase
      .from('meeting_recordings')
      .select('path')
      .eq('meeting_id', meetingId);
    const paths = (recordings || []).map((item) => item.path).filter(Boolean);
    if (paths.length > 0) {
      await supabase.storage.from('meeting-recordings').remove(paths);
    }

    const { error } = await supabase.from('meetings').delete().eq('id', meetingId);
    if (error) {
      setBanner(`Не удалось удалить встречу: ${error.message}`);
      return false;
    }
    await loadMeetings();
    setSelectedMeeting(null);
    return true;
  };

  const handleDeleteTask = async (taskId, draft) => {
    if (!canEditCurrentProject) return;
    if (!window.confirm('Переместить задачу в архив? Текущие изменения сохранятся, задачу можно восстановить.')) {
      return;
    }

    const payload = { deleted_at: new Date().toISOString() };
    if (supports(taskSchema, 'deleted_by')) payload.deleted_by = userId;

    // Архивируем вместе с текущими правками из модалки, чтобы изменения
    // не терялись, если пользователь сначала отредактировал задачу.
    if (draft) {
      const due = draft.due_at || null;
      if (draft.title?.trim()) payload.title = draft.title.trim();
      payload.description = draft.description || '';
      payload.links = Array.isArray(draft.links) ? draft.links : [];
      payload.files = Array.isArray(draft.files) ? draft.files : [];
      payload.is_private = Boolean(draft.is_private);
      if (supports(taskSchema, 'due_at')) payload.due_at = due;
      if (supports(taskSchema, 'start_at')) payload.start_at = draft.start_at || null;
      if (supports(taskSchema, 'date')) payload.date = due ? String(due).slice(0, 10) : null;
      if (supports(taskSchema, 'priority')) payload.priority = normalizePriority(draft.priority);
      if (supports(taskSchema, 'assignee_id')) payload.assignee_id = draft.assignee_id || null;
      if (supports(taskSchema, 'recurrence_freq')) {
        payload.recurrence_freq = due ? draft.recurrence_freq || null : null;
      }
      if (supports(taskSchema, 'recurrence_interval')) {
        payload.recurrence_interval = Math.max(1, Number(draft.recurrence_interval) || 1);
      }
      if (supports(taskSchema, 'recurrence_until')) {
        payload.recurrence_until =
          due && draft.recurrence_freq ? draft.recurrence_until || null : null;
      }
    }

    const { data, error } = await supabase
      .from('tasks')
      .update(payload)
      .eq('id', taskId)
      .select()
      .maybeSingle();

    if (error) {
      setBanner(`Не удалось переместить в архив: ${error.message}`);
      return;
    }

    const task = sanitizeTask(data) || tasks.find((item) => item.id === taskId);
    if (task) {
      setArchivedTasks((prev) => [{ ...task, ...payload }, ...prev.filter((item) => item.id !== taskId)]);
      setTasks((prev) => prev.filter((item) => item.id !== taskId));
    }
    setSelectedTask(null);
  };

  const handleRestoreTask = async (taskId) => {
    const archived = archivedTasks.find((task) => task.id === taskId);
    const fallbackColumn =
      columns.find((column) =>
        /^(сделать|к выполнению|todo|to do|бэклог|backlog)$/i.test(String(column.title || '').trim()),
      ) || columns[0];

    if (!fallbackColumn) {
      setBanner('Нельзя восстановить задачу: в проекте нет ни одного этапа.');
      return;
    }

    const targetColumn =
      columns.find((column) => column.id === archived?.column_id) || fallbackColumn;
    const payload = { deleted_at: null, column_id: targetColumn.id };
    if (supports(taskSchema, 'deleted_by')) payload.deleted_by = null;
    if (supports(taskSchema, 'done_at')) payload.done_at = new Date().toISOString();

    const { error } = await supabase.from('tasks').update(payload).eq('id', taskId);
    if (error) {
      setBanner(`Не удалось восстановить задачу: ${error.message}`);
      return;
    }

    if (archived) {
      const position = tasks.filter((task) => task.column_id === targetColumn.id).length;
      await supabase.from('tasks').update({ position }).eq('id', taskId);
      setTasks((prev) => [
        ...prev,
        { ...archived, ...payload, column_id: targetColumn.id, position },
      ]);
      setArchivedTasks((prev) => prev.filter((task) => task.id !== taskId));
    }
  };

  const handleDeleteForever = async (taskId) => {
    if (!window.confirm('Удалить задачу навсегда? Восстановить её будет нельзя.')) return;

    const { error } = await supabase.from('tasks').delete().eq('id', taskId);
    if (error) {
      setBanner(`Не удалось удалить задачу: ${error.message}`);
      return;
    }
    setArchivedTasks((prev) => prev.filter((task) => task.id !== taskId));
  };

  /** Сдвиг/изменение сроков из диаграммы Ганта */
  const handleScheduleChange = async (taskId, next) => {
    if (!next?.start || !next?.finish) return;

    const payload = {};
    if (supports(taskSchema, 'start_at')) payload.start_at = next.start.toISOString();
    if (supports(taskSchema, 'due_at')) payload.due_at = next.finish.toISOString();
    if (supports(taskSchema, 'date')) {
      const finish = next.finish;
      payload.date = `${finish.getFullYear()}-${String(finish.getMonth() + 1).padStart(2, '0')}-${String(finish.getDate()).padStart(2, '0')}`;
    }
    if (Object.keys(payload).length === 0) return;

    const previous = tasks.find((task) => task.id === taskId);
    setTasks((prev) => prev.map((task) => (task.id === taskId ? { ...task, ...payload } : task)));

    const { error } = await supabase.from('tasks').update(payload).eq('id', taskId);
    if (error) {
      setBanner(`Не удалось сохранить сроки задачи: ${error.message}`);
      if (previous) {
        setTasks((prev) => prev.map((task) => (task.id === taskId ? previous : task)));
      }
    }
  };

  // --- Массовое выделение ---
  const exitSelection = () => {
    setSelectionMode(false);
    setSelectedIds(new Set());
  };

  const toggleSelectionMode = () => {
    if (selectionMode) exitSelection();
    else setSelectionMode(true);
  };

  const toggleTaskSelection = (taskId) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(taskId)) next.delete(taskId);
      else next.add(taskId);
      return next;
    });
  };

  const selectAllVisible = () => setSelectedIds(new Set(visibleTasks.map((task) => task.id)));

  const selectColumn = (columnId) => {
    const ids = visibleTasks.filter((task) => task.column_id === columnId).map((task) => task.id);
    setSelectedIds((prev) => {
      const next = new Set(prev);
      const allSelected = ids.length > 0 && ids.every((id) => next.has(id));
      ids.forEach((id) => (allSelected ? next.delete(id) : next.add(id)));
      return next;
    });
  };

  const changeView = useCallback((view) => {
    if (view === 'calendar' && projectFeatures.calendar === false) return;
    if (view === 'gantt' && projectFeatures.gantt === false) return;
    if (view === 'whiteboard' && projectFeatures.whiteboard === false) return;
    if (view === 'wiki' && projectFeatures.wiki === false) return;
    if (view !== 'wiki' && window.location.hash.startsWith('#wiki')) {
      window.history.replaceState({}, '', window.location.pathname + window.location.search);
    }
    setSelectionMode(false);
    setSelectedIds(new Set());
    setCurrentView(view);
  }, [projectFeatures.calendar, projectFeatures.gantt, projectFeatures.whiteboard, projectFeatures.wiki]);

  const requestAccess = async () => {
    const { error } = await supabase.rpc('request_permission', {
      p_context: `Проект «${currentProject?.name || 'без проекта'}»: нужно редактирование`,
    });
    if (error) setBanner(`Не удалось отправить запрос: ${error.message}`);
    else setPermissionRequested(true);
  };

  /** Нижняя навигация мобильного приложения */
  const handleMobileTab = (tab) => {
    if (tab === 'board') {
      changeView('board');
      return;
    }
    if (tab === 'calendar') {
      if (projectFeatures.calendar === false) {
        setBanner('Календарь выключен в настройках проекта или в личных функциях.');
        return;
      }
      changeView('calendar');
      return;
    }
    if (tab === 'chat') {
      if (projectFeatures.chat === false) {
        setBanner('Чат выключен в настройках проекта или в личных функциях.');
        return;
      }
      openChat();
      return;
    }
    if (tab === 'team') {
      handleOpenTeam();
      return;
    }
    setIsMoreOpen(true);
  };

  const mobileActiveTab =
    currentView === 'board' ? 'board' : currentView === 'calendar' ? 'calendar' : 'more';

  const handleMobileRefresh = async () => {
    await loadData();
  };

  // Системная кнопка «Назад»: закрываем верхний слой, затем возвращаемся на доску.
  useEffect(() => {
    if (!isNativeApp() && !FORCED_NATIVE) return undefined;
    return setMobileBackFallback(() => {
      if (typeof window.__wikiBack === 'function' && window.__wikiBack()) return true;
      if (isMoreOpen) {
        setIsMoreOpen(false);
        return true;
      }
      if (selectedTask) {
        setSelectedTask(null);
        return true;
      }
      if (meetingChat) {
        setMeetingChat(null);
        return true;
      }
      if (selectedMeeting) {
        setSelectedMeeting(null);
        return true;
      }
      if (isMeetingModalOpen) {
        setIsMeetingModalOpen(false);
        setEditingMeeting(null);
        return true;
      }
      if (isMeetingsOpen) {
        setIsMeetingsOpen(false);
        return true;
      }
      if (isGanttSprintsOpen) {
        setIsGanttSprintsOpen(false);
        return true;
      }
      if (isGanttScrumOpen) {
        setIsGanttScrumOpen(false);
        return true;
      }
      if (isGanttCalendarOpen) {
        setIsGanttCalendarOpen(false);
        return true;
      }
      if (isCalendarFeedOpen) {
        setIsCalendarFeedOpen(false);
        return true;
      }
      if (isChatOpen) {
        setIsChatOpen(false);
        setChatPeerId(null);
        setChatConversationId(null);
        setChatDraft('');
        return true;
      }
      if (isTeamOpen) {
        setIsTeamOpen(false);
        return true;
      }
      if (isArchiveOpen) {
        setIsArchiveOpen(false);
        return true;
      }
      if (isProjectsOpen) {
        setIsProjectsOpen(false);
        return true;
      }
      if (workflowProject) {
        setWorkflowProject(null);
        return true;
      }
      if (isHelpOpen) {
        setIsHelpOpen(false);
        return true;
      }
      if (isNotificationsOpen) {
        setIsNotificationsOpen(false);
        return true;
      }
      if (isProfileOpen) {
        setIsProfileOpen(false);
        return true;
      }
      if (selectedMember) {
        setSelectedMember(null);
        return true;
      }
      if (isSecretSantaOpen) {
        setIsSecretSantaOpen(false);
        setSecretSantaGameId(null);
        return true;
      }
      if (currentView !== 'board') {
        changeView('board');
        return true;
      }
      return false;
    });
  }, [
    isMoreOpen,
    selectedTask,
    meetingChat,
    selectedMeeting,
    isMeetingModalOpen,
    isMeetingsOpen,
    isGanttSprintsOpen,
    isGanttScrumOpen,
    isGanttCalendarOpen,
    isCalendarFeedOpen,
    isChatOpen,
    isTeamOpen,
    isArchiveOpen,
    isProjectsOpen,
    workflowProject,
    isHelpOpen,
    isNotificationsOpen,
    isProfileOpen,
    selectedMember,
    isSecretSantaOpen,
    currentView,
    changeView,
  ]);

  const handlePersonalFeatureChange = (key, enabled) => {    writePersonalFeature(userId, key, enabled);
    setPersonalFeatureVersion((value) => value + 1);
    if (enabled) return;
    if (key === 'calendar' && currentView === 'calendar') setCurrentView('board');
    if (key === 'gantt' && currentView === 'gantt') setCurrentView('board');
    if (key === 'whiteboard' && currentView === 'whiteboard') setCurrentView('board');
    if (key === 'chat') setIsChatOpen(false);
    if (key === 'meetings') setIsMeetingsOpen(false);
    if (key === 'secret_santa') {
      setIsSecretSantaOpen(false);
      setSecretSantaGameId(null);
    }
  };

  const handleFeatureChange = (key, enabled) => {    setFeatures((prev) => ({ ...prev, [key]: enabled }));
    if (enabled) return;
    if (key === 'calendar' && currentView === 'calendar') setCurrentView('board');
    if (key === 'gantt' && currentView === 'gantt') setCurrentView('board');
    if (key === 'whiteboard' && currentView === 'whiteboard') setCurrentView('board');
    if (key === 'chat') setIsChatOpen(false);
    if (key === 'meetings') {
      setIsMeetingsOpen(false);
      setSelectedMeeting(null);
    }
    if (key === 'projects') setIsProjectsOpen(false);
    if (key === 'secret_santa') {
      setIsSecretSantaOpen(false);
      setSecretSantaGameId(null);
    }
  };

  /** Открыть модуль «Тайный Санта»; gameId — конкретная игра из уведомления */
  const openSecretSanta = (gameId = null) => {
    if (projectFeatures.secret_santa === false) return;
    exitSelection();
    setSecretSantaGameId(gameId);
    setIsSecretSantaOpen(true);
  };

  /** Открыть чат на главной, на диалоге с сотрудником или на конкретном диалоге */
  const openChat = (peerId = null, conversationId = null) => {
    if (effectiveFeatures.chat === false) return;
    exitSelection();
    unlockAudio();
    setChatPeerId(peerId);
    setChatConversationId(conversationId);
    setIsChatOpen(true);
  };

  /** Цитата из задачи → черновик сообщения в чате (получателя выбирает пользователь) */
  const handleQuoteToChat = ({ taskId, title, number, text }) => {
    setSelectedTask(null);
    setChatDraft(buildTaskQuote({ taskId, title, number, text }));
    setChatPeerId(null);
    setChatConversationId(null);
    setIsChatOpen(true);
  };

  /** Клик по цитате в чате → открыть исходную задачу в модалке */
  const handleOpenTaskFromChat = (taskId) => {
    const task = tasks.find((item) => item.id === taskId);
    if (!task) {
      setBanner('Задача из цитаты не найдена или больше недоступна.');
      return;
    }
    setIsChatOpen(false);
    setChatPeerId(null);
    setChatConversationId(null);
    setActiveChatId(null);
    setChatDraft('');
    setSelectedTask(task);
    setDraftKey((value) => value + 1);
  };

  /** Клик по логотипу — всегда на главную (доска, без фильтров и модалок) */
  const goHome = () => {
    setSelectedTask(null);
    setSelectedMember(null);
    setIsProfileOpen(false);
    setIsArchiveOpen(false);
    setIsTeamOpen(false);
    setIsHelpOpen(false);
    setIsChatOpen(false);
    setIsSecretSantaOpen(false);
    setSecretSantaGameId(null);
    setChatPeerId(null);
    setChatConversationId(null);
    setActiveChatId(null);
    setChatDraft('');
    setMemberFilter(null);
    setFilterMode('all');
    setOverdueOnly(false);
    setIsCreateProjectOpen(false);
    setWikiTargetPageId(null);
    if (window.location.hash) {
      window.history.replaceState({}, '', window.location.pathname + window.location.search);
    }
    changeView('home');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleStartCalendar = () => {
    const isAccessible = (project) => project && (
      project.id === MAIN_PROJECT_ID
      || project.owner_id === userId
      || Boolean(projectRoleMap[project.id])
    );
    const target = [projects.find((project) => project.id === currentProjectId), projects.find((project) => project.id !== MAIN_PROJECT_ID && isAccessible(project))]
      .find(isAccessible);
    if (!target) return;
    handleSelectProject(target.id);
    setCurrentView('calendar');
  };

  const changeFilter = (mode) => {
    exitSelection();
    setFilterMode(mode);
    setOverdueOnly(false);
  };

  const toggleOverdue = () => {
    exitSelection();
    setOverdueOnly((current) => !current);
  };

  // Лёгкая WebView-оболочка вызывает эту функцию из Java по кнопке «Назад».
  useEffect(() => {
    if (!FORCED_NATIVE) return undefined;
    const back = () => handleMobileBack();
    window.__kanbanBack = back;
    return () => {
      if (window.__kanbanBack === back) delete window.__kanbanBack;
    };
  }, []);

  // --- Уведомления (чат): всплывашки, звук, браузерные оповещения ---
  const chatViewRef = useRef({ open: false, conversationId: null });
  const profilesRef = useRef(activeProfiles);
  const notificationsRef = useRef(notificationsEnabled);
  const openChatRef = useRef(null);

  useEffect(() => {
    chatViewRef.current = { open: isChatOpen, conversationId: activeChatId };
  }, [isChatOpen, activeChatId]);

  useEffect(() => {
    profilesRef.current = activeProfiles;
  }, [activeProfiles]);

  useEffect(() => {
    notificationsRef.current = notificationsEnabled;
  }, [notificationsEnabled]);

  useEffect(() => {
    openChatRef.current = openChat;
  });

  useEffect(() => {
    const handler = () => unlockAudio();
    window.addEventListener('pointerdown', handler, { once: true });
    return () => window.removeEventListener('pointerdown', handler);
  }, []);

  useEffect(() => {
    if (!userId) return undefined;

    const channel = supabase
      .channel('kanban-chat-notifications')
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'messages' },
        (payload) => {
          const row = payload.new;
          if (!row || row.author_id === userId) return;

          const viewed =
            chatViewRef.current.open &&
            chatViewRef.current.conversationId === row.conversation_id &&
            document.hasFocus();
          if (viewed) return;

          const author = profilesRef.current.find((item) => item.id === row.author_id);
          if (!author) return;
          const preview = stripTaskMarker(row.body) || (row.attachment_name ? 'Файл' : '');
          const toast = {
            id: `toast-${row.id}`,
            title: author?.full_name || 'Сотрудник',
            body: preview,
            color: author?.color,
            avatar: author?.avatar_url,
            initials: initialsOf(author?.full_name),
            conversationId: row.conversation_id,
          };

          if (!chatViewRef.current.open) setChatUnread((value) => value + 1);
          if (!notificationsRef.current) return;

          setToasts((prev) => [...prev.filter((item) => item.id !== toast.id), toast].slice(-3));
          window.setTimeout(() => {
            setToasts((prev) => prev.filter((item) => item.id !== toast.id));
          }, 8000);

          playChime();
          if (document.hidden) {
            showSystemNotification({
              title: toast.title,
              body: preview,
              tag: row.conversation_id,
              onClick: () => openChatRef.current?.(null, row.conversation_id),
            });
          }
        },
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [userId]);

  const handleToggleNotifications = async () => {
    if (notificationsEnabled) {
      setNotificationsEnabled(false);
      try {
        localStorage.setItem('kanban.notifications', 'off');
      } catch {
        // приватный режим — не критично
      }
      return;
    }

    unlockAudio();
    playChime();
    await requestNotifications();
    setNotificationsEnabled(true);
    try {
      localStorage.setItem('kanban.notifications', 'on');
    } catch {
      // приватный режим — не критично
    }
  };

  const handleReadAllNotifications = async () => {
    const readAt = new Date().toISOString();
    setNotifications((prev) =>
      prev.map((notification) =>
        notification.read_at ? notification : { ...notification, read_at: readAt },
      ),
    );
    await markAllNotificationsRead();
  };

  const handleOpenNotifications = () => {
    setIsNotificationsOpen(true);
    handleReadAllNotifications();
  };

  const handleRefreshNotifications = async () => {
    const { notifications: rows } = await fetchNotifications();
    setNotifications(Array.isArray(rows) ? rows : []);
  };

  const handleOpenNotification = async (notification) => {
    setIsNotificationsOpen(false);
    if (!notification.read_at) {
      const readAt = new Date().toISOString();
      setNotifications((prev) =>
        prev.map((item) => (item.id === notification.id ? { ...item, read_at: readAt } : item)),
      );
      await markNotificationRead(notification.id);
    }

    if (notification.kind === 'chat' && notification.conversation_id) {
      openChat(null, notification.conversation_id);
      return;
    }

    if (notification.entity_type === 'wiki_page' && notification.entity_id) {
      if (notification.project_id && notification.project_id !== currentProjectId) {
        handleSelectProject(notification.project_id);
        window.setTimeout(() => {
          setWikiTargetPageId(notification.entity_id);
          setCurrentView('wiki');
        }, 0);
        return;
      }
      setWikiTargetPageId(notification.entity_id);
      changeView('wiki');
      return;
    }

    if ((notification.entity_type === 'secret_santa_game' || notification.entity_type === 'secret_santa') && notification.entity_id) {
      openSecretSanta(notification.entity_id);
      return;
    }

    if (notification.kind === 'meeting' && notification.meeting_id) {
      const meeting =
        meetings.find((item) => item.id === notification.meeting_id) ||
        (
          await supabase
            .from('meetings')
            .select('*')
            .eq('id', notification.meeting_id)
            .maybeSingle()
        ).data;
      if (meeting) handleOpenMeeting(meeting);
      else setBanner('Встреча из уведомления не найдена.');
      return;
    }

    if (notification.task_id) {
      const task =
        tasks.find((item) => item.id === notification.task_id) ||
        (
          await supabase
            .from('tasks')
            .select('*')
            .eq('id', notification.task_id)
            .maybeSingle()
        ).data;
      if (task) setSelectedTask(task);
      else setBanner('Задача из уведомления не найдена или уже удалена.');
      return;
    }

    if (notification.kind === 'project') {
      setIsProjectsOpen(true);
    }
  };

  /** Применяет патчи к выбранным задачам и сохраняет их в базе */
  const applyBulkPatch = async (ids, buildPatch) => {
    const patches = new Map();
    ids.forEach((id) => {
      const patch = buildPatch(id);
      if (patch) patches.set(id, patch);
    });
    if (patches.size === 0) return true;

    setTasks((prev) =>
      prev.map((task) => (patches.has(task.id) ? { ...task, ...patches.get(task.id) } : task)),
    );

    const results = await Promise.all(
      [...patches.entries()].map(([id, patch]) => supabase.from('tasks').update(patch).eq('id', id)),
    );
    const failed = results.find((result) => result.error);
    if (failed) {
      setBanner(`Не удалось применить изменения: ${failed.error.message}`);
      await loadData();
      return false;
    }
    return true;
  };

  const handleBulkMove = async (columnId) => {
    if (!columnId || selectedIds.size === 0) return;
    const ids = [...selectedIds];
    const base = tasks.filter((task) => task.column_id === columnId).length;
    let index = 0;
    const ok = await applyBulkPatch(ids, () => {
      const patch = { column_id: columnId, position: base + index };
      index += 1;
      return patch;
    });
    if (ok) setSelectedIds(new Set());
    if (ok && columnId === doneColumnId && tasks.some((task) => ids.includes(task.id) && task.recurrence_freq)) {
      // После завершения повторяющихся задач появляется следующая копия
      await loadData();
    }
  };

  const handleBulkAssign = async (assigneeId) => {
    if (!supports(taskSchema, 'assignee_id')) {
      setBanner('Назначение исполнителей включится после миграции БД (колонка tasks.assignee_id).');
      return;
    }
    const ok = await applyBulkPatch([...selectedIds], () => ({ assignee_id: assigneeId || null }));
    if (ok) setSelectedIds(new Set());
  };

  const handleBulkPriority = async (priority) => {
    if (!supports(taskSchema, 'priority')) {
      setBanner('Приоритет включится после миграции БД (колонка tasks.priority).');
      return;
    }
    const ok = await applyBulkPatch([...selectedIds], () => ({ priority }));
    if (ok) setSelectedIds(new Set());
  };

  const handleBulkArchive = async () => {
    if (selectedIds.size === 0) return;
    if (!window.confirm(`Переместить в архив ${selectedIds.size} задач?`)) return;

    const ids = [...selectedIds];
    const payload = { deleted_at: new Date().toISOString() };
    if (supports(taskSchema, 'deleted_by')) payload.deleted_by = userId;

    const moving = tasks.filter((task) => ids.includes(task.id));
    setArchivedTasks((prev) => [...moving.map((task) => ({ ...task, ...payload })), ...prev]);
    setTasks((prev) => prev.filter((task) => !ids.includes(task.id)));
    setSelectedIds(new Set());

    const results = await Promise.all(
      ids.map((id) => supabase.from('tasks').update(payload).eq('id', id)),
    );
    const failed = results.find((result) => result.error);
    if (failed) {
      setBanner(`Не удалось отправить в архив: ${failed.error.message}`);
      await loadData();
    }
  };

  // Esc выходит из режима выделения
  useEffect(() => {
    if (!selectionMode) return undefined;
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        setSelectionMode(false);
        setSelectedIds(new Set());
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [selectionMode]);

  const handleLogout = async () => {
    await supabase.auth.signOut();
    setSession(null);
    setProfile(null);
    setAllProfiles([]);
    setColumns([]);
    setTasks([]);
    setArchivedTasks([]);
    setSelectedTask(null);
    setProjectsReady(false);
    setLoading(true);
    setMemberFilter(null);
    setLoading(true);
  };

  const handleResetMemberPassword = async (member) => {
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session?.access_token) {
        setBanner('Сессия истекла. Войдите заново.');
        return false;
      }
      const response = await fetch('/api/admin/password-reset', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({ user_id: member.id }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        setBanner(payload.message || 'Не удалось создать ссылку сброса пароля.');
        return false;
      }
      setPasswordResetInfo({
        link: payload.link,
        email: payload.email || member.work_email || '',
        name: member.full_name || '',
      });
      return true;
    } catch (error) {
      setBanner(`Не удалось создать ссылку сброса: ${error.message}`);
      return false;
    }
  };

  const handleProfileUpdated = (updated, meta = {}) => {
    const next = { ...updated };

    // Telegram: до миграции храним в браузере, после — в profiles.telegram
    if (meta.telegram !== undefined) {
      if (meta.localOnly) {
        next.telegram = meta.telegram || null;
        setLocalTelegram(userId, meta.telegram || '');
      } else {
        clearLocalTelegram(userId);
      }
    }

    setProfile(next);
    setAllProfiles((prev) =>
      prev.some((item) => item.id === next.id)
        ? prev.map((item) => (item.id === next.id ? { ...item, ...next } : item))
        : [...prev, next],
    );
    setProfileSchema((prev) => mergeFields(prev, collectFields([next])));
  };

  const handleDeleteMember = async (memberId, reason = '') => {
    const { error } = await supabase.rpc('delete_member', {
      p_member_id: memberId,
      p_reason: reason.trim() || null,
    });
    if (error) {
      setBanner(`Не удалось удалить сотрудника: ${error.message}`);
      return false;
    }
    const now = new Date().toISOString();
    setAllProfiles((prev) => prev.map((item) => (item.id === memberId
      ? { ...item, is_active: false, deleted_at: now, deleted_reason: reason.trim() || null, deleted_by: userId }
      : item)));
    setSelectedMember((prev) => (prev?.id === memberId
      ? { ...prev, is_active: false, deleted_at: now, deleted_reason: reason.trim() || null, deleted_by: userId }
      : prev));
    setBanner('Сотрудник удалён. Восстановить можно в «Команда → Удалённые».');
    return true;
  };

  const handleRestoreMember = async (memberId, role = null) => {
    const { error } = await supabase.rpc('restore_member', {
      p_member_id: memberId,
      p_role: role || null,
    });
    if (error) {
      setBanner(`Не удалось восстановить сотрудника: ${error.message}`);
      return false;
    }
    setAllProfiles((prev) => prev.map((item) => (item.id === memberId
      ? { ...item, is_active: true, deleted_at: null, deleted_reason: null, deleted_by: null, role: role || item.role }
      : item)));
    setSelectedMember((prev) => (prev?.id === memberId
      ? { ...prev, is_active: true, deleted_at: null, deleted_reason: null, deleted_by: null, role: role || prev.role }
      : prev));
    setBanner('Сотрудник восстановлен.');
    return true;
  };

  /** Смена роли сотрудника — через серверную проверку иерархии. */
  const handleRoleChange = async (memberId, role, until = null) => {
    const previous = allProfiles.find((item) => item.id === memberId);
    if (!previous) return;
    if (previous.role === role && !until && !previous.acting_until) return;

    const nextUntil = role === 'deputy' ? (until || null) : null;
    const nextPatch = { role, acting_until: nextUntil };
    setRoleSaving(true);
    setAllProfiles((prev) => prev.map((item) => (item.id === memberId ? { ...item, ...nextPatch } : item)));
    setSelectedMember((prev) => (prev?.id === memberId ? { ...prev, ...nextPatch } : prev));
    if (memberId === userId) setProfile((prev) => (prev ? { ...prev, ...nextPatch } : prev));

    const { error } = await supabase.rpc('assign_role', {
      p_user_id: memberId,
      p_role_key: role,
      p_until: nextUntil,
    });

    if (error) {
      setAllProfiles((prev) => prev.map((item) => (item.id === memberId ? previous : item)));
      setSelectedMember((prev) => (prev?.id === memberId ? previous : prev));
      if (memberId === userId) setProfile((prev) => (prev ? { ...prev, role: previous.role, acting_until: previous.acting_until } : prev));
      const hint =
        error.code === '42501'
          ? ' Нужны права на управление ролями и миграция 034.'
          : '';
      setBanner(`Не удалось изменить роль: ${error.message}.${hint}`);
    } else {
      await refreshRoles();
    }

    setRoleSaving(false);
  };

  if (isVkAuth) return <VkAuthPage />;

  if (isMobilePrototype) return <MobilePrototype />;

  if (publicWikiToken) {
    return (
      <Suspense fallback={<ViewFallback />}>
        <WikiPublicPage token={publicWikiToken} />
      </Suspense>
    );
  }

  if (isMobilePreview) return <Suspense fallback={<ViewFallback />}><MobilePreview /></Suspense>;

  if (guestToken) return <GuestMeetingPage token={guestToken} />;

  if (passwordRecovery) return <ResetPasswordPage />;

  if (!session) return <LoginPage />;

  if (!projectsReady) {
    return (
      <div className="app-bg flex min-h-screen flex-col items-center justify-center gap-3">
        <Loader2 size={28} className="animate-spin text-indigo-500" />
        <p className="text-sm font-medium text-slate-600 dark:text-slate-300">Загрузка стартовой страницы…</p>
      </div>
    );
  }

  if (loading && currentView !== 'home') {
    return (
      <div className="app-bg flex min-h-screen flex-col items-center justify-center gap-3">
        <Loader2 size={28} className="animate-spin text-indigo-500" />
        <p className="text-sm font-medium text-slate-600 dark:text-slate-300">Загрузка данных из базы…</p>
      </div>
    );
  }

  if (roomToken) {
    return (
      <MeetingRoomPage
        token={roomToken}
        projectId={currentProjectId}
        projects={projects}
        profile={profile}
        userEmail={userEmail}
        currentUserId={userId}
        members={activeProfiles}
        onExit={() => window.location.assign('/')}
      />
    );
  }

  return (
    <div className={`app-bg ${isMobile ? 'mobile-shell' : 'flex min-h-screen flex-col'}`}>
      {isMobile ? (
        <MobileHeader
          project={currentProject}
          profile={profile}
          user={session.user}
          notificationsCount={unreadNotificationCount}
          onProjectsClick={() => setIsProjectsOpen(true)}
          onNotificationsClick={handleOpenNotifications}
          onProfileClick={() => setIsProfileOpen(true)}
          onHome={goHome}
        />
      ) : (
      <Header
        layout={headerLayout}
        theme={theme}
        onToggleTheme={toggleTheme}
        currentView={currentView}
        onViewChange={changeView}
        onLogout={handleLogout}
        user={session.user}
        profile={profile}
        onProfileClick={() => setIsProfileOpen(true)}
        filterMode={filterMode}
        onFilterChange={changeFilter}
        onArchiveClick={() => setIsArchiveOpen(true)}
        onTeamClick={handleOpenTeam}
        onChatClick={() => openChat()}
        onMeetingsClick={() => setIsMeetingsOpen(true)}
        meetingsCount={upcomingMeetingCount}
        meetingsEnabled={meetingsSupported}
        onSecretSantaClick={() => openSecretSanta()}
        onHelpClick={() => setIsHelpOpen(true)}
        chatUnread={chatUnread}
        notificationsEnabled={notificationsEnabled}
        notificationsCount={unreadNotificationCount}
        onNotificationsClick={handleOpenNotifications}
        onToggleNotifications={handleToggleNotifications}
        onHome={goHome}
        project={currentProject}
        onProjectsClick={() => setIsProjectsOpen(true)}
        features={projectFeatures}
        teamCount={activeProfiles.length}
        memberFilter={memberFilter}
        onClearMemberFilter={() => setMemberFilter(null)}
        overdueOnly={overdueOnly}
        onClearOverdue={() => setOverdueOnly(false)}
      />
      )}

      {isOffline && (
        <div className="mobile-offline" role="status">
          <WifiOff size={14} />
          <span className="flex-1">Нет интернета — показана сохранённая версия приложения. Данные могут быть неактуальны.</span>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="rounded-md bg-white/15 px-2 py-0.5 text-[0.65rem] font-semibold text-white transition hover:bg-white/25"
          >
            Обновить
          </button>
        </div>
      )}

      {oauthNotice && (
        <div className="mx-auto mt-3 w-full max-w-[1800px] px-4 sm:px-6">
          <div className="flex items-start gap-2 rounded-2xl border border-amber-400/50 bg-amber-400/15 px-3 py-2 text-xs text-amber-900 backdrop-blur dark:text-amber-200">
            <AlertTriangle size={14} className="mt-0.5 shrink-0" />
            <span className="flex-1">{oauthNotice}</span>
            <button
              type="button"
              onClick={() => setOauthNotice('')}
              className="rounded p-0.5 transition hover:bg-amber-500/20"
              title="Скрыть"
            >
              <X size={13} />
            </button>
          </div>
        </div>
      )}

      {banner && (
        <div className="mx-auto mt-3 w-full max-w-[1800px] px-4 sm:px-6">
          <div className="flex items-start gap-2 rounded-2xl border border-rose-400/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-700 backdrop-blur dark:text-rose-300">
            <AlertTriangle size={14} className="mt-0.5 shrink-0" />
            <span className="flex-1">{banner}</span>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="rounded px-1.5 py-0.5 text-[0.65rem] font-semibold transition hover:bg-rose-500/15"
              title="Обновить страницу"
            >
              Обновить
            </button>
            <button
              type="button"
              onClick={() => setBanner('')}
              className="rounded p-0.5 transition hover:bg-rose-500/20"
              title="Скрыть"
            >
              <X size={13} />
            </button>
          </div>
        </div>
      )}

      {!isMobile && headerLayout === 'centered' && currentView !== 'home' && currentView !== 'board' && (
        <div className="project-context-bar mx-auto w-full max-w-[1800px] px-4 pt-3 sm:px-6">
          <ProjectSwitcher
            project={currentProject}
            onClick={() => setIsProjectsOpen(true)}
            variant="bar"
          />
        </div>
      )}

      <main
        className={
          isMobile
            ? `mobile-main ${
                currentView === 'board' || currentView === 'calendar'
                  ? 'mobile-main-fixed'
                  : 'mobile-main-scroll'
              }`
            : 'flex-1 px-4 py-4 sm:px-6'
        }
      >
        {currentView === 'home' && (
          <StartPage
            profile={profile}
            userId={userId}
            projects={projects}
            members={activeProfiles}
            projectRoleMap={projectRoleMap}
            features={effectiveFeatures}
            santaGames={santaCalendarGames}
            currentRole={profile?.role || 'member'}
            onCreateProject={() => setIsCreateProjectOpen(true)}
            onOpenProject={handleSelectProject}
            onOpenProjects={() => setIsProjectsOpen(true)}
            onOpenSanta={openSecretSanta}
            onOpenCalendar={handleStartCalendar}
            onOpenTeam={handleOpenTeam}
            onOpenChat={() => openChat()}
            onOpenWiki={() => {
              if (projectFeatures.wiki === false) {
                setBanner('Вики выключена в настройках проекта или в функциональных флагах.');
                return;
              }
              changeView('wiki');
            }}
            onOpenPoll={(pollId) => { setPollInitialId(pollId || null); setIsPollsOpen(true); }}
          />
        )}

        {isMobile && (currentView === 'gantt' || currentView === 'whiteboard') && (
          <div className="mobile-subpage-bar">
            <button type="button" onClick={() => changeView('board')}>
              <ArrowLeft size={16} /> Доска
            </button>
            <span>{currentView === 'gantt' ? 'Диаграмма Ганта' : 'Доска проекта'}</span>
          </div>
        )}

        {!isMobile && currentView === 'board' && !canEditCurrentProject && (
          <div className="mx-auto mb-3 w-full max-w-[1800px] px-4 sm:px-6">
            <div className="flex items-start gap-2 rounded-2xl border border-amber-400/50 bg-amber-400/15 px-3 py-2 text-xs text-amber-900 backdrop-blur dark:text-amber-200">
              <AlertTriangle size={14} className="mt-0.5 shrink-0" />
              <span>
                <strong>Только чтение.</strong> В этом проекте вы можете просматривать задачи, но не менять их.
                Редактирование доступно участникам проекта, руководителю, заму руководителя и администратору.
              </span>
              {permissionRequested ? (
                <span className="ml-auto shrink-0 rounded-full bg-emerald-500/15 px-2 py-1 text-[0.62rem] font-semibold text-emerald-700 dark:text-emerald-300">
                  Запрос отправлен
                </span>
              ) : (
                <button type="button" onClick={requestAccess} className="glass-btn ml-auto shrink-0 !px-2 !py-1 !text-[0.62rem]">
                  Запросить права
                </button>
              )}
            </div>
          </div>
        )}

        {currentView === 'board' && isMobile && (
          <MobileBoard
            columns={boardColumns}
            numberById={numberById}
            authorById={authorById}
            taskFeatures={taskFeatures}
            readOnly={!canEditCurrentProject}
            stats={stats}
            filterMode={filterMode}
            onFilterChange={changeFilter}
            overdueOnly={overdueOnly}
            onToggleOverdue={toggleOverdue}
            memberFilter={memberFilter}
            onClearMemberFilter={() => setMemberFilter(null)}
            onOpenTask={setSelectedTask}
            onNewTask={handleNewTask}
            onRefresh={handleMobileRefresh}
            onRequestAccess={requestAccess}
            permissionRequested={permissionRequested}
          />
        )}

        {currentView === 'board' && !isMobile && (
          <DndContext
            sensors={canEditCurrentProject ? sensors : []}
            collisionDetection={collisionDetection}
            onDragStart={handleDragStart}
            onDragOver={handleDragOver}
            onDragEnd={handleDragEnd}
            onDragCancel={() => {
              setActiveTask(null);
              setDropPreview(null);
              lastDropRef.current = null;
            }}
          >
            <div className="mx-auto flex max-w-[1800px] flex-col gap-3">
              <div className={`${headerLayout === 'centered' ? 'board-context-row' : 'flex flex-wrap items-center'} gap-2 text-[0.7rem] text-slate-500 dark:text-slate-400`}>
                {headerLayout === 'centered' && features.projects !== false && (
                  <ProjectSwitcher
                    project={currentProject}
                    onClick={() => setIsProjectsOpen(true)}
                    variant="bar"
                  />
                )}
                <div className="flex flex-wrap items-center gap-2">
                <span className="glass-chip">
                  <ListChecks size={11} /> Задач: {overdueOnly ? `${visibleTasks.length} из ${stats.total}` : stats.total}
                </span>
                <button
                  type="button"
                  onClick={toggleOverdue}
                  disabled={!overdueOnly && stats.overdue === 0}
                  className={`glass-chip cursor-pointer transition ${
                    overdueOnly
                      ? '!border-rose-400/70 !bg-rose-500/15 !text-rose-700 ring-1 ring-rose-400/40 dark:!text-rose-200'
                      : 'hover:border-rose-400/60 hover:!text-rose-700 dark:hover:!text-rose-200'
                  } disabled:cursor-default disabled:opacity-50`}
                  title={
                    overdueOnly
                      ? 'Показать все задачи — сбросить фильтр просроченных'
                      : 'Показать только просроченные задачи'
                  }
                  aria-pressed={overdueOnly}
                >
                  <AlarmClock size={11} /> Просрочено: {stats.overdue}
                  {overdueOnly && <X size={11} />}
                </button>
                <button
                  type="button"
                  onClick={() => changeFilter('personal')}
                  className={`glass-chip cursor-pointer transition ${
                    filterMode === 'personal'
                      ? '!border-indigo-400/70 !bg-indigo-500/15 !text-indigo-700 dark:!text-indigo-200'
                      : 'hover:border-indigo-400/60 hover:!text-indigo-700 dark:hover:!text-indigo-200'
                  }`}
                  title="Показать только мои личные задачи"
                >
                  <UserRound size={11} /> Личных: {stats.personal}
                </button>
                <button
                  type="button"
                  onClick={() => changeFilter('mine')}
                  className={`glass-chip cursor-pointer transition ${
                    filterMode === 'mine'
                      ? '!border-emerald-400/70 !bg-emerald-500/15 !text-emerald-700 dark:!text-emerald-200'
                      : 'hover:border-emerald-400/60 hover:!text-emerald-700 dark:hover:!text-emerald-200'
                  }`}
                  title="Показать задачи, где вы исполнитель или ответственный"
                >
                  <UserCheck size={11} /> Мои задачи: {stats.mine}
                </button>

                <button
                  type="button"
                  onClick={toggleSelectionMode}
                  className={`glass-btn !px-2.5 !py-1 !text-[0.7rem] ${
                    selectionMode ? 'glass-btn-primary' : ''
                  }`}
                  title="Режим массового выделения задач"
                >
                  <CheckSquare size={13} />
                  {selectionMode ? 'Выделение включено' : 'Выделить'}
                </button>

                </div>
                <span className={`${headerLayout === 'centered' ? 'board-context-hint' : 'ml-auto'} hidden items-center gap-1.5 sm:flex`}>
                  {selectionMode ? (
                    <>
                      <CheckSquare size={12} /> Кликните по карточке, чтобы выделить задачу
                    </>
                  ) : (
                    <>
                      <LayoutGrid size={12} /> Перетащите карточку, чтобы изменить колонку или рейтинг
                    </>
                  )}
                </span>
              </div>

              {columns.length === 0 ? (
                <div className="glass mx-auto mt-8 w-full max-w-md rounded-3xl p-8 text-center">
                  <LayoutGrid size={28} className="mx-auto mb-2 text-indigo-500" />
                  <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">Колонок пока нет</p>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    Добавьте записи в таблицу <code>columns</code> — например: «Сделать», «В работе», «Готово».
                  </p>
                </div>
              ) : (
                <div className="scrollbar-slim overflow-x-auto pb-4">
                  <div className="mx-auto flex w-max items-start gap-4">
                    {boardColumns.map((column, index) => (
                      <Column
                        key={column.id}
                        column={column}
                        tasks={column.tasks}
                        index={index}
                        numberById={numberById}
                        authorById={authorById}
                        selectionMode={selectionMode}
                        selectedIds={selectedIds}
                        onTaskClick={setSelectedTask}
                        onAddNewTask={() => handleNewTask(column.id)}
                        onDeleteTask={handleDeleteTask}
                        onToggleSelect={toggleTaskSelection}
                        onSelectColumn={selectColumn}
                        dropPreview={dropPreview}
                        taskFeatures={taskFeatures}
                        relationCountByTask={relationCountByTask}
                        readOnly={!canEditCurrentProject}
                        canReorder={canManageCurrentProject}
                        isColumnDragging={draggedColumnId === column.id}
                        isColumnDragOver={columnDragOverId === column.id}
                        onColumnDragStart={handleColumnDragStart}
                        onColumnDragEnd={clearColumnDrag}
                        onColumnDragOver={handleColumnDragOver}
                        onColumnDrop={handleColumnDrop}
                      />
                    ))}
                  </div>
                </div>
              )}
            </div>

            <DragOverlay dropAnimation={null}>
              {activeTask ? (
                <div className="w-[19rem]">
                  <TaskCardView
                    task={activeTask}
                    number={numberById.get(activeTask.id)}
                    author={authorById.get(activeTask.created_by)}
                    assignee={activeTask.assignee_id ? authorById.get(activeTask.assignee_id) : null}
                    isOverlay
                    taskFeatures={taskFeatures}
                    relationsCount={relationCountByTask.get(activeTask.id) || 0}
                  />
                </div>
              ) : null}
            </DragOverlay>
          </DndContext>
        )}

        {currentView === 'calendar' && (
          <Suspense fallback={<ViewFallback />}>
          <CalendarView
            tasks={visibleTasks}
            meetings={projectFeatures.meetings === false ? [] : meetings}
            santaEvents={santaCalendarEvents}
            numberById={numberById}
            onTaskClick={setSelectedTask}
            onMeetingClick={handleOpenMeeting}
            onSantaClick={(gameId) => openSecretSanta(gameId)}
            onSlotSelect={handleCalendarSlot}
            onTaskDateChange={handleCalendarTaskDateChange}
            onMeetingDateChange={handleCalendarMeetingDateChange}
            currentUserId={userId}
            compact={isMobile}
          />
          </Suspense>
        )}

        {currentView === 'gantt' && projectFeatures.gantt !== false && (
          <Suspense fallback={<ViewFallback />}>
          <GanttView
            tasks={visibleTasks}
            columns={columns}
            authorById={authorById}
            numberById={numberById}
            onTaskClick={setSelectedTask}
            onScheduleChange={handleScheduleChange}
            canEditSchedule={canEditGantt}
            project={currentProject}
            sprints={ganttSprints}
            dependencies={taskDependencies}
            baselines={ganttBaselines}
            baselineTasks={ganttBaselineTasks}
            activeBaselineId={activeBaselineId}
            onSelectBaseline={setActiveBaselineId}
            doneColumnId={doneColumnId}
            canManageProject={
              ['admin', 'manager', 'deputy'].includes(profile?.role) ||
              currentProject?.owner_id === userId
            }
            onProjectSettingsChange={handleGanttSettingsChange}
            onSaveBaseline={handleSaveBaseline}
            onDeleteBaseline={handleDeleteBaseline}
            onSprintsClick={() => setIsGanttSprintsOpen(true)}
            onScrumClick={() => setIsGanttScrumOpen(true)}
            onCalendarClick={() => setIsGanttCalendarOpen(true)}
            calendar={projectCalendar}
            hoursByUser={memberHoursByUser}
          />
          </Suspense>
        )}

        {currentView === 'whiteboard' && currentProject && projectFeatures.whiteboard !== false && (
          <ErrorBoundary onReset={() => setCurrentView('board')}>
            <Suspense fallback={<ViewFallback />}>
            <WhiteboardView
              project={currentProject}
              userId={userId}
              profile={profile}
              authorById={authorById}
              tasks={tasks}
              numberById={numberById}
              onOpenTask={handleOpenTaskFromChat}
              canManageProject={
                ['admin', 'manager', 'deputy'].includes(profile?.role) ||
                currentProject.owner_id === userId
              }
            />
            </Suspense>
          </ErrorBoundary>
        )}

        {currentView === 'wiki' && (
          projectFeatures.wiki !== false ? (
            <ErrorBoundary onReset={() => setCurrentView('board')}>
              <Suspense fallback={<ViewFallback />}>
                <WikiView
                  project={currentProject}
                  userId={userId}
                  profile={profile}
                  members={activeProfiles}
                  canEditProject={canEditCurrentProject}
                  isMobile={isMobile}
                  targetPageId={wikiTargetPageId}
                  onTargetHandled={() => setWikiTargetPageId(null)}
                />
              </Suspense>
            </ErrorBoundary>
          ) : (
            <div className="glass mx-auto mt-8 w-full max-w-lg rounded-3xl p-6 text-center">
              <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
                Вики выключена
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Модуль отключён в настройках проекта или в функциональных флагах.
              </p>
              <button
                type="button"
                className="glass-btn glass-btn-primary mt-4"
                onClick={() => setCurrentView('board')}
              >
                На доску
              </button>
            </div>
          )
        )}
      </main>

      {currentView === 'board' && selectionMode && !isMobile && (
        <BulkActions
          count={selectedIds.size}
          total={visibleTasks.length}
          columns={columns}
          members={activeProfiles}
          canAssign={supports(taskSchema, 'assignee_id')}
          canPriority={supports(taskSchema, 'priority')}
          onSelectAll={selectAllVisible}
          onClear={() => setSelectedIds(new Set())}
          onExit={exitSelection}
          onMove={handleBulkMove}
          onAssign={handleBulkAssign}
          onPriority={handleBulkPriority}
          onArchive={handleBulkArchive}
        />
      )}

      {selectedTask && (
        <TaskDetailModal
          key={selectedTask.id || `new-${draftKey}`}
          isOpen
          onClose={() => setSelectedTask(null)}
          task={selectedTask}
          readOnly={!canEditCurrentProject}
          number={selectedTask.id ? numberById.get(selectedTask.id) : undefined}
          onSaveTask={handleSaveTask}
          onDeleteTask={handleDeleteTask}
          allProfiles={activeProfiles}
          allowedFields={taskSchema}
          currentUserId={userId}
          onQuoteToChat={handleQuoteToChat}
          columns={columns}
          storyPointsEnabled={currentProject?.story_points_enabled === true}
          methodology={currentProject?.methodology || 'waterfall'}
          sprints={ganttSprints}
          taskOptions={tasks}
          dependencyIds={
            selectedTask.id
              ? taskDependencies
                  .filter((item) => item.task_id === selectedTask.id)
                  .map((item) => item.depends_on_task_id)
              : []
          }
          dependencyLinks={
            selectedTask.id
              ? taskDependencies
                  .filter((item) => item.task_id === selectedTask.id)
                  .map((item) => ({
                    id: item.depends_on_task_id,
                    relation_type: item.relation_type || 'FS',
                    lag_days: Number(item.lag_days) || 0,
                  }))
              : []
          }
          relatedTaskIds={
            selectedTask.id
              ? taskRelations
                  .filter((item) => item.task_id === selectedTask.id)
                  .map((item) => item.related_task_id)
              : []
          }
          checklistItems={selectedTask.id ? checklistByTask[selectedTask.id] || [] : []}
          subtasks={
            selectedTask.id
              ? tasks.filter((task) => task.parent_task_id === selectedTask.id && !task.deleted_at)
              : []
          }
          parentTask={
            selectedTask.parent_task_id
              ? tasks.find((task) => task.id === selectedTask.parent_task_id) || null
              : null
          }
          onAddSubtask={handleAddSubtask}
          onSaveChecklist={handleSaveChecklist}
          canManageLag={
            ['admin', 'manager', 'deputy'].includes(profile?.role) ||
            currentProject?.owner_id === userId
          }
          taskFeatures={taskFeatures}
          onSaveRelations={handleSaveRelations}
          onSaveDependencies={handleSaveDependencies}
          onOpenExistingTask={(taskId) => {
            const existing = tasks.find((item) => item.id === taskId);
            if (existing) setSelectedTask(existing);
          }}
        />
      )}

      {welcomePasswordOpen && (
        <WelcomePasswordModal
          isOpen={welcomePasswordOpen}
          onDone={() => {
            setWelcomePasswordOpen(false);
            window.history.replaceState({}, '', window.location.pathname);
          }}
        />
      )}

      {isProfileOpen && (
        <ProfileModal
          isOpen
          onClose={() => setIsProfileOpen(false)}
          profile={profile}
          user={session.user}
          allowedFields={profileSchema}
          onUpdateProfile={handleProfileUpdated}
        />
      )}

      {isPollsOpen && (
        <PollsModal
          isOpen
          initialPollId={pollInitialId}
          onClose={() => { setIsPollsOpen(false); setPollInitialId(null); }}
          currentUserId={userId}
          currentRole={profile?.role || 'member'}
          members={activeProfiles}
        />
      )}

      <AdminPasswordResetModal
        isOpen={Boolean(passwordResetInfo)}
        reset={passwordResetInfo}
        onClose={() => setPasswordResetInfo(null)}
      />

      <ArchiveModal
        isOpen={isArchiveOpen}
        onClose={() => setIsArchiveOpen(false)}
        archivedTasks={archivedVisible}
        onRestore={handleRestoreTask}
        onDeleteForever={handleDeleteForever}
        authorById={authorById}
        numberById={numberById}
        currentUserId={userId}
      />

      {isProjectsOpen && (
        <ProjectsModal
          projects={projects}
          trashedProjects={trashedProjects}
          projectNotices={projectNotices}
          currentProjectId={currentProjectId}
          projectRole={projectRoleMap[currentProjectId] || null}
          currentRole={profile?.role || 'member'}
          currentUserId={userId}
          members={activeProfiles}
          onClose={() => setIsProjectsOpen(false)}
          onSelect={handleSelectProject}
          onCreated={handleProjectCreated}
          onDeleteProject={handleDeleteProject}
          onRestoreProject={handleRestoreProject}
          onMarkNoticeRead={handleMarkProjectNoticeRead}
          onManageWorkflow={handleManageWorkflow}
          onUpdateSettings={handleGanttSettingsChange}
        />
      )}

      {isCreateProjectOpen && (
        <ProjectCreateWizard
          onClose={() => setIsCreateProjectOpen(false)}
          onCreated={handleProjectCreated}
        />
      )}

      {workflowProject && (
        <ProjectWorkflowModal
          project={workflowProject}
          members={activeProfiles}
          onBack={() => {
            setWorkflowProject(null);
            setIsProjectsOpen(true);
          }}
          onClose={() => setWorkflowProject(null)}
          onChanged={loadData}
        />
      )}

      <TeamModal
        isOpen={isTeamOpen}
        onClose={() => setIsTeamOpen(false)}
        members={allProfiles}
        currentUserId={userId}
        taskCountByUser={taskCountByUser}
        onSelectMember={setSelectedMember}
        currentRole={profile?.role || 'member'}
        canManageMembers={canManageMembers}
        onRoleChange={handleRoleChange}
        roleSaving={roleSaving}
        roles={roles}
        onRolesChange={refreshRoles}
        tasks={tasks}
        archivedTasks={archivedTasks}
        statusEvents={statusEvents}
        columns={columns}
        projects={projects}
        currentProjectId={currentProjectId}
        features={projectFeatures}
        featureAvailability={featureAvailability}
        personalFeatures={personalFeatures}
        onPersonalFeatureChange={handlePersonalFeatureChange}
        onFeatureChange={handleFeatureChange}
        onOpenChat={(member) => {
          setIsTeamOpen(false);
          openChat(member.id);
        }}
      />

      <HelpModal
        isOpen={isHelpOpen}
        onClose={() => setIsHelpOpen(false)}
        currentUserId={userId}
        isAdmin={profile?.role === 'admin'}
        profiles={activeProfiles}
        onOpenProfile={(member) => {
          setIsHelpOpen(false);
          setSelectedMember(allProfiles.find((item) => item.id === member.id) ?? member);
        }}
      />

      {isChatOpen && (
        <ChatModal
          key={chatConversationId || 'chat-root'}
          isOpen
          onClose={() => {
            setIsChatOpen(false);
            setChatPeerId(null);
            setChatConversationId(null);
            setActiveChatId(null);
            setChatDraft('');
          }}
          currentUserId={userId}
          currentUserRole={profile?.role || 'member'}
          members={activeProfiles}
          peerId={chatPeerId}
          initialConversationId={chatConversationId}
          initialDraft={chatDraft}
          onActiveChange={setActiveChatId}
          onUnreadChange={setChatUnread}
          onOpenTask={handleOpenTaskFromChat}
          onOpenProfile={(peer) => {
            setIsChatOpen(false);
            setChatPeerId(null);
            setChatConversationId(null);
            setActiveChatId(null);
            setSelectedMember(allProfiles.find((item) => item.id === peer.id) ?? peer);
          }}
        />
      )}

      {isMeetingsOpen && meetingsSupported && projectFeatures.meetings !== false && (
        <MeetingsModal
          meetings={meetings}
          participants={meetingParticipants}
          members={activeProfiles}
          currentUserId={userId}
          onClose={() => setIsMeetingsOpen(false)}
          onCreate={() => {
            setEditingMeeting(null);
            setIsMeetingModalOpen(true);
          }}
          onMeetingClick={handleOpenMeeting}
          onCalendarFeed={handleOpenCalendarFeed}
        />
      )}

      {isMeetingModalOpen && meetingsSupported && (
        <MeetingModal
          key={editingMeeting?.id || 'meeting-new'}
          meeting={editingMeeting}
          initialParticipantIds={
            editingMeeting
              ? meetingParticipants
                  .filter((item) => item.meeting_id === editingMeeting.id && item.user_id !== userId)
                  .map((item) => item.user_id)
              : []
          }
          members={activeProfiles}
          currentUserId={userId}
          onClose={() => {
            setIsMeetingModalOpen(false);
            setEditingMeeting(null);
          }}
          onSave={(payload) =>
            editingMeeting
              ? handleUpdateMeeting({ meetingId: editingMeeting.id, ...payload })
              : handleCreateMeeting(payload)
          }
        />
      )}

      {selectedMeeting && (
        <MeetingDetailsModal
          meeting={selectedMeeting}
          participants={meetingParticipants.filter((item) => item.meeting_id === selectedMeeting.id)}
          attendance={meetingAttendance}
          recordings={meetingRecordings}
          members={activeProfiles}
          currentUserId={userId}
          onClose={() => {
            setSelectedMeeting(null);
            setMeetingAttendance([]);
            setMeetingRecordings([]);
          }}
          onRespond={handleRespondMeeting}
          onCancel={handleCancelMeeting}
          onDelete={handleDeleteMeeting}
          onJoin={(meeting) => {
            if (meeting.external_join_url) {
              openExternal(meeting.external_join_url);
              return;
            }
            window.location.assign(`/meet/${meeting.room_token}`);
          }}
          onOpenChat={setMeetingChat}
          onEnableGuest={handleEnableGuestAccess}
          onDisableGuest={handleDisableGuestAccess}
          onEdit={(meeting) => {
            setSelectedMeeting(null);
            setEditingMeeting(meeting);
            setIsMeetingModalOpen(true);
          }}
        />
      )}

      {meetingChat && (
        <MeetingChatModal
          meeting={meetingChat}
          currentUserId={userId}
          members={activeProfiles}
          onClose={() => setMeetingChat(null)}
        />
      )}

      {isCalendarFeedOpen && calendarFeedToken && (
        <CalendarFeedModal
          token={calendarFeedToken}
          onClose={() => setIsCalendarFeedOpen(false)}
        />
      )}

      {isGanttSprintsOpen && currentProject && (
        <GanttSprintsModal
          isOpen={isGanttSprintsOpen}
          onClose={() => setIsGanttSprintsOpen(false)}
          projectId={currentProject.id}
          sprints={ganttSprints}
          canManage={
            ['admin', 'manager', 'deputy'].includes(profile?.role) ||
            currentProject.owner_id === userId
          }
          onChanged={refreshGanttSprints}
        />
      )}

      {isGanttCalendarOpen && currentProject && (
        <GanttCalendarModal
          isOpen={isGanttCalendarOpen}
          onClose={() => setIsGanttCalendarOpen(false)}
          calendar={projectCalendar}
          canManage={
            ['admin', 'manager', 'deputy'].includes(profile?.role) ||
            currentProject.owner_id === userId
          }
          onSave={handleSaveCalendar}
        />
      )}

      {isGanttScrumOpen && currentProject && (
        <GanttScrumModal
          isOpen={isGanttScrumOpen}
          onClose={() => setIsGanttScrumOpen(false)}
          sprints={ganttSprints}
          tasks={tasks}
          archivedTasks={archivedTasks}
          doneColumnId={doneColumnId}
          calendar={projectCalendar}
          canManage={
            ['admin', 'manager', 'deputy'].includes(profile?.role) ||
            currentProject.owner_id === userId
          }
          onChanged={loadData}
          onOpenSprints={() => {
            setIsGanttScrumOpen(false);
            setIsGanttSprintsOpen(true);
          }}
        />
      )}

      {isSecretSantaOpen && projectFeatures.secret_santa !== false && (
        <Suspense
          fallback={
            <div className="modal-overlay !z-[85]">
              <div className="glass-panel rounded-2xl px-5 py-4 text-sm text-slate-600 dark:text-slate-300">
                Загружаем «Тайного Санту»…
              </div>
            </div>
          }
        >
          <SecretSantaModal
            isOpen={isSecretSantaOpen}
            onClose={() => {
              setIsSecretSantaOpen(false);
              setSecretSantaGameId(null);
            }}
            project={null}
            members={activeProfiles}
            currentUserId={userId}
            currentRole={profile?.role || 'member'}
            initialGameId={secretSantaGameId}
            onGamesChanged={loadSantaCalendar}
          />
        </Suspense>
      )}

      <NotificationsModal
        isOpen={isNotificationsOpen}
        notifications={notifications}
        onClose={() => setIsNotificationsOpen(false)}
        onReadAll={handleReadAllNotifications}
        onOpenNotification={handleOpenNotification}
        onRefresh={handleRefreshNotifications}
      />

      <Toasts
        toasts={toasts}
        onDismiss={(id) => setToasts((prev) => prev.filter((item) => item.id !== id))}
        onOpen={(toast) => {
          setToasts((prev) => prev.filter((item) => item.id !== toast.id));
          if (toast.meetingId) {
            const meeting = meetings.find((item) => item.id === toast.meetingId);
            if (meeting) handleOpenMeeting(meeting);
            return;
          }
          if (toast.taskId) {
            const task = tasks.find((item) => item.id === toast.taskId);
            if (task) setSelectedTask(task);
            return;
          }
          openChat(null, toast.conversationId);
        }}
      />

      <MemberProfileModal
        key={selectedMember?.id || 'member-profile'}
        isOpen={Boolean(selectedMember)}
        onClose={() => setSelectedMember(null)}
        member={selectedMember}
        isSelf={selectedMember?.id === userId}
        taskCount={selectedMember ? taskCountByUser.get(selectedMember.id) ?? 0 : 0}
        canManageRoles={canManageRoles}
        canManageMembers={canManageMembers}
        currentRole={profile?.role || 'member'}
        onRoleChange={handleRoleChange}
        onDeleteMember={handleDeleteMember}
        onRestoreMember={handleRestoreMember}
        onResetPassword={handleResetMemberPassword}
        roleSaving={roleSaving}
        roles={roles}
        onOpenChat={(member) => {
          setSelectedMember(null);
          openChat(member.id);
        }}
        onShowTasks={(member) => {
          setMemberFilter(member);
          changeView('board');
          setSelectedMember(null);
          setIsTeamOpen(false);
        }}
        onEditSelf={() => {
          setSelectedMember(null);
          setIsTeamOpen(false);
          setIsProfileOpen(true);
        }}
      />

      {isMobile && (
        <MobileTabBar
          active={mobileActiveTab}
          chatUnread={chatUnread}
          onTab={handleMobileTab}
        />
      )}

      <MobileMoreSheet
        open={isMobile && isMoreOpen}
        onClose={() => setIsMoreOpen(false)}
        features={projectFeatures}
        theme={theme}
        onToggleTheme={toggleTheme}
        notificationsCount={unreadNotificationCount}
        notificationsEnabled={notificationsEnabled}
        onToggleNotifications={handleToggleNotifications}
        onProjects={() => setIsProjectsOpen(true)}
        onMeetings={() => setIsMeetingsOpen(true)}
        onArchive={() => setIsArchiveOpen(true)}
        onNotifications={handleOpenNotifications}
        onTeam={handleOpenTeam}
        onHelp={() => setIsHelpOpen(true)}
        onSecretSanta={() => openSecretSanta()}
        onGantt={() => changeView('gantt')}
        onWhiteboard={() => changeView('whiteboard')}
        onWiki={() => changeView('wiki')}
        onProfile={() => setIsProfileOpen(true)}
        onLogout={handleLogout}
        onRefresh={handleMobileRefresh}
      />
    </div>
  );
}
