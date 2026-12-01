import { useEffect } from 'react';
import {
  Archive,
  BarChart3,
  Bell,
  BookOpen,
  FolderKanban,
  Gift,
  HelpCircle,
  LogOut,
  Moon,
  PenTool,
  RefreshCw,
  Sun,
  User,
  Users,
  Video,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { APP_VERSION } from '../../lib/appConfig';
import { nativePlatform } from '../../lib/native';

function SheetItem({ icon: Icon, label, hint, badge, danger = false, onClick }) {
  return (
    <button
      type="button"
      className={`mobile-sheet-item ${danger ? 'is-danger' : ''}`}
      onClick={onClick}
    >
      <span className="mobile-sheet-icon">
        <Icon size={20} />
        {badge ? <span className="mobile-sheet-badge">{badge}</span> : null}
      </span>
      <span className="min-w-0 flex-1 text-left">
        <span className="mobile-sheet-label">{label}</span>
        {hint ? <span className="mobile-sheet-hint">{hint}</span> : null}
      </span>
    </button>
  );
}

/**
 * Нижний лист «Ещё»: всё, что не поместилось в пять вкладок.
 * Остальные разделы открываются существующими модалками — на телефоне
 * они разворачиваются на весь экран.
 */
export default function MobileMoreSheet({
  open,
  onClose,
  features = {},
  theme = 'light',
  onToggleTheme,
  notificationsCount = 0,
  notificationsEnabled = true,
  onToggleNotifications,
  onProjects,
  onMeetings,
  onArchive,
  onNotifications,
  onTeam,
  onHelp,
  onSecretSanta,
  onGantt,
  onWhiteboard,
  onWiki,
  onProfile,
  onLogout,
  onRefresh,
}) {
  useEffect(() => {
    if (!open) return undefined;
    const onKeyDown = (event) => {
      if (event.key === 'Escape') onClose?.();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const run = (action) => () => {
    onClose?.();
    action?.();
  };

  return (
    <div className="mobile-sheet-overlay" onMouseDown={(event) => {
      if (event.target === event.currentTarget) onClose?.();
    }}>
      <div className="mobile-sheet" role="dialog" aria-modal="true" aria-label="Ещё">
        <div className="mobile-sheet-handle" aria-hidden="true" />
        <div className="mobile-sheet-head">
          <h2>Ещё</h2>
          <button type="button" onClick={onClose} aria-label="Закрыть меню">
            Закрыть
          </button>
        </div>

        <div className="mobile-sheet-scroll">
          <p className="mobile-sheet-group">Работа</p>
          <div className="mobile-sheet-grid">
            {features.projects !== false && (
              <SheetItem icon={FolderKanban} label="Проекты" hint="Выбрать проект" onClick={run(onProjects)} />
            )}
            {features.meetings !== false && (
              <SheetItem icon={Video} label="Встречи" hint="Создать встречу" onClick={run(onMeetings)} />
            )}
            <SheetItem icon={Archive} label="Архив" hint="Удалённые задачи" onClick={run(onArchive)} />
            <SheetItem
              icon={Bell}
              label="Уведомления"
              hint="Сроки, чат, встречи"
              badge={notificationsCount > 0 ? (notificationsCount > 9 ? '9+' : String(notificationsCount)) : null}
              onClick={run(onNotifications)}
            />
            <SheetItem icon={Users} label="Команда" hint="Профили и роли" onClick={run(onTeam)} />
            {features.gantt !== false && (
              <SheetItem icon={BarChart3} label="Гант" hint="План проекта" onClick={run(onGantt)} />
            )}
            {features.whiteboard !== false && (
              <SheetItem icon={PenTool} label="Доска проекта" hint="Стикеры и схемы" onClick={run(onWhiteboard)} />
            )}
            {features.wiki !== false && (
              <SheetItem icon={BookOpen} label="Вики" hint="Статьи и документы" onClick={run(onWiki)} />
            )}
            {features.secret_santa !== false && (
              <SheetItem icon={Gift} label="Тайный Санта" hint="Игры команды" onClick={run(onSecretSanta)} />
            )}
            <SheetItem icon={HelpCircle} label="Помощь" hint="Инструкция" onClick={run(onHelp)} />
          </div>

          <p className="mobile-sheet-group">Приложение</p>
          <div className="mobile-sheet-list">
            <SheetItem icon={RefreshCw} label="Обновить данные" onClick={run(onRefresh)} />
            <SheetItem
              icon={theme === 'dark' ? Sun : Moon}
              label={theme === 'dark' ? 'Светлая тема' : 'Тёмная тема'}
              onClick={run(onToggleTheme)}
            />
            <SheetItem
              icon={notificationsEnabled ? Volume2 : VolumeX}
              label={notificationsEnabled ? 'Звук уведомлений включён' : 'Звук уведомлений выключен'}
              onClick={run(onToggleNotifications)}
            />
            <SheetItem icon={User} label="Мой профиль" onClick={run(onProfile)} />
            <SheetItem icon={LogOut} label="Выйти из аккаунта" danger onClick={run(onLogout)} />
          </div>

          <p className="mobile-sheet-version">
            Мой Канбан · версия {APP_VERSION} · {nativePlatform() === 'web' ? 'веб' : nativePlatform()}
          </p>
        </div>
      </div>
    </div>
  );
}
