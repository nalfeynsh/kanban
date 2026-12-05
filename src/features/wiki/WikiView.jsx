import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  Loader2,
  Plus,
  RefreshCw,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import WikiSidebar from './WikiSidebar';
import WikiPage from './WikiPage';
import WikiCreateDialog from './WikiCreateDialog';
import WikiImportDialog from './WikiImportDialog';
import WikiTrashModal from './WikiTrashModal';
import './wiki.css';
import wikiMigrationSql from '../../../supabase/migrations/067_wiki.sql?raw';
import wikiAccessMigrationSql from '../../../supabase/migrations/068_wiki_attachments_access_comments.sql?raw';

const WIKI_INSTALL_SQL = `${wikiMigrationSql}\n\n${wikiAccessMigrationSql}`;
import {
  createPage,
  ensureSpace,
  fetchFavorites,
  fetchPage,
  fetchPageSummaries,
  fetchPageSummary,
  fetchSpaces,
  fetchTemplates,
  fetchTrash,
  isWikiMissing,
  movePage,
  purgePage,
  restorePage,
  searchPages,
  wikiErrorText,
} from './wikiApi';
import { DEFAULT_WIKI_TEMPLATES } from './wikiTemplates';

function chooseSpace(spaces, projectId, userId) {
  if (spaces.length === 0) return null;
  let saved = null;
  try {
    saved = localStorage.getItem(`kanban.wiki.space.${userId}.${projectId || 'team'}`);
  } catch {
    saved = null;
  }
  if (saved && spaces.some((space) => space.id === saved)) return saved;
  const projectSpace = spaces.find((space) => space.project_id === projectId);
  if (projectSpace) return projectSpace.id;
  return spaces.find((space) => space.project_id === null)?.id || spaces[0].id;
}

function collectWithDescendants(pages, rootId) {
  const result = new Set([rootId]);
  let changed = true;
  while (changed) {
    changed = false;
    pages.forEach((page) => {
      if (page.parent_id && result.has(page.parent_id) && !result.has(page.id)) {
        result.add(page.id);
        changed = true;
      }
    });
  }
  return result;
}

function getStoredPage(userId, projectId) {
  try {
    return localStorage.getItem(`kanban.wiki.page.${userId}.${projectId || 'team'}`);
  } catch {
    return null;
  }
}

function supabaseProjectRef() {
  const candidates = [
    import.meta.env.VITE_SUPABASE_URL,
    'https://theybeeteusxwxboczhe.supabase.co',
  ].filter(Boolean);
  for (const value of candidates) {
    try {
      const host = new URL(value).host;
      const match = host.match(/^([a-z0-9]+)\.supabase\.co$/i);
      if (match) return match[1];
    } catch {
      // не URL — пробуем следующий
    }
  }
  return '';
}

const SUPABASE_PROJECT_REF = supabaseProjectRef();
const SUPABASE_SQL_EDITOR_URL = SUPABASE_PROJECT_REF
  ? `https://supabase.com/dashboard/project/${SUPABASE_PROJECT_REF}/sql/new`
  : 'https://supabase.com/dashboard';

export default function WikiView({
  project,
  userId,
  profile,
  members = [],
  canEditProject = true,
  isMobile = false,
  targetPageId = null,
  onTargetHandled,
}) {
  const projectId = project?.id || null;
  const [spaces, setSpaces] = useState([]);
  const [pages, setPages] = useState([]);
  const [favorites, setFavorites] = useState(() => new Set());
  const [activeSpaceId, setActiveSpaceId] = useState(null);
  const [activePageId, setActivePageId] = useState(null);
  const [activePage, setActivePage] = useState(null);
  const [loading, setLoading] = useState(true);
  const [pageLoading, setPageLoading] = useState(false);
  const [missing, setMissing] = useState(false);
  const [error, setError] = useState('');
  const [onlyFavorites, setOnlyFavorites] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(!isMobile);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState(null);
  const [searchLoading, setSearchLoading] = useState(false);
  const [createState, setCreateState] = useState(null);
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState('');
  const [importOpen, setImportOpen] = useState(false);
  const [trashOpen, setTrashOpen] = useState(false);
  const [trashPages, setTrashPages] = useState([]);
  const [trashLoading, setTrashLoading] = useState(false);
  const [toast, setToast] = useState(null);
  const [templates, setTemplates] = useState([]);
  const [pageRefreshToken, setPageRefreshToken] = useState(0);
  const requestRef = useRef(0);

  const notify = useCallback((message, type = 'info') => {
    if (!message) return;
    setToast({ message, type, id: Date.now() });
  }, []);

  const downloadMigrationSql = useCallback(() => {
    const blob = new Blob([WIKI_INSTALL_SQL], { type: 'text/sql;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'wiki-install-067-068.sql';
    link.click();
    URL.revokeObjectURL(url);
  }, []);

  const copyMigrationSql = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(WIKI_INSTALL_SQL);
      notify('SQL миграций 067 и 068 скопирован. Вставьте его в Supabase SQL Editor и нажмите Run.', 'success');
    } catch {
      downloadMigrationSql();
      notify('Буфер обмена недоступен — SQL скачан файлом.', 'info');
    }
  }, [notify, downloadMigrationSql]);

  useEffect(() => {
    if (!toast) return undefined;
    const timer = window.setTimeout(() => setToast(null), 3800);
    return () => window.clearTimeout(timer);
  }, [toast]);

  // Системная кнопка «Назад» на Android: модалки → сайдбар → список → доска.
  useEffect(() => {
    if (!isMobile) return undefined;
    const handler = () => {
      if (createState) {
        setCreateState(null);
        return true;
      }
      if (trashOpen) {
        setTrashOpen(false);
        return true;
      }
      if (sidebarOpen) {
        setSidebarOpen(false);
        return true;
      }
      if (activePageId) {
        setSidebarOpen(true);
        return true;
      }
      return false;
    };
    window.__wikiBack = handler;
    return () => {
      if (window.__wikiBack === handler) delete window.__wikiBack;
    };
  }, [isMobile, createState, trashOpen, sidebarOpen, activePageId]);

  const globalEditor = ['admin', 'manager', 'deputy'].includes(profile?.role);
  const canEditSpace = useCallback((space) => {
    if (!space) return false;
    if (space.project_id === null) return true;
    if (space.project_id === projectId) return canEditProject;
    return globalEditor;
  }, [canEditProject, globalEditor, projectId]);

  const activeSpace = useMemo(
    () => spaces.find((space) => space.id === activeSpaceId) || null,
    [spaces, activeSpaceId],
  );

  const canEditActive = canEditSpace(activeSpace);

  const applySpaceChoice = useCallback((spaceId) => {
    setActiveSpaceId(spaceId);
    try {
      localStorage.setItem(`kanban.wiki.space.${userId}.${projectId || 'team'}`, spaceId);
    } catch {
      // ignore
    }
  }, [userId, projectId]);

  const loadWorkspace = useCallback(async () => {
    if (!userId) return;
    setLoading(true);
    setError('');
    setMissing(false);

    const [teamSpaceResult, projectSpaceResult] = await Promise.all([
      ensureSpace(null),
      projectId ? ensureSpace(projectId) : Promise.resolve({ space: null, error: null }),
    ]);

    const ensureError = teamSpaceResult.error || projectSpaceResult.error;
    if (ensureError) {
      setLoading(false);
      if (isWikiMissing(ensureError)) setMissing(true);
      else setError(wikiErrorText(ensureError));
      return;
    }

    const [spacesResult, pagesResult, favoritesResult] = await Promise.all([
      fetchSpaces(),
      fetchPageSummaries(projectId, true),
      fetchFavorites(userId),
    ]);

    const loadError = spacesResult.error || pagesResult.error;
    if (loadError) {
      setLoading(false);
      if (isWikiMissing(loadError)) setMissing(true);
      else setError(wikiErrorText(loadError));
      return;
    }

    const spacesWithPages = new Set(pagesResult.pages.map((page) => page.space_id));
    const visibleSpaces = spacesResult.spaces.filter(
      (space) => space.project_id === null
        || space.project_id === projectId
        || spacesWithPages.has(space.id),
    );
    setSpaces(visibleSpaces);
    setPages(pagesResult.pages);
    setFavorites(favoritesResult.favorites || new Set());
    setLoading(false);

    const spaceId = chooseSpace(visibleSpaces, projectId, userId);
    setActiveSpaceId(spaceId);

    const visibleIds = new Set(visibleSpaces.map((space) => space.id));
    const target = targetPageId
      ? pagesResult.pages.find((page) => page.id === targetPageId)
      : null;
    const stored = getStoredPage(userId, projectId);
    const storedPage = stored
      ? pagesResult.pages.find((page) => page.id === stored && visibleIds.has(page.space_id))
      : null;
    const firstInSpace = pagesResult.pages
      .filter((page) => page.space_id === spaceId && page.status !== 'archived')
      .sort((a, b) => {
        if (a.is_pinned !== b.is_pinned) return a.is_pinned ? -1 : 1;
        return Number(a.sort_order) - Number(b.sort_order);
      })[0];

    const nextPage = target || storedPage || firstInSpace || null;
    if (nextPage) {
      setActiveSpaceId(nextPage.space_id);
      setActivePageId(nextPage.id);
    } else {
      setActivePageId(null);
    }

    const { templates: templateRows } = await fetchTemplates(spaceId);
    setTemplates(templateRows.length > 0 ? templateRows : DEFAULT_WIKI_TEMPLATES);

    if (target) onTargetHandled?.();
  }, [userId, projectId, targetPageId, onTargetHandled]);

  const loadRef = useRef(loadWorkspace);
  useEffect(() => {
    loadRef.current = loadWorkspace;
  }, [loadWorkspace]);

  useEffect(() => {
    const timer = window.setTimeout(() => loadRef.current(), 0);
    return () => window.clearTimeout(timer);
  }, [projectId, userId]);

  useEffect(() => {
    if (!targetPageId) return undefined;
    let alive = true;
    const timer = window.setTimeout(async () => {
      const fromList = pages.find((page) => page.id === targetPageId);
      if (fromList) {
        setActiveSpaceId(fromList.space_id);
        setActivePageId(fromList.id);
        setActivePage(null);
        setPageLoading(true);
      } else {
        const { page } = await fetchPageSummary(targetPageId);
        if (!alive) return;
        if (!page) {
          onTargetHandled?.();
          return;
        }
        // Страница другого проекта: сначала App переключит проект.
        if (page.project_id && page.project_id !== projectId) return;
        if (page) {
          setPages((prev) => (prev.some((item) => item.id === page.id) ? prev : [...prev, page]));
          setActiveSpaceId(page.space_id);
          setActivePageId(page.id);
          setActivePage(null);
          setPageLoading(true);
        }
      }
      if (alive) onTargetHandled?.();
    }, 0);
    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
  }, [targetPageId, pages, onTargetHandled, projectId]);

  useEffect(() => {
    if (!activePageId) return undefined;
    let alive = true;
    const timer = window.setTimeout(async () => {
      setPageLoading(true);
      const { page, error: pageError } = await fetchPage(activePageId);
      if (!alive) return;
      setPageLoading(false);
      if (pageError || !page) {
        notify(pageError ? wikiErrorText(pageError) : 'Страница не найдена', 'error');
        setActivePage(null);
        setPages((prev) => prev.filter((item) => item.id !== activePageId));
        setActivePageId(null);
        return;
      }
      setActivePage(page);
      if (page.space_id !== activeSpaceId) setActiveSpaceId(page.space_id);
      try {
        localStorage.setItem(`kanban.wiki.page.${userId}.${projectId || 'team'}`, page.id);
      } catch {
        // ignore
      }
      const url = `${window.location.pathname}${window.location.search}#wiki/${page.id}`;
      if (window.location.hash !== `#wiki/${page.id}`) {
        window.history.replaceState({}, '', url);
      }
    }, 0);
    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activePageId, pageRefreshToken]);

  useEffect(() => {
    const query = String(searchQuery || '').trim();
    if (query.length < 2) return undefined;
    let alive = true;
    const timer = window.setTimeout(async () => {
      const requestId = requestRef.current + 1;
      requestRef.current = requestId;
      setSearchLoading(true);
      const { results, error: searchError } = await searchPages(query, projectId, 40);
      if (!alive || requestRef.current !== requestId) return;
      setSearchLoading(false);
      if (searchError) {
        if (!isWikiMissing(searchError)) notify(wikiErrorText(searchError), 'error');
        setSearchResults([]);
        return;
      }
      setSearchResults(results);
    }, 280);
    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
  }, [searchQuery, projectId, notify]);

  const openPage = useCallback((pageId) => {
    if (!pageId) return;
    setActivePageId(pageId);
    setActivePage(null);
    setPageLoading(true);
    const summary = pages.find((page) => page.id === pageId);
    if (summary) setActiveSpaceId(summary.space_id);
    if (isMobile) setSidebarOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [pages, isMobile]);

  const handleSpaceChange = useCallback((spaceId) => {
    applySpaceChoice(spaceId);
    const first = pages
      .filter((page) => page.space_id === spaceId && page.status !== 'archived')
      .sort((a, b) => Number(a.sort_order) - Number(b.sort_order))[0];
    setActivePageId(first?.id || null);
    setActivePage(null);
    setOnlyFavorites(false);
    setSearchQuery('');
    if (isMobile) setSidebarOpen(false);
  }, [applySpaceChoice, pages, isMobile]);

  const handlePageUpdated = useCallback((patch) => {
    if (!patch?.id) return;
    setPages((prev) =>
      prev.map((page) => (page.id === patch.id ? { ...page, ...patch } : page)),
    );
    setActivePage((prev) => (prev && prev.id === patch.id ? { ...prev, ...patch } : prev));
  }, []);

  const handlePageDeleted = useCallback((pageId) => {
    const removeIds = collectWithDescendants(pages, pageId);
    const remaining = pages.filter((page) => !removeIds.has(page.id));
    setPages(remaining);
    setActivePageId((previous) => {
      if (previous !== pageId && !removeIds.has(previous)) return previous;
      const next = remaining
        .filter((page) => page.space_id === activeSpaceId && page.status !== 'archived')
        .sort((a, b) => Number(a.sort_order) - Number(b.sort_order))[0];
      return next?.id || null;
    });
    setActivePage(null);
    setSidebarOpen(isMobile);
  }, [pages, activeSpaceId, isMobile]);

  const handlePageCreated = useCallback((page) => {
    if (!page) return;
    const summary = {
      ...page,
      excerpt: page.excerpt || '',
      labels: page.labels || [],
    };
    setPages((prev) => [...prev.filter((item) => item.id !== page.id), summary]);
    setActiveSpaceId(page.space_id);
    setActivePage(null);
    setActivePageId(page.id);
    setCreateState(null);
    setCreateError('');
    if (isMobile) setSidebarOpen(false);
  }, [isMobile]);

  const handleToggleFavorite = useCallback((pageId, favorite) => {
    setFavorites((prev) => {
      const next = new Set(prev);
      if (favorite) next.add(pageId);
      else next.delete(pageId);
      return next;
    });
  }, []);

  const handleMovePage = useCallback(async (pageId, parentId) => {
    if (!canEditActive) {
      notify('В этом проекте вики доступна только для чтения', 'error');
      return;
    }
    const { error: moveError } = await movePage({ pageId, parentId });
    if (moveError) {
      notify(wikiErrorText(moveError), 'error');
      return;
    }
    setPages((prev) =>
      prev.map((page) => (page.id === pageId ? { ...page, parent_id: parentId } : page)),
    );
    setActivePage((prev) => (prev && prev.id === pageId ? { ...prev, parent_id: parentId } : prev));
    notify('Страница перемещена', 'success');
  }, [notify, canEditActive]);

  const openCreate = useCallback((options = {}) => {
    if (!canEditActive) {
      notify('В этом проекте вики доступна только для чтения', 'error');
      return;
    }
    setCreateError('');
    setCreateState({
      parentId: options.parentId || null,
      title: options.title || '',
      templateId: options.templateId || '',
    });
    const spaceId = options.spaceId || activeSpaceId;
    if (spaceId) {
      fetchTemplates(spaceId).then(({ templates: rows }) => {
        if (rows.length > 0) setTemplates(rows);
      });
    }
  }, [activeSpaceId, canEditActive, notify]);

  const openImport = useCallback(() => {
    if (!canEditActive) {
      notify('В этом проекте вики доступна только для чтения', 'error');
      return;
    }
    setImportOpen(true);
  }, [canEditActive, notify]);

  const handleImported = useCallback((created = []) => {
    if (created.length === 0) return;
    const summaries = created.map((page) => ({ ...page, labels: page.labels || [] }));
    setPages((prev) => [
      ...prev.filter((page) => !summaries.some((item) => item.id === page.id)),
      ...summaries,
    ]);
    setActiveSpaceId(summaries[0].space_id);
    setActivePage(null);
    setActivePageId(summaries[0].id);
    setPageLoading(true);
  }, []);

  const handleCreate = async (values) => {
    setCreating(true);
    setCreateError('');
    const { page, error: createPageError } = await createPage({
      spaceId: values.spaceId,
      parentId: values.parentId,
      title: values.title,
      kind: values.kind,
      content: values.content,
      status: values.status,
      labels: [],
    });
    setCreating(false);
    if (createPageError) {
      setCreateError(wikiErrorText(createPageError));
      return;
    }
    if (page) {
      handlePageCreated(page);
      notify('Страница создана', 'success');
    }
  };

  const openTrash = useCallback(async () => {
    setTrashOpen(true);    setTrashLoading(true);
    const { pages: rows, error: trashError } = await fetchTrash(projectId);
    setTrashLoading(false);
    if (trashError) {
      notify(wikiErrorText(trashError), 'error');
      setTrashPages([]);
      return;
    }
    setTrashPages(rows);
  }, [projectId, notify]);

  const handleRestoreTrash = async (page) => {
    const { error: restoreError } = await restorePage(page.id);
    if (restoreError) {
      notify(wikiErrorText(restoreError), 'error');
      return;
    }
    setTrashPages((prev) => prev.filter((item) => item.id !== page.id));
    const { pages: rows } = await fetchPageSummaries(projectId, true);
    setPages(rows);
    notify(`«${page.title}» восстановлена`, 'success');
  };

  const handlePurgeTrash = async (page) => {
    const { error: purgeError } = await purgePage(page.id);
    if (purgeError) {
      notify(wikiErrorText(purgeError), 'error');
      return;
    }
    setTrashPages((prev) => prev.filter((item) => item.id !== page.id));
    notify('Страница удалена навсегда', 'success');
  };

  const handleSearchResult = (result) => {
    const summary = {
      ...result,
      deleted_at: null,
      is_pinned: false,
      sort_order: 0,
      created_at: result.updated_at,
      author_id: null,
      last_editor_id: null,
      version: 1,
      icon: null,
    };
    setPages((prev) => (prev.some((item) => item.id === result.id) ? prev : [...prev, summary]));
    setActiveSpaceId(result.space_id);
    setActivePageId(result.id);
    setActivePage(null);
    setPageLoading(true);
    setSearchQuery('');
    setSearchResults(null);
    setSidebarOpen(!isMobile);
  };

  const refreshWorkspace = async () => {
    const { pages: rows, error: pagesError } = await fetchPageSummaries(projectId, true);
    if (pagesError) {
      notify(wikiErrorText(pagesError), 'error');
      return;
    }
    setPages(rows);
    setPageRefreshToken((value) => value + 1);
    notify('Список обновлён', 'success');
  };

  const activeSpaceForSidebar = activeSpace || null;

  return (
    <div className={`wiki-shell ${isMobile ? 'is-mobile' : ''}`}>
      {isMobile && sidebarOpen && (
        <button
          type="button"
          className="wiki-sidebar-backdrop"
          onClick={() => setSidebarOpen(false)}
          aria-label="Закрыть список страниц"
        />
      )}
      <div className={`wiki-sidebar-wrap ${isMobile && sidebarOpen ? 'is-open' : ''} ${isMobile && !sidebarOpen ? 'is-hidden' : ''}`}>
        <WikiSidebar
          spaces={spaces}
          activeSpaceId={activeSpaceId}
          onSpaceChange={handleSpaceChange}
          pages={pages}
          activePageId={activePageId}
          onOpenPage={openPage}
          favorites={favorites}
          query={searchQuery}
          onQueryChange={setSearchQuery}
          searchResults={searchResults}
          searchLoading={searchLoading}
          onSearchResult={handleSearchResult}
          onCreate={() => openCreate()}
          onImport={openImport}
          onTrash={openTrash}
          onRefresh={refreshWorkspace}
          loading={loading}
          isMobile={isMobile}
          onClose={() => setSidebarOpen(false)}
          onlyFavorites={onlyFavorites}
          onToggleOnlyFavorites={() => setOnlyFavorites((value) => !value)}
          onMovePage={handleMovePage}
          canEdit={canEditActive}
        />
      </div>

      <main className="wiki-main scrollbar-slim">
        {loading ? (
          <div className="wiki-loading">
            <Loader2 size={24} className="animate-spin" />
            <p>Загружаем вики…</p>
          </div>
        ) : missing ? (
          <div className="wiki-missing glass-panel">
            <span className="wiki-missing-icon">
              <BookOpen size={26} />
            </span>
            <h2>Вики ещё не подключена</h2>
            <p>
              В базе нет таблиц вики. Примените миграции{' '}
              <code>067_wiki.sql</code> и <code>068_wiki_attachments_access_comments.sql</code>,
              затем нажмите «Проверить снова».
            </p>
            <div className="wiki-missing-actions">
              <a
                className="glass-btn glass-btn-primary"
                href={SUPABASE_SQL_EDITOR_URL}
                target="_blank"
                rel="noreferrer"
              >
                <ExternalLink size={15} /> SQL Editor Supabase
              </a>
              <button type="button" className="glass-btn" onClick={copyMigrationSql}>
                <Copy size={15} /> Скопировать SQL
              </button>
              <button type="button" className="glass-btn" onClick={downloadMigrationSql}>
                <Download size={15} /> Скачать .sql
              </button>
              <button type="button" className="glass-btn" onClick={loadWorkspace}>
                <RefreshCw size={15} /> Проверить снова
              </button>
            </div>
            <details className="wiki-install-help">
              <summary>Как применить миграцию</summary>
              <ol>
                <li>Откройте SQL Editor проекта Supabase.</li>
                <li>Вставьте SQL (кнопка «Скопировать SQL» или скачанный файл).</li>
                <li>Нажмите Run и дождитесь «Success».</li>
                <li>Вернитесь сюда и нажмите «Проверить снова».</li>
              </ol>
              <p>
                Скрипт содержит обе миграции — 067 и 068. Повторный запуск безопасен: таблицы,
                RPC, RLS и стартовые данные создаются один раз.
              </p>
            </details>
          </div>
        ) : error ? (
          <div className="wiki-missing glass-panel">
            <span className="wiki-missing-icon is-error">
              <AlertTriangle size={26} />
            </span>
            <h2>Не удалось открыть вики</h2>
            <p>{error}</p>
            <button type="button" className="glass-btn glass-btn-primary" onClick={loadWorkspace}>
              <RefreshCw size={15} /> Повторить
            </button>
          </div>
        ) : !activePageId ? (
          <div className="wiki-empty-page glass-panel">
            <span className="wiki-empty-mark">
              <Sparkles size={30} />
            </span>
            <h2>{activeSpaceForSidebar?.name || 'Вики'}</h2>
            <p>
              Статьи, инструкции и документы команды в одном месте. Текст хранится в Markdown,
              история версий и совместные правки включены.
            </p>
            <div className="wiki-empty-actions">
              {canEditActive && (
                <button type="button" className="glass-btn glass-btn-primary" onClick={() => openCreate()}>
                  <Plus size={16} /> Новая страница
                </button>
              )}
              <button type="button" className="glass-btn" onClick={() => setSidebarOpen(true)}>
                <BookOpen size={15} /> Все страницы
              </button>
              {canEditActive && (
                <button type="button" className="glass-btn" onClick={openImport}>
                  <Upload size={15} /> Импорт
                </button>
              )}
              <button type="button" className="glass-btn" onClick={openTrash}>
                <Trash2 size={15} /> Корзина
              </button>
            </div>
            {canEditActive && pages.filter((page) => page.status !== 'archived').length === 0 && (
              <div className="wiki-empty-templates">
                {(templates.length > 0 ? templates : DEFAULT_WIKI_TEMPLATES).slice(0, 4).map((template) => (
                  <button
                    key={template.id}
                    type="button"
                    className="wiki-template-card"
                    onClick={() => openCreate({ title: template.name, templateId: template.id })}
                  >
                    <span className="wiki-template-icon">
                      <CheckCircle2 size={15} />
                    </span>
                    <span className="min-w-0">
                      <strong>{template.name}</strong>
                      <small>{template.description}</small>
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
        ) : pageLoading || !activePage ? (
          <div className="wiki-loading">
            <Loader2 size={24} className="animate-spin" />
            <p>Открываем страницу…</p>
          </div>
        ) : (
          <WikiPage
            key={activePage.id}
            page={activePage}
            space={spaces.find((space) => space.id === activePage.space_id) || null}
            pages={pages}
            members={members}
            userId={userId}
            profile={profile}
            canEdit={canEditSpace(spaces.find((space) => space.id === activePage.space_id) || null)}
            favorite={favorites.has(activePage.id)}
            isMobile={isMobile}
            onBack={() => setSidebarOpen(true)}
            onOpenPage={openPage}
            onPageUpdated={handlePageUpdated}
            onPageDeleted={handlePageDeleted}
            onPageCreated={handlePageCreated}
            onToggleFavorite={handleToggleFavorite}
            onCreateLinked={(linkedTitle) =>
              openCreate({ title: linkedTitle, parentId: activePage.id })
            }
            onNotify={notify}
          />
        )}
      </main>

      {createState && (
        <WikiCreateDialog
          spaces={spaces}
          activeSpaceId={activeSpaceId}
          pages={pages}
          templates={templates}
          defaultParentId={createState.parentId}
          defaultTitle={createState.title}
          defaultTemplateId={createState.templateId}
          busy={creating}
          error={createError}
          onCreate={handleCreate}
          onClose={() => {
            setCreateState(null);
            setCreateError('');
          }}
        />
      )}

      {trashOpen && (
        <WikiTrashModal
          pages={trashPages}
          loading={trashLoading}
          canEdit={canEditActive}
          onRestore={handleRestoreTrash}
          onPurge={handlePurgeTrash}
          onClose={() => setTrashOpen(false)}
        />
      )}

      {importOpen && (
        <WikiImportDialog
          spaces={spaces}
          activeSpaceId={activeSpaceId}
          pages={pages}
          defaultParentId={null}
          onImported={handleImported}
          onNotify={notify}
          onClose={() => setImportOpen(false)}
        />
      )}

      {toast && (
        <div className={`wiki-toast is-${toast.type || 'info'}`} role="status">
          {toast.type === 'error' ? <AlertTriangle size={15} /> : <CheckCircle2 size={15} />}
          <span>{toast.message}</span>
          <button type="button" onClick={() => setToast(null)} aria-label="Закрыть">
            ×
          </button>
        </div>
      )}
    </div>
  );
}
