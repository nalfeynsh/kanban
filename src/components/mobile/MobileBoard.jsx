import { useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  Inbox,
  Loader2,
  Lock,
  Plus,
  RefreshCw,
  Search,
  X,
} from 'lucide-react';
import { TaskCardView } from '../TaskCard';
import Avatar from '../Avatar';
import { tapHaptic } from '../../lib/native';

const COLUMN_ACCENTS = ['#6366f1', '#f59e0b', '#0ea5e9', '#10b981', '#ec4899', '#8b5cf6'];

const FILTERS = [
  { id: 'all', label: 'Все' },
  { id: 'team', label: 'Команда' },
  { id: 'personal', label: 'Личное' },
];

/**
 * Мобильная доска: одна колонка на экран, свайп между этапами,
 * крупные карточки и панель фильтров под пальцы.
 */
export default function MobileBoard({
  columns = [],
  numberById,
  authorById,
  taskFeatures = {},
  readOnly = false,
  stats = { total: 0, overdue: 0, personal: 0 },
  filterMode = 'all',
  onFilterChange,
  overdueOnly = false,
  onToggleOverdue,
  memberFilter = null,
  onClearMemberFilter,
  onOpenTask,
  onNewTask,
  onRefresh,
  onRequestAccess,
  permissionRequested = false,
}) {
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const scrollerRef = useRef(null);
  const frameRef = useRef(0);

  const normalizedQuery = query.trim().toLowerCase();

  const visibleColumns = useMemo(
    () =>
      columns.map((column) => {
        const tasks = (column.tasks || []).filter((task) => {
          if (!normalizedQuery) return true;
          const number = numberById?.get?.(task.id);
          const haystack = `${task.title || ''} ${number ?? ''} ${task.description || ''}`
            .replace(/<[^>]*>/g, ' ')
            .toLowerCase();
          return haystack.includes(normalizedQuery);
        });
        return { ...column, visibleTasks: tasks };
      }),
    [columns, normalizedQuery, numberById],
  );

  const foundCount = visibleColumns.reduce((sum, column) => sum + column.visibleTasks.length, 0);
  const safeIndex = Math.min(activeIndex, Math.max(0, columns.length - 1));
  const activeColumn = columns[safeIndex] || null;

  const scrollToColumn = (index) => {
    const scroller = scrollerRef.current;
    if (!scroller) return;
    setActiveIndex(index);
    scroller.scrollTo({ left: index * scroller.clientWidth, behavior: 'smooth' });
  };

  const handleScroll = () => {
    if (frameRef.current) return;
    frameRef.current = window.requestAnimationFrame(() => {
      frameRef.current = 0;
      const scroller = scrollerRef.current;
      if (!scroller || !scroller.clientWidth) return;
      const next = Math.round(scroller.scrollLeft / scroller.clientWidth);
      if (next !== activeIndex && next >= 0 && next < columns.length) setActiveIndex(next);
    });
  };

  const handleRefresh = async () => {
    if (!onRefresh || refreshing) return;
    setRefreshing(true);
    try {
      await onRefresh();
    } finally {
      setRefreshing(false);
    }
  };

  const isFiltering = Boolean(normalizedQuery) || overdueOnly || filterMode !== 'all' || memberFilter;

  return (
    <div className="mobile-board">
      <div className="mobile-board-toolbar">
        <div className="mobile-search">
          <Search size={17} className="shrink-0 text-slate-400" aria-hidden="true" />
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Найти задачу или №"
            aria-label="Поиск задач"
            enterKeyHint="search"
          />
          {query ? (
            <button type="button" onClick={() => setQuery('')} aria-label="Очистить поиск">
              <X size={16} />
            </button>
          ) : null}
        </div>
        <button
          type="button"
          className="mobile-tool-btn"
          onClick={handleRefresh}
          aria-label="Обновить данные"
          disabled={refreshing}
        >
          <RefreshCw size={18} className={refreshing ? 'animate-spin' : ''} />
        </button>
      </div>

      <div className="mobile-filter-row" role="group" aria-label="Фильтры задач">
        {FILTERS.map((filter) => (
          <button
            key={filter.id}
            type="button"
            className={`mobile-filter-chip ${filterMode === filter.id && !overdueOnly ? 'is-active' : ''}`}
            aria-pressed={filterMode === filter.id && !overdueOnly}
            onClick={() => {
              tapHaptic('light');
              onFilterChange?.(filter.id);
            }}
          >
            {filter.id === 'all' && <span className="mobile-filter-count">{stats.total}</span>}
            {filter.label}
          </button>
        ))}

        <button
          type="button"
          className={`mobile-filter-chip mobile-filter-danger ${overdueOnly ? 'is-active' : ''}`}
          aria-pressed={overdueOnly}
          disabled={!overdueOnly && stats.overdue === 0}
          onClick={() => {
            tapHaptic('light');
            onToggleOverdue?.();
          }}
        >
          <AlertCircle size={14} />
          Просрочено
          {stats.overdue > 0 && <span className="mobile-filter-count">{stats.overdue}</span>}
        </button>

        {memberFilter && (
          <button
            type="button"
            className="mobile-filter-chip is-active mobile-filter-member"
            onClick={() => onClearMemberFilter?.()}
            aria-label={`Снять фильтр по сотруднику ${memberFilter.full_name || ''}`}
          >
            <Avatar
              name={memberFilter.full_name}
              color={memberFilter.color}
              src={memberFilter.avatar_url}
              className="h-4 w-4 text-[0.45rem]"
            />
            <span className="max-w-[7rem] truncate">{memberFilter.full_name || 'Сотрудник'}</span>
            <X size={13} />
          </button>
        )}
      </div>

      {readOnly && (
        <div className="mobile-readonly">
          <Lock size={15} className="shrink-0" />
          <span className="min-w-0 flex-1">
            <strong>Только чтение.</strong> Изменять задачи могут участники проекта.
          </span>
          {permissionRequested ? (
            <span className="mobile-readonly-done">
              <Check size={12} /> Отправлено
            </span>
          ) : (
            <button type="button" onClick={onRequestAccess}>
              Запросить
            </button>
          )}
        </div>
      )}

      <div className="mobile-column-tabs" role="tablist" aria-label="Этапы проекта">
        {columns.map((column, index) => {
          const count = visibleColumns[index]?.visibleTasks.length ?? 0;
          const isActive = index === safeIndex;
          return (
            <button
              key={column.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              className={`mobile-column-tab ${isActive ? 'is-active' : ''}`}
              onClick={() => {
                tapHaptic('light');
                scrollToColumn(index);
              }}
            >
              <span
                className="mobile-column-dot"
                style={{ background: COLUMN_ACCENTS[index % COLUMN_ACCENTS.length] }}
              />
              <span className="max-w-[8.5rem] truncate">{column.title}</span>
              <span className="mobile-column-count">{count}</span>
            </button>
          );
        })}
      </div>

      {columns.length === 0 ? (
        <div className="mobile-empty">
          <Inbox size={30} />
          <p className="mobile-empty-title">Колонок пока нет</p>
          <p className="mobile-empty-text">Добавьте этапы в настройках проекта.</p>
        </div>
      ) : (
        <div
          ref={scrollerRef}
          className="mobile-column-pager"
          onScroll={handleScroll}
          aria-live="polite"
        >
          {visibleColumns.map((column, index) => {
            const accent = COLUMN_ACCENTS[index % COLUMN_ACCENTS.length];
            const responsible = column.responsible_id
              ? authorById?.get?.(column.responsible_id)
              : null;
            return (
              <section
                key={column.id}
                className="mobile-column"
                aria-label={`${column.title}: ${column.visibleTasks.length} задач`}
              >
                <div className="mobile-column-head">
                  <span className="mobile-column-accent" style={{ background: accent }} />
                  <div className="min-w-0 flex-1">
                    <h2 className="mobile-column-title">{column.title}</h2>
                    <p className="mobile-column-subtitle">
                      {column.visibleTasks.length === 0
                        ? 'Нет задач'
                        : `${column.visibleTasks.length} ${
                            column.visibleTasks.length === 1
                              ? 'задача'
                              : column.visibleTasks.length < 5
                                ? 'задачи'
                                : 'задач'
                          }`}
              </p>
                  </div>
                  {responsible && (
                    <span
                      className="mobile-column-owner"
                      title={`Ответственный за этап: ${responsible.full_name || 'сотрудник'}`}
                    >
                      <Avatar
                        name={responsible.full_name}
                        color={responsible.color}
                        src={responsible.avatar_url}
                        className="h-6 w-6 text-[0.55rem]"
                      />
                    </span>
                  )}
                </div>

                <div className="mobile-column-scroll">
                  {column.visibleTasks.length === 0 ? (
                    <div className="mobile-column-empty">
                      {isFiltering ? (
                        <>
                          <Search size={22} />
                          <span>Ничего не найдено</span>
                        </>
                      ) : (
                        <>
                          <Inbox size={22} />
                          <span>Здесь пока пусто</span>
                        </>
                      )}
                      {!readOnly && !isFiltering && (
                        <button
                          type="button"
                          className="mobile-column-empty-add"
                          onClick={() => onNewTask?.(column.id)}
                        >
                          <Plus size={15} /> Добавить задачу
                        </button>
                      )}
                    </div>
                  ) : (
                    <>
                      {column.visibleTasks.map((task) => (
                        <div key={task.id} className="mobile-task-card">
                          <TaskCardView
                            task={task}
                            number={numberById?.get?.(task.id)}
                            author={authorById?.get?.(task.created_by)}
                            assignee={
                              task.assignee_id ? authorById?.get?.(task.assignee_id) : null
                            }
                            taskFeatures={taskFeatures}
                            onOpen={() => {
                              tapHaptic('light');
                              onOpenTask?.(task);
                            }}
                          />
                        </div>
                      ))}

                      {!readOnly && (
                        <button
                          type="button"
                          className="mobile-column-add"
                          onClick={() => onNewTask?.(column.id)}
                        >
                          <Plus size={16} /> Добавить задачу
                        </button>
                      )}
                    </>
                  )}
                </div>

                {isFiltering && (
                  <p className="mobile-column-hint">
                    Показано {column.visibleTasks.length} из {(column.tasks || []).length}
                  </p>
                )}
              </section>
            );
          })}
        </div>
      )}

      {!readOnly && activeColumn && (
        <button
          type="button"
          className="mobile-fab"
          onClick={() => {
            tapHaptic('medium');
            onNewTask?.(activeColumn.id);
          }}
          aria-label={`Новая задача в этапе «${activeColumn.title}»`}
        >
          <Plus size={26} />
        </button>
      )}

      {normalizedQuery && foundCount === 0 && (
        <div className="mobile-search-empty">
          <p>По запросу «{query.trim()}» ничего нет</p>
          <button type="button" onClick={() => setQuery('')}>
            Сбросить поиск
          </button>
        </div>
      )}

      {refreshing && (
        <div className="mobile-refreshing" aria-live="polite">
          <Loader2 size={16} className="animate-spin" /> Обновляем…
        </div>
      )}
    </div>
  );
}
