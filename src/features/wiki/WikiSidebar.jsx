import { useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  ChevronDown,
  ChevronRight,
  FileCog,
  FileText,
  FolderKanban,
  Loader2,
  Lock,
  Plus,
  RefreshCw,
  Search,
  Star,
  StickyNote,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { escapeHtml } from './markdown';

const KIND_ICONS = {
  article: FileText,
  document: FileCog,
  note: StickyNote,
};

function buildPageTree(pages) {  const map = new Map();
  pages.forEach((page) => map.set(page.id, { ...page, children: [] }));
  const roots = [];
  map.forEach((page) => {
    const parent = page.parent_id ? map.get(page.parent_id) : null;
    if (parent) parent.children.push(page);
    else roots.push(page);
  });
  const sortBranch = (nodes) => {
    nodes.sort((a, b) => {
      if (a.is_pinned !== b.is_pinned) return a.is_pinned ? -1 : 1;
      if (Number(a.sort_order) !== Number(b.sort_order)) {
        return Number(a.sort_order) - Number(b.sort_order);
      }
      return String(a.title || '').localeCompare(String(b.title || ''), 'ru');
    });
    nodes.forEach((node) => sortBranch(node.children));
  };
  sortBranch(roots);
  return roots;
}

function Highlighted({ text }) {
  const html = escapeHtml(String(text || ''))
    .replace(/&lt;mark&gt;/gi, '<mark>')
    .replace(/&lt;\/mark&gt;/gi, '</mark>');
  return <span dangerouslySetInnerHTML={{ __html: html }} />;
}

export default function WikiSidebar({
  spaces = [],
  activeSpaceId,
  onSpaceChange,
  pages = [],
  activePageId,
  onOpenPage,
  favorites,
  query,
  onQueryChange,
  searchResults = null,
  searchLoading = false,
  onSearchResult,
  onCreate,
  onImport,
  onTrash,
  onRefresh,
  loading = false,
  isMobile = false,
  onClose,
  onlyFavorites = false,
  onToggleOnlyFavorites,
  onMovePage,
  canEdit = true,
}) {
  const [expanded, setExpanded] = useState(() => new Set());
  const [dragId, setDragId] = useState(null);
  const [dropTarget, setDropTarget] = useState(null);
  const [showArchived, setShowArchived] = useState(false);

  const spacePages = useMemo(    () => pages.filter((page) => page.space_id === activeSpaceId),
    [pages, activeSpaceId],
  );

  useEffect(() => {
    if (!activePageId) return undefined;
    const byId = new Map(pages.map((page) => [page.id, page]));
    const next = new Set(expanded);
    let cursor = byId.get(activePageId);
    let guard = 0;
    while (cursor?.parent_id && guard < 50) {
      next.add(cursor.parent_id);
      cursor = byId.get(cursor.parent_id);
      guard += 1;
    }
    const timer = window.setTimeout(() => setExpanded(next), 0);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activePageId, pages]);

  const visiblePages = useMemo(() => {
    let list = spacePages.filter((page) => showArchived || page.status !== 'archived');
    if (onlyFavorites) list = list.filter((page) => favorites.has(page.id));
    return list;
  }, [spacePages, showArchived, onlyFavorites, favorites]);

  const tree = useMemo(() => buildPageTree(visiblePages), [visiblePages]);
  const searching = String(query || '').trim().length >= 2;

  const toggleExpanded = (id) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleDrop = (parentId) => {
    if (!canEdit) return;
    const dragged = dragId;
    setDragId(null);
    setDropTarget(null);
    if (!dragged || dragged === parentId) return;
    onMovePage?.(dragged, parentId);
  };

  const renderNode = (node, depth = 0) => {
    const Icon = KIND_ICONS[node.kind] || FileText;
    const hasChildren = node.children.length > 0;
    const isOpen = expanded.has(node.id);
    const active = node.id === activePageId;
    const fav = favorites.has(node.id);
    const isDrop = dropTarget === node.id;

    return (
      <div key={node.id} className="wiki-tree-branch">
        <div
          className={`wiki-tree-row ${active ? 'is-active' : ''} ${isDrop ? 'is-drop' : ''}`}
          style={{ paddingLeft: `${8 + depth * 14}px` }}
          draggable={canEdit}
          onDragStart={(event) => {
            if (!canEdit) return;
            setDragId(node.id);
            event.dataTransfer.effectAllowed = 'move';
            event.dataTransfer.setData('text/plain', node.id);
          }}
          onDragEnd={() => {
            setDragId(null);
            setDropTarget(null);
          }}
          onDragOver={(event) => {
            if (!dragId || dragId === node.id) return;
            event.preventDefault();
            setDropTarget(node.id);
          }}
          onDragLeave={() => setDropTarget((prev) => (prev === node.id ? null : prev))}
          onDrop={(event) => {
            event.preventDefault();
            event.stopPropagation();
            handleDrop(node.id);
          }}
        >
          <button
            type="button"
            className="wiki-tree-caret"
            onClick={(event) => {
              event.stopPropagation();
              if (hasChildren) toggleExpanded(node.id);
            }}
            tabIndex={hasChildren ? 0 : -1}
            aria-label={hasChildren ? (isOpen ? 'Свернуть' : 'Развернуть') : ''}
          >
            {hasChildren ? (
              isOpen ? <ChevronDown size={13} /> : <ChevronRight size={13} />
            ) : (
              <span className="wiki-tree-caret-dot" />
            )}
          </button>
          <button
            type="button"
            className="wiki-tree-main"
            onClick={() => onOpenPage?.(node.id)}
            title={node.title}
          >
            <Icon size={14} className="wiki-tree-icon" />
            <span className="wiki-tree-title">{node.title || 'Без названия'}</span>
            {node.visibility === 'restricted' && (
              <Lock size={11} className="wiki-tree-lock" title="Ограниченный доступ" />
            )}
            {node.status === 'draft' && <span className="wiki-tree-draft" title="Черновик" />}
            {fav && <Star size={11} className="wiki-tree-star" fill="currentColor" />}
          </button>
        </div>
        {hasChildren && isOpen && (
          <div>{node.children.map((child) => renderNode(child, depth + 1))}</div>
        )}
      </div>
    );
  };

  return (
    <aside className={`wiki-sidebar ${isMobile ? 'wiki-sidebar-mobile' : ''}`}>
      <div className="wiki-sidebar-head">
        <div className="flex items-center gap-2">
          <span className="wiki-sidebar-logo">
            <BookOpen size={17} />
          </span>
          <div className="min-w-0">
            <p className="wiki-sidebar-title">Вики</p>
            <p className="wiki-sidebar-subtitle">Статьи и документы</p>
          </div>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            className="wiki-icon-btn"
            onClick={onRefresh}
            title="Обновить список"
            aria-label="Обновить список"
          >
            <RefreshCw size={15} className={loading ? 'animate-spin' : ''} />
          </button>
          {isMobile && (
            <button type="button" className="wiki-icon-btn" onClick={onClose} aria-label="Закрыть">
              <X size={16} />
            </button>
          )}
        </div>
      </div>

      <div className="wiki-space-switch">
        {spaces.map((space) => {
          const active = space.id === activeSpaceId;
          const Icon = space.project_id ? FolderKanban : BookOpen;
          return (
            <button
              key={space.id}
              type="button"
              className={`wiki-space-btn ${active ? 'is-active' : ''}`}
              onClick={() => onSpaceChange?.(space.id)}
              title={space.description || space.name}
            >
              <Icon size={14} />
              <span className="truncate">{space.name}</span>
            </button>
          );
        })}
      </div>

      <div className="wiki-search">
        <Search size={14} className="wiki-search-icon" />
        <input
          value={query}
          onChange={(event) => onQueryChange?.(event.target.value)}
          placeholder="Поиск по вики"
          aria-label="Поиск по вики"
        />
        {query && (
          <button type="button" onClick={() => onQueryChange?.('')} aria-label="Очистить поиск">
            <X size={13} />
          </button>
        )}
      </div>

      {searching ? (
        <div className="wiki-search-results scrollbar-slim">
          {searchLoading && (
            <div className="wiki-search-empty">
              <Loader2 size={14} className="animate-spin" /> Ищем…
            </div>
          )}
          {!searchLoading && searchResults?.length === 0 && (
            <div className="wiki-search-empty">Ничего не найдено</div>
          )}
          {(searchResults || []).map((result) => (
            <button
              key={result.id}
              type="button"
              className="wiki-search-item"
              onClick={() => onSearchResult?.(result)}
            >
              <span className="wiki-search-item-title">{result.title}</span>
              <span className="wiki-search-item-meta">
                {result.project_id ? 'Проект' : 'Команда'} ·{' '}
                {new Date(result.updated_at).toLocaleDateString('ru-RU')}
              </span>
              {result.headline && (
                <span className="wiki-search-item-snippet">
                  <Highlighted text={result.headline} />
                </span>
              )}
            </button>
          ))}
        </div>
      ) : (
        <>
          <div className="wiki-sidebar-filters">
            <button
              type="button"
              className={`wiki-filter-chip ${onlyFavorites ? 'is-active' : ''}`}
              onClick={onToggleOnlyFavorites}
              title="Только избранные страницы"
            >
              <Star size={11} fill={onlyFavorites ? 'currentColor' : 'none'} /> Избранное
            </button>
            <button
              type="button"
              className={`wiki-filter-chip ${showArchived ? 'is-active' : ''}`}
              onClick={() => setShowArchived((value) => !value)}
              title="Показать архивные страницы"
            >
              <Trash2 size={11} /> Архив
            </button>
          </div>

          <div
            className={`wiki-tree scrollbar-slim ${dragId ? 'is-dragging' : ''}`}
            onDragOver={(event) => {
              if (dragId) event.preventDefault();
            }}
            onDrop={(event) => {
              event.preventDefault();
              if (dragId) handleDrop(null);
            }}
            onClick={(event) => {
              if (event.target === event.currentTarget && dragId) handleDrop(null);
            }}
          >
            {tree.length === 0 ? (
              <div className="wiki-tree-empty">
                <p>{onlyFavorites ? 'В избранном пока пусто' : 'Страниц пока нет'}</p>
                {!onlyFavorites && canEdit && (
                  <button type="button" className="glass-btn !text-xs" onClick={onCreate}>
                    <Plus size={13} /> Создать первую
                  </button>
                )}
              </div>
            ) : (
              tree.map((node) => renderNode(node))
            )}
            {dragId && <div className="wiki-tree-drop-hint">Отпустите здесь, чтобы перенести в корень</div>}
          </div>
        </>
      )}

      <div className="wiki-sidebar-foot">
        {canEdit && (
          <button type="button" className="wiki-new-btn" onClick={onCreate}>
            <Plus size={16} />
            Новая страница
          </button>
        )}
        <button type="button" className="wiki-foot-link" onClick={onTrash}>
          <Trash2 size={14} /> Корзина
        </button>
        {canEdit && (
          <button type="button" className="wiki-foot-link" onClick={onImport}>
            <Upload size={14} /> Импорт документов
          </button>
        )}
      </div>
    </aside>
  );
}
