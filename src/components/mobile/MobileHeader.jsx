import { Bell, ChevronDown, Home } from 'lucide-react';
import Avatar from '../Avatar';

/**
 * Компактная шапка мобильного приложения.
 * Проект — главный переключатель, справа только уведомления и профиль.
 */
export default function MobileHeader({
  project,
  profile,
  user,
  notificationsCount = 0,
  onProjectsClick,
  onNotificationsClick,
  onProfileClick,
  onHome,
}) {
  const displayName = profile?.full_name || user?.email || 'Профиль';

  return (
    <header className="mobile-topbar">
      <button
        type="button"
        className="mobile-project-switch"
        onClick={onProjectsClick}
        aria-label={`Проект: ${project?.name || 'выбрать проект'}`}
      >
        <img src="/logo-mark.png" alt="" className="mobile-logo" />
        <span className="min-w-0 text-left">
          <span className="mobile-project-caption">Проект</span>
          <span className="mobile-project-name">
            {project?.name || 'Мой Канбан'}
            <ChevronDown size={14} aria-hidden="true" />
          </span>
        </span>
      </button>

      <div className="mobile-topbar-actions">
        <button
          type="button"
          className="mobile-icon-btn"
          onClick={onHome}
          aria-label="На стартовую страницу"
        >
          <Home size={20} />
        </button>
        <button
          type="button"
          className="mobile-icon-btn"
          onClick={onNotificationsClick}
          aria-label={
            notificationsCount > 0
              ? `Уведомления, непрочитанных: ${notificationsCount}`
              : 'Уведомления'
          }
        >
          <Bell size={20} />
          {notificationsCount > 0 && (
            <span className="mobile-badge">{notificationsCount > 9 ? '9+' : notificationsCount}</span>
          )}
        </button>

        <button
          type="button"
          className="mobile-avatar-btn"
          onClick={onProfileClick}
          aria-label={`Профиль: ${displayName}`}
        >
          <Avatar
            name={profile?.full_name || displayName}
            color={profile?.color}
            src={profile?.avatar_url}
            className="h-9 w-9 text-xs"
          />
        </button>
      </div>
    </header>
  );
}
