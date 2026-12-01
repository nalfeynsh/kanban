import { CalendarDays, LayoutGrid, Menu, MessageCircle, Users } from 'lucide-react';
import { tapHaptic } from '../../lib/native';

const TABS = [
  { id: 'board', label: 'Доска', icon: LayoutGrid },
  { id: 'calendar', label: 'Календарь', icon: CalendarDays },
  { id: 'chat', label: 'Чат', icon: MessageCircle },
  { id: 'team', label: 'Команда', icon: Users },
  { id: 'more', label: 'Ещё', icon: Menu },
];

export default function MobileTabBar({ active = 'board', chatUnread = 0, onTab }) {
  return (
    <nav className="mobile-tabbar" aria-label="Основная навигация">
      {TABS.map(({ id, label, icon: Icon }) => {
        const isActive = active === id;
        return (
          <button
            key={id}
            type="button"
            className={`mobile-tab ${isActive ? 'is-active' : ''}`}
            aria-current={isActive ? 'page' : undefined}
            onClick={() => {
              tapHaptic('light');
              onTab?.(id);
            }}
          >
            <span className="mobile-tab-icon">
              <Icon size={21} strokeWidth={isActive ? 2.4 : 1.9} />
              {id === 'chat' && chatUnread > 0 && (
                <span className="mobile-tab-badge">{chatUnread > 9 ? '9+' : chatUnread}</span>
              )}
            </span>
            <span>{label}</span>
          </button>
        );
      })}
    </nav>
  );
}
