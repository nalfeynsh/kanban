import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  Archive,
  ArrowLeft,
  Bookmark,
  BookOpen,
  Check,
  ChevronRight,
  Clock,
  Copy,
  Download,
  Eye,
  FileCog,
  FileSpreadsheet,
  FileText,
  Globe2,
  History,
  Link2,
  Loader2,
  Lock,
  Menu,
  MessageSquare,
  MoreHorizontal,
  Move,
  Paperclip,
  Pencil,
  Pin,
  Printer,
  Save,
  Share2,
  Star,
  StickyNote,
  Tag,
  Trash2,
  Upload,
  Users,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import Avatar from '../../components/Avatar';
import { supabase } from '../../supabaseClient';
import {
  addComment,
  archivePage,
  autosavePage,
  deleteAttachment,
  deleteComment,
  deletePage,
  duplicatePage,
  fetchComments,
  fetchLinks,
  fetchPageAttachments,
  fetchVersions,
  fetchWatchers,
  getAttachmentUrls,
  isWikiMissing,
  movePage,
  restoreVersion,
  savePage,
  saveTemplate,
  setCommentResolved,
  setPageMeta,
  toggleFavorite,
  toggleWatch,
  uploadAttachment,
  wikiErrorText,
} from './wikiApi';
import { createWikiCollab } from './collab';
import {
  LOCAL_ORIGIN,
  Y,
  applyLocalTextChange,
  captureSelection,
  contentOf,
  createWikiDoc,
  cursorLine,
  encodeDoc,
  replaceAllContent,
  resolveSelection,
  titleOf,
} from './yjs';
import { extractHeadings, makeExcerpt, printableHtml, readingMinutes, renderMarkdown, stripLeadingTitle, wordCount } from './markdown';
import { PAGE_KIND_LABELS, PAGE_STATUS_LABELS } from './wikiTemplates';
import WikiComments from './WikiComments';
import WikiHistory from './WikiHistory';
import WikiPreview from './WikiPreview';
import WikiToolbar from './WikiToolbar';
import WikiAccessDialog from './WikiAccessDialog';
import { WikiConfirm, WikiLinkDialog, WikiMoveDialog, WikiSaveDialog } from './WikiDialogs';
import { attachmentToken, attachmentKindLabel, isImageAttachment, resolveAttachmentTokens } from './wikiAttachments';
import { formatFileSize } from './wikiImport';

const KIND_ICONS = {
  article: FileText,
  document: FileCog,
  note: StickyNote,
};

const SAVE_LABELS = {
  saved: 'Сохранено',
  dirty: 'Есть изменения',
  saving: 'Сохраняем…',
  error: 'Не сохранено',
  offline: 'Нет связи',
};

function formatDate(value, withTime = true) {
  if (!value) return '';
  const date = new Date(value);
  const today = new Date();
  const sameDay = date.toDateString() === today.toDateString();
  if (sameDay) {
    return `сегодня, ${date.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })}`;
  }
  return date.toLocaleString('ru-RU', {
    day: '2-digit',
    month: 'short',
    year: date.getFullYear() === today.getFullYear() ? undefined : 'numeric',
    ...(withTime ? { hour: '2-digit', minute: '2-digit' } : {}),
  });
}

function sanitizeFilename(value) {
  return String(value || 'page')
    .replace(/[\\/:*?"<>|]+/g, '-')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80) || 'page';
}

function downloadBlob(filename, data, type) {
  const blob = data instanceof Blob ? data : new Blob([data], { type });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

function PresenceBar({ peers, status, selfName }) {
  const editing = peers.filter((peer) => peer.editing);
  return (
    <div className="wiki-presence" title={status === 'online' ? 'Синхронизация включена' : 'Синхронизация недоступна'}>
      <span className={`wiki-conn is-${status}`}>
        {status === 'online' ? <Wifi size={12} /> : status === 'connecting' ? <Loader2 size={12} className="animate-spin" /> : <WifiOff size={12} />}
      </span>
      {peers.length === 0 ? (
        <span className="wiki-presence-self">Только вы</span>
      ) : (
        <div className="wiki-presence-avatars">
          {peers.slice(0, 5).map((peer) => (
            <span
              key={peer.user_id}
              className="wiki-peer-avatar"
              title={`${peer.name}${peer.editing ? ' · редактирует' : ' · читает'}${
                peer.cursor?.line ? ` · строка ${peer.cursor.line}` : ''
              }`}
            >
              <Avatar
                name={peer.name}
                color={peer.color}
                src={peer.avatar_url}
                className="h-6 w-6 text-[0.55rem]"
              />
              <span className="wiki-peer-dot" style={{ background: peer.color || '#6366f1' }} />
            </span>
          ))}
          {peers.length > 5 && <span className="wiki-peer-more">+{peers.length - 5}</span>}
        </div>
      )}
      {editing.length > 0 && (
        <span className="wiki-presence-editing">
          {editing.length === 1 ? `${editing[0].name} редактирует` : `${editing.length} редактируют`}
        </span>
      )}
      {!peers.length && selfName && <span className="wiki-presence-hint">Вы — {selfName}</span>}
    </div>
  );
}

function RemoteCursorRail({ peers, content }) {
  const total = Math.max(1, String(content || '').split('\n').length);
  const withCursor = peers.filter((peer) => peer.cursor?.line);
  if (withCursor.length === 0) return null;
  return (
    <div className="wiki-cursor-rail" aria-hidden="true">
      {withCursor.map((peer) => (
        <span
          key={peer.user_id}
          className="wiki-remote-cursor"
          style={{
            top: `${Math.min(100, Math.max(0, ((peer.cursor.line - 1) / total) * 100))}%`,
            background: peer.color || '#6366f1',
          }}
          title={peer.name}
        />
      ))}
    </div>
  );
}

function hasRestrictedAncestor(pages, page) {
  const byId = new Map(pages.map((item) => [item.id, item]));
  let current = page;
  const seen = new Set();
  while (current?.parent_id && !seen.has(current.id)) {
    seen.add(current.id);
    const parent = byId.get(current.parent_id);
    if (!parent) return false;
    if (parent.visibility === 'restricted') return true;
    current = parent;
  }
  return false;
}

export default function WikiPage({
  page,
  space,
  pages = [],
  members = [],
  userId,
  profile,
  canEdit = false,
  favorite = false,
  isMobile = false,
  onBack,
  onOpenPage,
  onPageUpdated,
  onPageDeleted,
  onPageCreated,
  onCreateLinked,
  onToggleFavorite,
  onNotify,
}) {
  const [title, setTitle] = useState(page.title || '');
  const [content, setContent] = useState(page.content_md || '');
  const [labels, setLabels] = useState(Array.isArray(page.labels) ? page.labels : []);
  const [labelInput, setLabelInput] = useState('');
  const [meta, setMeta] = useState({
    version: page.version,
    updated_at: page.updated_at,
    status: page.status,
    author_id: page.author_id,
    last_editor_id: page.last_editor_id,
    created_at: page.created_at,
  });
  const [mode, setMode] = useState(
    page.status === 'draft' || !page.content_md?.trim() ? 'edit' : 'read',
  );
  const [previewOpen, setPreviewOpen] = useState(!isMobile);
  const [tab, setTab] = useState('page');
  const [saveState, setSaveState] = useState('saved');
  const [saveDialog, setSaveDialog] = useState(false);
  const [moveDialog, setMoveDialog] = useState(false);
  const [linkDialog, setLinkDialog] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [infoOpen, setInfoOpen] = useState(!isMobile);
  const [comments, setComments] = useState([]);
  const [commentsLoading, setCommentsLoading] = useState(true);
  const [commentQuote, setCommentQuote] = useState(null);
  const [selectionQuote, setSelectionQuote] = useState(null);
  const [attachments, setAttachments] = useState([]);
  const [attachmentUrls, setAttachmentUrls] = useState(new Map());
  const [attachmentsReady, setAttachmentsReady] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [accessOpen, setAccessOpen] = useState(false);
  const [visibility, setVisibility] = useState(page.visibility === 'restricted' ? 'restricted' : 'space');
  const [shareEnabled, setShareEnabled] = useState(Boolean(page.share_enabled));
  const [shareToken, setShareToken] = useState(page.share_token || '');
  const inheritedRestricted = useMemo(
    () => hasRestrictedAncestor(pages, page),
    [pages, page],
  );
  const privateCollab = visibility === 'restricted' || inheritedRestricted;
  const [versions, setVersions] = useState([]);
  const [versionsLoading, setVersionsLoading] = useState(false);
  const [watching, setWatching] = useState(false);
  const [pinned, setPinned] = useState(Boolean(page.is_pinned));
  const [links, setLinks] = useState({ outgoing: [], incoming: [] });
  const [peers, setPeers] = useState([]);
  const [connStatus, setConnStatus] = useState('connecting');
  const [draft, setDraft] = useState(null);
  const [confirmAction, setConfirmAction] = useState(null);
  const [actionBusy, setActionBusy] = useState(false);

  const docRef = useRef(null);
  const providerRef = useRef(null);
  const peerOriginRef = useRef(null);
  const undoRef = useRef(null);
  const textareaRef = useRef(null);
  const previewRef = useRef(null);
  const imageInputRef = useRef(null);
  const fileInputRef = useRef(null);
  const titleInputRef = useRef(null);
  const menuRef = useRef(null);
  const contentRef = useRef(page.content_md || '');
  const titleRef = useRef(page.title || '');
  const labelsRef = useRef(Array.isArray(page.labels) ? page.labels : []);
  const metaRef = useRef(meta);
  const modeRef = useRef(mode);
  const dirtyRef = useRef(false);
  const savingRef = useRef(false);
  const localRevRef = useRef(0);
  const saveTimerRef = useRef(null);
  const draftTimerRef = useRef(null);
  const pendingSelectionRef = useRef(null);
  const savedSelectionRef = useRef(null);
  const autosaveRef = useRef(null);
  const loadVersionsRef = useRef(null);
  const markDirtyRef = useRef(null);
  const handlePeerEventRef = useRef(null);

  const draftKey = `kanban.wiki.draft.${page.id}.${userId}`;
  const draftKeyRef = useRef(draftKey);
  const isArchived = meta.status === 'archived';
  const KindIcon = KIND_ICONS[page.kind] || FileText;
  const memberById = useMemo(() => new Map(members.map((member) => [member.id, member])), [members]);
  const headings = useMemo(
    () =>
      extractHeadings(content).filter(
        (heading) =>
          !(
            heading.level === 1 &&
            String(heading.text).trim().toLowerCase() === String(title).trim().toLowerCase()
          ),
      ),
    [content, title],
  );
  const words = useMemo(() => wordCount(content), [content]);
  const minutes = useMemo(() => readingMinutes(content), [content]);
  const children = useMemo(
    () => pages.filter((item) => item.parent_id === page.id && item.status !== 'archived'),
    [pages, page.id],
  );
  const openComments = comments.filter((comment) => !comment.resolved_at).length;
  const attachmentUrlById = useMemo(() => {
    const map = new Map();
    attachments.forEach((attachment) => {
      const url = attachmentUrls.get(attachment.storage_path);
      if (url) map.set(String(attachment.id).toLowerCase(), url);
    });
    return map;
  }, [attachments, attachmentUrls]);
  const renderedContent = useMemo(
    () => resolveAttachmentTokens(content, attachmentUrlById),
    [content, attachmentUrlById],
  );


  useEffect(() => {
    contentRef.current = content;
    titleRef.current = title;
    labelsRef.current = labels;
    metaRef.current = meta;
    modeRef.current = mode;
    draftKeyRef.current = draftKey;
  }, [content, title, labels, meta, mode, draftKey]);

  const writeDraft = useCallback(() => {
    try {
      if (dirtyRef.current && contentRef.current !== undefined) {
        localStorage.setItem(
          draftKeyRef.current,
          JSON.stringify({
            title: titleRef.current,
            content: contentRef.current,
            at: Date.now(),
            version: metaRef.current.version,
          }),
        );
      }
    } catch {
      // localStorage может быть недоступен
    }
  }, []);

  const markDirty = useCallback(() => {
    if (!canEdit) return;
    localRevRef.current += 1;
    dirtyRef.current = true;
    setSaveState('dirty');
    if (draftTimerRef.current) window.clearTimeout(draftTimerRef.current);
    draftTimerRef.current = window.setTimeout(() => {
      draftTimerRef.current = null;
      writeDraft();
    }, 800);
    if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    saveTimerRef.current = window.setTimeout(() => {
      saveTimerRef.current = null;
      autosaveRef.current?.();
    }, 1600);
  }, [canEdit, writeDraft]);
  useEffect(() => {
    markDirtyRef.current = markDirty;
  }, [markDirty]);

  const autosaveNow = useCallback(async () => {
    if (!canEdit || !dirtyRef.current || savingRef.current || !docRef.current) return;
    const revision = localRevRef.current;
    let retry = false;
    savingRef.current = true;
    setSaveState('saving');
    const snapshot = {
      title: titleRef.current,
      content: contentRef.current,
      labels: labelsRef.current,
    };
    try {
      const { data, error } = await autosavePage({
        pageId: page.id,
        title: snapshot.title,
        content: snapshot.content,
        labels: snapshot.labels,
        collab: encodeDoc(docRef.current),
      });
      if (error) {
        setSaveState('error');
        onNotify?.(wikiErrorText(error), 'error');
        window.setTimeout(() => autosaveRef.current?.(), 5000);
        return;
      }
      if (revision === localRevRef.current) {
        dirtyRef.current = false;
        setSaveState('saved');
        try {
          localStorage.removeItem(draftKeyRef.current);
        } catch {
          // ignore
        }
        setDraft(null);
      } else {
        setSaveState('dirty');
        retry = true;
      }
      const version = data?.version ?? metaRef.current.version;
      const updatedAt = data?.updated_at ?? new Date().toISOString();
      setMeta((prev) => ({ ...prev, version, updated_at: updatedAt }));
      onPageUpdated?.({
        id: page.id,
        title: snapshot.title,
        excerpt: makeExcerpt(snapshot.content),
        labels: snapshot.labels,
        version,
        updated_at: updatedAt,
      });
      if (data?.checkpoint) loadVersionsRef.current?.();
    } finally {
      savingRef.current = false;
      if (retry) autosaveRef.current?.();
    }
  }, [canEdit, page.id, onNotify, onPageUpdated]);
  useEffect(() => {
    autosaveRef.current = autosaveNow;
  }, [autosaveNow]);

  const loadVersions = useCallback(async () => {
    setVersionsLoading(true);
    const { versions: rows, error } = await fetchVersions(page.id);
    setVersionsLoading(false);
    if (error) {
      onNotify?.(wikiErrorText(error), 'error');
      return;
    }
    setVersions(rows);
  }, [page.id, onNotify]);
  useEffect(() => {
    loadVersionsRef.current = loadVersions;
  }, [loadVersions]);

  const loadComments = useCallback(async () => {
    setCommentsLoading(true);
    const { comments: rows, error } = await fetchComments(page.id);
    setCommentsLoading(false);
    if (error) {
      onNotify?.(wikiErrorText(error), 'error');
      return;
    }
    setComments(rows);
  }, [page.id, onNotify]);

  const loadLinks = useCallback(async () => {
    const result = await fetchLinks(page.id);
    if (!result.error) setLinks({ outgoing: result.outgoing, incoming: result.incoming });
  }, [page.id]);

  const loadAttachments = useCallback(async () => {
    const { attachments: rows, error } = await fetchPageAttachments(page.id);
    if (error) {
      if (isWikiMissing(error)) {
        setAttachmentsReady(false);
        return;
      }
      onNotify?.(wikiErrorText(error), 'error');
      return;
    }
    setAttachments(rows);
    if (rows.length > 0) {
      const { urls } = await getAttachmentUrls(rows);
      setAttachmentUrls(urls);
    } else {
      setAttachmentUrls(new Map());
    }
  }, [page.id, onNotify]);

  const handleSave = useCallback(
    async (summary = '') => {
      if (!canEdit || !docRef.current) return;
      if (saveTimerRef.current) {
        window.clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }
      const revision = localRevRef.current;
      let reschedule = false;
      savingRef.current = true;
      setSaveState('saving');
      try {
        const result = await savePage({
          pageId: page.id,
          title: titleRef.current,
          content: contentRef.current,
          labels: labelsRef.current,
          summary,
          collab: encodeDoc(docRef.current),
          status: 'published',
        });
        if (result.error) {
          setSaveState('error');
          onNotify?.(wikiErrorText(result.error), 'error');
          return;
        }
        const updated = result.page || {};
        if (revision === localRevRef.current) {
          dirtyRef.current = false;
          setSaveState('saved');
          try {
            localStorage.removeItem(draftKeyRef.current);
          } catch {
            // ignore
          }
          setDraft(null);
        } else {
          reschedule = true;
        }
        setMeta((prev) => ({
          ...prev,
          version: result.version ?? updated.version ?? prev.version,
          updated_at: updated.updated_at ?? new Date().toISOString(),
          status: updated.status || 'published',
          last_editor_id: userId,
        }));
        if (Array.isArray(updated.labels)) setLabels(updated.labels);
        onPageUpdated?.({
          ...updated,
          id: page.id,
          title: titleRef.current,
          excerpt: makeExcerpt(contentRef.current),
          labels: labelsRef.current,
          version: result.version ?? updated.version,
          status: updated.status || 'published',
        });
        setSaveDialog(false);
        onNotify?.(`Версия ${result.version ?? updated.version} сохранена`, 'success');
        providerRef.current?.sendPageEvent('saved', {
          version: result.version,
          updated_at: updated.updated_at,
          title: titleRef.current,
        });
        if (tab === 'history') loadVersionsRef.current?.();
        loadLinks();
      } finally {
        savingRef.current = false;
        if (reschedule) autosaveRef.current?.();
      }
    },
    [canEdit, page.id, userId, onNotify, onPageUpdated, tab, loadLinks],
  );

  const handlePeerEvent = useCallback((payload) => {
    if (!payload) return;
    if (payload.event === 'saved') {
      setMeta((prev) => ({
        ...prev,
        version: payload.version ?? prev.version,
        updated_at: payload.updated_at ?? prev.updated_at,
      }));
      onPageUpdated?.({
        id: page.id,
        version: payload.version,
        updated_at: payload.updated_at,
        title: payload.title,
      });
    } else if (payload.event === 'restored') {
      setMeta((prev) => ({
        ...prev,
        version: payload.version ?? prev.version,
        updated_at: payload.updated_at ?? prev.updated_at,
      }));
      loadVersionsRef.current?.();
    }
  }, [page.id, onPageUpdated]);
  useEffect(() => {
    handlePeerEventRef.current = handlePeerEvent;
  }, [handlePeerEvent]);

  // Инициализация Yjs, провайдера и подписок на страницу.
  useEffect(() => {
    const doc = createWikiDoc({
      content: page.content_md || '',
      title: page.title || '',
      state: page.collab_state || null,
    });
    docRef.current = doc;
    const ytext = doc.getText('content');
    const ytitle = doc.getText('title');
    contentRef.current = ytext.toString();
    titleRef.current = ytitle.toString();
    setContent(contentRef.current);
    setTitle(titleRef.current);
    setMode(page.status === 'draft' || !contentRef.current.trim() ? 'edit' : 'read');

    const undo = new Y.UndoManager([ytext, ytitle], {
      trackedOrigins: new Set([LOCAL_ORIGIN]),
      captureTimeout: 600,
    });
    undoRef.current = undo;

    const handleUpdate = (update, origin) => {
      const nextContent = ytext.toString();
      const nextTitle = ytitle.toString();
      contentRef.current = nextContent;
      titleRef.current = nextTitle;
      setContent(nextContent);
      setTitle(nextTitle);
      if (origin !== peerOriginRef.current) markDirtyRef.current?.();
    };

    const handleBeforeTransaction = (transaction) => {
      if (transaction.origin !== peerOriginRef.current) return;
      const textarea = textareaRef.current;
      if (textarea && document.activeElement === textarea) {
        pendingSelectionRef.current = captureSelection(
          ytext,
          textarea.selectionStart,
          textarea.selectionEnd,
        );
      }
    };
    const handleAfterTransaction = (transaction) => {
      if (transaction.origin !== peerOriginRef.current) return;
      const relative = pendingSelectionRef.current;
      if (relative) {
        const absolute = resolveSelection(doc, relative);
        pendingSelectionRef.current = absolute ? { absolute } : null;
      }
    };

    doc.on('update', handleUpdate);
    doc.on('beforeTransaction', handleBeforeTransaction);
    doc.on('afterTransaction', handleAfterTransaction);

    const provider = createWikiCollab({
      pageId: page.id,
      doc,
      privateChannel: privateCollab,
      user: {
        id: userId,
        name: profile?.full_name || 'Сотрудник',
        color: profile?.color,
        avatar_url: profile?.avatar_url,
      },
      onPeers: setPeers,
      onStatus: setConnStatus,
      onPageEvent: (payload) => handlePeerEventRef.current?.(payload),
      onError: (error) => {
        if (error?.message) onNotify?.(`Синхронизация: ${error.message}`, 'error');
      },
    });
    providerRef.current = provider;
    peerOriginRef.current = provider.origin;
    provider.updatePresence({ editing: modeRef.current === 'edit' });

    const loadWatchers = async () => {
      const { watchers } = await fetchWatchers(page.id);
      setWatching(watchers.includes(userId));
    };
    loadWatchers();

    try {
      const raw = localStorage.getItem(draftKeyRef.current);
      if (raw) {
        const stored = JSON.parse(raw);
        if (
          stored &&
          (stored.content !== page.content_md || stored.title !== page.title) &&
          stored.content !== undefined
        ) {
          setDraft(stored);
        }
      }
    } catch {
      // ignore
    }

    loadComments();
    loadLinks();
    loadAttachments();
    loadVersions();

    const commentChannel = supabase
      .channel(`wiki-comments:${page.id}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'wiki_comments', filter: `page_id=eq.${page.id}` },
        (payload) => {
          if (payload.eventType === 'INSERT' && payload.new?.id) {
            setComments((prev) =>
              prev.some((item) => item.id === payload.new.id) ? prev : [...prev, payload.new],
            );
          } else if (payload.eventType === 'UPDATE' && payload.new?.id) {
            setComments((prev) => {
              if (payload.new.deleted_at) return prev.filter((item) => item.id !== payload.new.id);
              return prev.map((item) => (item.id === payload.new.id ? payload.new : item));
            });
          } else if (payload.eventType === 'DELETE' && payload.old?.id) {
            setComments((prev) => prev.filter((item) => item.id !== payload.old.id));
          }
        },
      )
      .subscribe();

    return () => {
      if (dirtyRef.current) writeDraft();
      if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
      if (draftTimerRef.current) window.clearTimeout(draftTimerRef.current);
      doc.off('update', handleUpdate);
      doc.off('beforeTransaction', handleBeforeTransaction);
      doc.off('afterTransaction', handleAfterTransaction);
      undo.destroy();
      provider.destroy();
      supabase.removeChannel(commentChannel);
      doc.destroy();
      docRef.current = null;
      providerRef.current = null;
      undoRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page.id]);

  useEffect(() => {
    providerRef.current?.updatePresence({ editing: mode === 'edit' });
    if (mode === 'edit') {
      window.setTimeout(() => textareaRef.current?.focus(), 0);
    }
  }, [mode]);

  useLayoutEffect(() => {
    const pending = pendingSelectionRef.current;
    if (!pending?.absolute) return;
    const textarea = textareaRef.current;
    pendingSelectionRef.current = null;
    if (!textarea || document.activeElement !== textarea) return;
    try {
      textarea.setSelectionRange(pending.absolute.start, pending.absolute.end);
    } catch {
      // ignore
    }
  }, [content]);

  useEffect(() => {
    const onKeyDown = (event) => {
      const key = String(event.key || '').toLowerCase();
      if ((event.ctrlKey || event.metaKey) && key === 's') {
        event.preventDefault();
        handleSave('');
      }
      if ((event.ctrlKey || event.metaKey) && key === 'k' && modeRef.current === 'edit') {
        event.preventDefault();
        savedSelectionRef.current = {
          start: textareaRef.current?.selectionStart ?? 0,
          end: textareaRef.current?.selectionEnd ?? 0,
        };
        setLinkDialog(true);
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [handleSave]);

  useEffect(() => {
    if (!menuOpen) return undefined;
    const onClick = (event) => {
      if (menuRef.current && !menuRef.current.contains(event.target)) setMenuOpen(false);
    };
    document.addEventListener('mousedown', onClick);
    return () => document.removeEventListener('mousedown', onClick);
  }, [menuOpen]);

  const updateCursor = () => {
    const textarea = textareaRef.current;
    if (!textarea) return;
    const cursor = cursorLine(contentRef.current, textarea.selectionStart);
    providerRef.current?.updatePresence({ cursor, editing: modeRef.current === 'edit' });
  };

  const applyContent = (next, caret = null) => {
    const old = contentRef.current;
    contentRef.current = next;
    setContent(next);
    const doc = docRef.current;
    const ytext = doc?.getText('content');
    if (doc && ytext) {
      applyLocalTextChange(doc, ytext, old, next);
    } else {
      markDirtyRef.current?.();
    }
    if (caret !== null) {
      window.requestAnimationFrame(() => {
        const textarea = textareaRef.current;
        if (!textarea) return;
        textarea.focus();
        textarea.setSelectionRange(caret, caret);
        updateCursor();
      });
    }
  };

  const handleContentInput = (event) => {
    const next = event.target.value;
    const old = contentRef.current;
    contentRef.current = next;
    setContent(next);
    const doc = docRef.current;
    const ytext = doc?.getText('content');
    if (doc && ytext) applyLocalTextChange(doc, ytext, old, next);
    else markDirtyRef.current?.();
    updateCursor();
  };

  const handleTitleInput = (event) => {
    const next = event.target.value;
    const old = titleRef.current;
    titleRef.current = next;
    setTitle(next);
    const doc = docRef.current;
    const ytitle = doc?.getText('title');
    if (doc && ytitle) applyLocalTextChange(doc, ytitle, old, next);
    else markDirtyRef.current?.();
  };

  const replaceRange = (start, end, text) => {
    const current = contentRef.current;
    const next = current.slice(0, start) + text + current.slice(end);
    applyContent(next, start + text.length);
  };

  const wrapSelection = (before, after, placeholder = '') => {
    const textarea = textareaRef.current;
    if (!textarea) return;
    const start = textarea.selectionStart;
    const end = textarea.selectionEnd;
    const selected = contentRef.current.slice(start, end) || placeholder;
    replaceRange(start, end, `${before}${selected}${after}`);
  };

  const prefixLines = (prefix) => {
    const textarea = textareaRef.current;
    if (!textarea) return;
    const current = contentRef.current;
    const start = textarea.selectionStart;
    const end = textarea.selectionEnd;
    const lineStart = current.lastIndexOf('\n', Math.max(0, start - 1)) + 1;
    const lineEndIndex = current.indexOf('\n', end);
    const lineEnd = lineEndIndex === -1 ? current.length : lineEndIndex;
    const block = current.slice(lineStart, lineEnd);
    const isSingleEmpty = !block.trim();
    if (isSingleEmpty) {
      replaceRange(lineStart, lineEnd, `${prefix}`);
      return;
    }
    const prefixed = block
      .split('\n')
      .map((line) => (line.trim() ? `${prefix}${line}` : line))
      .join('\n');
    replaceRange(lineStart, lineEnd, prefixed);
  };

  const insertBlock = (text) => {
    const textarea = textareaRef.current;
    if (!textarea) return;
    const start = textarea.selectionStart;
    const end = textarea.selectionEnd;
    const before = contentRef.current.slice(0, start);
    const needsNewline = before.length > 0 && !before.endsWith('\n') ? '\n' : '';
    replaceRange(start, end, `${needsNewline}${text}`);
  };

  const uploadFiles = async (fileList, preferredKind = 'file') => {
    if (!canEdit || !page.id) return;
    const files = Array.from(fileList || []).slice(0, 5);
    if (files.length === 0) return;
    if (!attachmentsReady) {
      onNotify?.('Вложения не подключены: примените миграцию 068', 'error');
      return;
    }
    setUploading(true);
    let uploaded = 0;
    for (const file of files) {
      const { attachment, error } = await uploadAttachment({
        pageId: page.id,
        file,
        userId,
      });
      if (error || !attachment) {
        onNotify?.(wikiErrorText(error) || 'Не удалось загрузить файл', 'error');
        continue;
      }
      uploaded += 1;
      setAttachments((prev) => [...prev, attachment]);
      const { urls } = await getAttachmentUrls([attachment]);
      const signed = urls.get(attachment.storage_path);
      if (signed) {
        setAttachmentUrls((prev) => new Map(prev).set(attachment.storage_path, signed));
      }
      const isImage = preferredKind === 'image' || isImageAttachment(attachment);
      const label = String(attachment.file_name || 'файл').replace(/[[\]]/g, '');
      const markdown = isImage
        ? `![${label}](${attachmentToken(attachment.id)})`
        : `[${label}](${attachmentToken(attachment.id)})`;
      insertBlock(`${markdown}\n`);
    }
    setUploading(false);
    if (uploaded > 0) {
      onNotify?.(
        uploaded === 1 ? 'Файл прикреплён' : `Прикреплено файлов: ${uploaded}`,
        'success',
      );
    }
  };

  const handleAttachmentInput = (event, kind) => {
    uploadFiles(event.target.files, kind);
    event.target.value = '';
  };

  const handleEditorPaste = (event) => {
    if (!canEdit) return;
    const files = Array.from(event.clipboardData?.files || []).filter((file) =>
      file.type.startsWith('image/'),
    );
    if (files.length > 0) {
      event.preventDefault();
      uploadFiles(files, 'image');
    }
  };

  const handleEditorDrop = (event) => {
    if (!canEdit) return;
    const files = Array.from(event.dataTransfer?.files || []);
    if (files.length === 0) return;
    event.preventDefault();
    uploadFiles(files, files.every((file) => file.type.startsWith('image/')) ? 'image' : 'file');
  };

  const removeAttachment = async (attachment) => {
    const { error } = await deleteAttachment(attachment);
    if (error) {
      onNotify?.(wikiErrorText(error), 'error');
      return;
    }
    setAttachments((prev) => prev.filter((item) => item.id !== attachment.id));
    onNotify?.('Файл удалён', 'success');
  };

  const insertAttachmentLink = (attachment) => {
    const label = String(attachment.file_name || 'файл').replace(/[[\]]/g, '');
    const markdown = isImageAttachment(attachment)
      ? `![${label}](${attachmentToken(attachment.id)})`
      : `[${label}](${attachmentToken(attachment.id)})`;
    insertBlock(`${markdown}\n`);
  };

  const handleTextareaKeyDown = (event) => {
    if (event.nativeEvent?.isComposing) return;
    const textarea = event.currentTarget;
    const key = String(event.key || '').toLowerCase();
    const metaKey = event.ctrlKey || event.metaKey;

    if (metaKey && key === 'z') {
      event.preventDefault();
      if (event.shiftKey) undoRef.current?.redo();
      else undoRef.current?.undo();
      return;
    }
    if (metaKey && key === 'y') {
      event.preventDefault();
      undoRef.current?.redo();
      return;
    }
    if (metaKey && key === 'b') {
      event.preventDefault();
      wrapSelection('**', '**', 'жирный');
      return;
    }
    if (metaKey && key === 'i') {
      event.preventDefault();
      wrapSelection('*', '*', 'курсив');
      return;
    }

    if (event.key === 'Tab') {
      event.preventDefault();
      const start = textarea.selectionStart;
      const end = textarea.selectionEnd;
      const current = contentRef.current;
      if (event.shiftKey) {
        let removeAt = start;
        let count = 0;
        while (removeAt > 0 && count < 2 && current[removeAt - 1] === ' ') {
          removeAt -= 1;
          count += 1;
        }
        if (count > 0) replaceRange(removeAt, start, '');
      } else {
        replaceRange(start, end, '  ');
      }
      return;
    }

    if (event.key === 'Enter' && !event.shiftKey) {
      const start = textarea.selectionStart;
      if (start !== textarea.selectionEnd) return;
      const current = contentRef.current;
      const lineStart = current.lastIndexOf('\n', Math.max(0, start - 1)) + 1;
      const line = current.slice(lineStart, start);
      const match = line.match(/^(\s*)([-*+]|\d{1,9}[.)])\s+(\[[ xX]\]\s+)?(.*)$/);
      if (!match) return;
      event.preventDefault();
      const [, indent, marker, task, text] = match;
      if (!text.trim()) {
        replaceRange(lineStart, start, indent);
        return;
      }
      const nextMarker = /\d/.test(marker) ? `${Number.parseInt(marker, 10) + 1}.` : marker;
      const nextTask = task ? '[ ] ' : '';
      const insert = `\n${indent}${nextMarker} ${nextTask}`;
      replaceRange(start, start, insert);
    }
  };

  const insertWikiLink = (target) => {
    const selection = savedSelectionRef.current || {
      start: textareaRef.current?.selectionStart ?? 0,
      end: textareaRef.current?.selectionEnd ?? 0,
    };
    const selected = contentRef.current.slice(selection.start, selection.end);
    const label = (selected || target.title).replace(/[|\]]/g, ' ');
    replaceRange(selection.start, selection.end, `[[page:${target.id}|${label}]]`);
    setLinkDialog(false);
  };

  const openWikiLinkDialog = () => {
    savedSelectionRef.current = {
      start: textareaRef.current?.selectionStart ?? 0,
      end: textareaRef.current?.selectionEnd ?? 0,
    };
    setLinkDialog(true);
  };

  const insertExternalLink = () => {
    const textarea = textareaRef.current;
    if (!textarea) return;
    const url = window.prompt('Адрес ссылки', 'https://');
    if (!url) return;
    const selected = contentRef.current.slice(textarea.selectionStart, textarea.selectionEnd);
    replaceRange(
      textarea.selectionStart,
      textarea.selectionEnd,
      `[${selected || url}](${url})`,
    );
  };

  const insertImage = () => {
    const textarea = textareaRef.current;
    if (!textarea) return;
    const url = window.prompt('Ссылка на изображение', 'https://');
    if (!url) return;
    const alt = window.prompt('Подпись изображения', '') || '';
    replaceRange(textarea.selectionStart, textarea.selectionEnd, `![${alt}](${url})`);
  };

  const insertTable = () => {
    insertBlock(
      '| Колонка 1 | Колонка 2 |\n| --- | --- |\n| Значение | Значение |\n',
    );
  };

  const insertCodeBlock = () => {
    const textarea = textareaRef.current;
    if (!textarea) return;
    const selected = contentRef.current.slice(textarea.selectionStart, textarea.selectionEnd);
    replaceRange(
      textarea.selectionStart,
      textarea.selectionEnd,
      `\n\`\`\`\n${selected || ''}\n\`\`\`\n`,
    );
  };

  const insertCallout = () => {
    insertBlock('> [!NOTE]\n> Текст заметки\n');
  };

  const scrollToHeading = (heading) => {
    if (mode === 'read') {
      const target = previewRef.current?.querySelector(`#${window.CSS?.escape ? window.CSS.escape(heading.id) : heading.id}`);
      target?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }
    const textarea = textareaRef.current;
    if (!textarea) return;
    const lines = contentRef.current.split('\n');
    const index = lines.findIndex(
      (line) => line.replace(/^#{1,6}\s+/, '').replace(/\s+#+\s*$/, '').trim() === heading.text,
    );
    if (index < 0) return;
    const position = lines.slice(0, index).join('\n').length + (index > 0 ? 1 : 0);
    textarea.focus();
    textarea.setSelectionRange(position, position);
    textarea.scrollTop = (index / Math.max(1, lines.length)) * textarea.scrollHeight;
  };

  const addLabel = () => {
    const value = labelInput.trim().replace(/^#/, '');
    if (!value || labels.includes(value)) {
      setLabelInput('');
      return;
    }
    const next = [...labels, value].slice(0, 20);
    setLabels(next);
    labelsRef.current = next;
    setLabelInput('');
    markDirty();
  };

  const removeLabel = (label) => {
    const next = labels.filter((item) => item !== label);
    setLabels(next);
    labelsRef.current = next;
    markDirty();
  };

  const handleToggleWatch = async () => {
    const { watched, error } = await toggleWatch({ pageId: page.id, userId, watched: watching });
    if (error) {
      onNotify?.(wikiErrorText(error), 'error');
      return;
    }
    setWatching(watched);
    onNotify?.(watched ? 'Вы подписаны на комментарии' : 'Подписка снята', 'success');
  };

  const handleFavoriteClick = async () => {
    const result = await toggleFavorite({ pageId: page.id, userId, favorite });
    if (result.error) {
      onNotify?.(wikiErrorText(result.error), 'error');
      return;
    }
    onToggleFavorite?.(page.id, result.favorite);
  };

  const handleTogglePin = async () => {
    setMenuOpen(false);
    const next = !pinned;
    const { error } = await setPageMeta({ pageId: page.id, pinned: next });
    if (error) {
      onNotify?.(wikiErrorText(error), 'error');
      return;
    }
    setPinned(next);
    onPageUpdated?.({ id: page.id, is_pinned: next });
    onNotify?.(next ? 'Страница закреплена' : 'Страница откреплена', 'success');
  };

  const handleCopyLink = async () => {
    const url = `${window.location.origin}/#wiki/${page.id}`;
    try {
      await navigator.clipboard.writeText(url);
      onNotify?.('Ссылка скопирована', 'success');
    } catch {
      onNotify?.(url, 'info');
    }
    setMenuOpen(false);
  };

  const exportMarkdown = () => {
    downloadBlob(
      `${sanitizeFilename(titleRef.current)}.md`,
      resolveAttachmentTokens(contentRef.current, attachmentUrlById),
      'text/markdown;charset=utf-8',
    );
    setMenuOpen(false);
  };

  const buildPrintable = () => {
    const pageTitles = new Set(pages.map((item) => String(item.title || '').toLowerCase()));
    const pageTitlesById = new Map(pages.map((item) => [item.id, item.title]));
    return printableHtml({
      title: titleRef.current || 'Без названия',
      html: renderMarkdown(stripLeadingTitle(renderedContent, titleRef.current), { pageTitles, pageTitlesById }),
      author: memberById.get(meta.author_id)?.full_name,
      updatedAt: meta.updated_at,
    });
  };

  const exportHtml = () => {
    downloadBlob(`${sanitizeFilename(titleRef.current)}.html`, buildPrintable(), 'text/html;charset=utf-8');
    setMenuOpen(false);
  };

  const exportWord = async () => {
    setMenuOpen(false);
    try {
      const { buildWikiDocx } = await import('./wikiExport');
      const blob = await buildWikiDocx({
        title: titleRef.current || 'Без названия',
        content: contentRef.current,
        author: memberById.get(meta.author_id)?.full_name || '',
        updatedAt: formatDate(meta.updated_at),
        projectName: space?.name || '',
      });
      downloadBlob(
        `${sanitizeFilename(titleRef.current)}.docx`,
        blob,
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      );
      onNotify?.('Word-файл готов', 'success');
    } catch (error) {
      onNotify?.(error.message || 'Не удалось подготовить Word-файл', 'error');
    }
  };

  const exportExcel = async () => {
    setMenuOpen(false);
    try {
      const { buildWikiXlsx } = await import('./wikiExport');
      const blob = await buildWikiXlsx({
        title: titleRef.current || 'Без названия',
        content: contentRef.current,
        author: memberById.get(meta.author_id)?.full_name || '',
        updatedAt: formatDate(meta.updated_at),
        projectName: space?.name || '',
      });
      downloadBlob(
        `${sanitizeFilename(titleRef.current)}.xlsx`,
        blob,
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      );
      onNotify?.('Excel-файл готов', 'success');
    } catch (error) {
      onNotify?.(error.message || 'Не удалось подготовить Excel-файл', 'error');
    }
  };

  const printPage = () => {
    setMenuOpen(false);
    const win = window.open('', '_blank');
    if (!win) {
      onNotify?.('Разрешите всплывающие окна, чтобы напечатать страницу', 'error');
      return;
    }
    win.document.write(buildPrintable());
    win.document.close();
    win.focus();
    window.setTimeout(() => win.print(), 350);
  };

  const handleDuplicate = async () => {
    setMenuOpen(false);
    const { page: copy, error } = await duplicatePage(page.id);
    if (error) {
      onNotify?.(wikiErrorText(error), 'error');
      return;
    }
    onPageCreated?.(copy);
    onNotify?.(`Создана копия «${copy.title}»`, 'success');
  };

  const handleSaveAsTemplate = async () => {
    setMenuOpen(false);
    const name = window.prompt('Название шаблона', titleRef.current || 'Шаблон');
    if (!name) return;
    const { error } = await saveTemplate({
      spaceId: page.space_id,
      name,
      description: `Шаблон из страницы «${titleRef.current}»`,
      kind: page.kind,
      content: contentRef.current,
      icon: page.icon || 'file-text',
    });
    if (error) {
      onNotify?.(wikiErrorText(error), 'error');
      return;
    }
    onNotify?.('Шаблон сохранён', 'success');
  };

  const handleArchive = async () => {
    setActionBusy(true);
    const { error } = await archivePage(page.id, !isArchived);
    setActionBusy(false);
    setConfirmAction(null);
    if (error) {
      onNotify?.(wikiErrorText(error), 'error');
      return;
    }
    const status = isArchived ? 'published' : 'archived';
    setMeta((prev) => ({ ...prev, status }));
    onPageUpdated?.({ id: page.id, status });
    onNotify?.(isArchived ? 'Страница возвращена из архива' : 'Страница отправлена в архив', 'success');
  };

  const handleDelete = async () => {
    setActionBusy(true);
    const { error } = await deletePage(page.id);
    setActionBusy(false);
    setConfirmAction(null);
    if (error) {
      onNotify?.(wikiErrorText(error), 'error');
      return;
    }
    onPageDeleted?.(page.id);
    onNotify?.('Страница перемещена в корзину', 'success');
  };

  const handleMove = async (parentId) => {
    setActionBusy(true);
    const { error } = await movePage({ pageId: page.id, parentId });
    setActionBusy(false);
    if (error) {
      onNotify?.(wikiErrorText(error), 'error');
      return;
    }
    setMoveDialog(false);
    onPageUpdated?.({ id: page.id, parent_id: parentId });
    onNotify?.('Страница перемещена', 'success');
  };

  const handleRestoreVersion = async (version) => {
    setActionBusy(true);
    const { page: updated, error } = await restoreVersion(version.id);
    setActionBusy(false);
    if (error) {
      onNotify?.(wikiErrorText(error), 'error');
      return;
    }
    if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    const doc = docRef.current;
    let collabSaveFailed = false;
    if (doc) {
      replaceAllContent(doc, updated.content_md || '', updated.title || '');
      contentRef.current = contentOf(doc);
      titleRef.current = titleOf(doc);
      setContent(contentRef.current);
      setTitle(titleRef.current);
      const saved = await autosavePage({
        pageId: page.id,
        title: titleRef.current,
        content: contentRef.current,
        labels: updated.labels || [],
        collab: encodeDoc(doc),
      });
      if (saved.error) {
        collabSaveFailed = true;
        onNotify?.(wikiErrorText(saved.error), 'error');
      }
    }
    dirtyRef.current = collabSaveFailed;
    setSaveState(collabSaveFailed ? 'error' : 'saved');
    setLabels(Array.isArray(updated.labels) ? updated.labels : []);
    setMeta((prev) => ({
      ...prev,
      version: updated.version ?? prev.version,
      updated_at: updated.updated_at ?? new Date().toISOString(),
      status: updated.status || prev.status,
    }));
    onPageUpdated?.({
      ...updated,
      id: page.id,
      excerpt: makeExcerpt(updated.content_md || ''),
    });
    setTab('page');
    setMode('read');
    providerRef.current?.sendPageEvent('restored', {
      version: updated.version,
      updated_at: updated.updated_at,
    });
    loadVersions();
    onNotify?.(`Восстановлена версия ${version.version}`, 'success');
  };

  const handleAddComment = async ({ body, parentId, quote, anchor }) => {
    const quoteText =
      typeof quote === 'string' ? quote : quote?.text || anchor?.text || '';
    const result = await addComment({
      pageId: page.id,
      authorId: userId,
      body,
      parentId,
      quote: quoteText,
      anchorPrefix: anchor?.prefix || '',
      anchorSuffix: anchor?.suffix || '',
      anchorOccurrence: anchor?.occurrence || 1,
    });
    if (result.comment) {
      setComments((prev) =>
        prev.some((item) => item.id === result.comment.id) ? prev : [...prev, result.comment],
      );
      setCommentQuote(null);
    }
    return result;
  };

  const scrollToQuote = (comment) => {
    const quote = String(comment?.quote || '').trim();
    const root = previewRef.current;
    if (!quote || !root) return false;
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const nodes = [];
    let full = '';
    let node = walker.nextNode();
    while (node) {
      nodes.push({ node, start: full.length });
      full += node.nodeValue || '';
      node = walker.nextNode();
    }
    const prefix = String(comment.anchor_prefix || '');
    const suffix = String(comment.anchor_suffix || '');
    const wanted = Number(comment.anchor_occurrence) || 1;
    const candidates = [];
    let from = 0;
    let index = full.indexOf(quote, from);
    while (index !== -1) {
      const before = full.slice(Math.max(0, index - 60), index);
      const after = full.slice(index + quote.length, index + quote.length + 60);
      let score = 0;
      if (prefix && before.endsWith(prefix)) score += 3;
      if (suffix && after.startsWith(suffix)) score += 4;
      candidates.push({ index, score });
      from = index + Math.max(1, quote.length);
      index = full.indexOf(quote, from);
    }
    if (candidates.length === 0) return false;
    candidates.sort((a, b) => b.score - a.score || a.index - b.index);
    const target = candidates[Math.min(wanted - 1, candidates.length - 1)] || candidates[0];
    const start = target.index;
    const end = start + quote.length;
    const startNode = nodes.find(
      (item) => start >= item.start && start < item.start + (item.node.nodeValue || '').length,
    );
    const endNode = nodes.find(
      (item) => end > item.start && end <= item.start + (item.node.nodeValue || '').length,
    );
    if (!startNode || !endNode) return false;
    try {
      const range = document.createRange();
      range.setStart(startNode.node, start - startNode.start);
      range.setEnd(endNode.node, end - endNode.start);
      const selection = window.getSelection();
      selection?.removeAllRanges();
      selection?.addRange(range);
      const container = startNode.node.parentElement;
      container?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return true;
    } catch {
      return false;
    }
  };

  const handleShowComment = (comment) => {
    setTab('page');
    setMode('read');
    setSelectionQuote(null);
    window.setTimeout(() => {
      if (!scrollToQuote(comment)) {
        onNotify?.('Фрагмент не найден — возможно, текст уже изменился', 'info');
      }
    }, 140);
  };

  const handleAccessSaved = ({ page: updatedPage, visibility: nextVisibility, shareEnabled: nextShare, shareToken: nextToken }) => {
    if (nextVisibility) setVisibility(nextVisibility);
    setShareEnabled(Boolean(nextShare));
    setShareToken(nextToken || '');
    if (updatedPage) onPageUpdated?.(updatedPage);
    const nextPrivate = nextVisibility === 'restricted' || inheritedRestricted;
    if (nextPrivate !== privateCollab) {
      onNotify?.('Доступ изменён. Страница перезагрузится, чтобы применить приватный канал.', 'info');
      window.setTimeout(() => window.location.reload(), 500);
    }
  };

  const handleResolveComment = async (comment, resolved) => {
    setComments((prev) =>
      prev.map((item) =>
        item.id === comment.id
          ? {
              ...item,
              resolved_at: resolved ? new Date().toISOString() : null,
              resolved_by: resolved ? userId : null,
            }
          : item,
      ),
    );
    const { error } = await setCommentResolved({ commentId: comment.id, resolved, userId });
    if (error) {
      onNotify?.(wikiErrorText(error), 'error');
      loadComments();
    }
  };

  const handleDeleteComment = async (comment) => {
    setConfirmAction({ type: 'comment', comment });
  };

  const confirmDeleteComment = async () => {
    const comment = confirmAction?.comment;
    if (!comment) return;
    setActionBusy(true);
    const { error } = await deleteComment(comment.id);
    setActionBusy(false);
    setConfirmAction(null);
    if (error) {
      onNotify?.(wikiErrorText(error), 'error');
      return;
    }
    setComments((prev) => prev.filter((item) => item.id !== comment.id));
    onNotify?.('Комментарий удалён', 'success');
  };

  const confirmRemoveAttachment = async () => {
    const attachment = confirmAction?.attachment;
    if (!attachment) return;
    setActionBusy(true);
    await removeAttachment(attachment);
    setActionBusy(false);
    setConfirmAction(null);
  };

  const restoreDraft = () => {
    if (!draft) return;
    replaceAllContent(docRef.current, draft.content, draft.title || titleRef.current);
    contentRef.current = draft.content;
    titleRef.current = draft.title || titleRef.current;
    setContent(contentRef.current);
    setTitle(titleRef.current);
    setDraft(null);
    setMode('edit');
    try {
      localStorage.removeItem(draftKeyRef.current);
    } catch {
      // ignore
    }
    markDirty();
    onNotify?.('Черновик восстановлен', 'success');
  };

  const discardDraft = () => {
    setDraft(null);
    try {
      localStorage.removeItem(draftKeyRef.current);
    } catch {
      // ignore
    }
  };

  const startEditing = () => {
    setMode('edit');
    setTab('page');
  };

  const ancestors = useMemo(() => {
    const byId = new Map(pages.map((item) => [item.id, item]));
    const result = [];
    let cursor = page.parent_id ? byId.get(page.parent_id) : null;
    let guard = 0;
    while (cursor && guard < 30) {
      result.unshift(cursor);
      cursor = cursor.parent_id ? byId.get(cursor.parent_id) : null;
      guard += 1;
    }
    return result;
  }, [pages, page.parent_id]);

  const statusLabel = PAGE_STATUS_LABELS[meta.status] || meta.status;
  const kindLabel = PAGE_KIND_LABELS[page.kind] || 'Статья';
  const author = memberById.get(meta.author_id);
  const editor = memberById.get(meta.last_editor_id);
  const unresolvedOutgoing = links.outgoing.filter((link) => !link.page);
  const incoming = links.incoming.filter((link) => link.page);

  return (
    <article className="wiki-page">
      <div className="wiki-page-topbar">
        <div className="wiki-breadcrumbs">
          {isMobile && (
            <button type="button" className="wiki-icon-btn" onClick={onBack} aria-label="К страницам">
              <ArrowLeft size={17} />
            </button>
          )}
          <button type="button" className="wiki-breadcrumb-space" onClick={onBack}>
            <BookOpen size={13} />
            {space?.name || 'Вики'}
          </button>
          {ancestors.map((item) => (
            <span key={item.id} className="wiki-breadcrumb-item">
              <ChevronRight size={12} />
              <button type="button" onClick={() => onOpenPage?.(item.id)}>
                {item.title}
              </button>
            </span>
          ))}
          <ChevronRight size={12} />
          <span className="wiki-breadcrumb-current">{title || 'Без названия'}</span>
        </div>

        <div className="wiki-page-actions">
          <PresenceBar peers={peers} status={connStatus} selfName={profile?.full_name} />
          <button
            type="button"
            className={`wiki-icon-btn ${favorite ? 'is-starred' : ''}`}
            onClick={handleFavoriteClick}
            title={favorite ? 'Убрать из избранного' : 'В избранное'}
            aria-pressed={favorite}
          >
            <Star size={16} fill={favorite ? 'currentColor' : 'none'} />
          </button>
          <button
            type="button"
            className={`wiki-icon-btn ${watching ? 'is-watched' : ''}`}
            onClick={handleToggleWatch}
            title={watching ? 'Вы подписаны на комментарии' : 'Следить за комментариями'}
            aria-pressed={watching}
          >
            <Bookmark size={16} fill={watching ? 'currentColor' : 'none'} />
          </button>
          {canEdit && (
            <button
              type="button"
              className="wiki-icon-btn"
              onClick={() => setAccessOpen(true)}
              title={visibility === 'restricted' ? 'Ограниченный доступ' : 'Доступ к странице'}
            >
              {visibility === 'restricted' ? <Lock size={16} /> : <Globe2 size={16} />}
            </button>
          )}
          {canEdit && (
            <div className="wiki-menu-wrap" ref={menuRef}>
              <button
                type="button"
                className="wiki-icon-btn"
                onClick={() => setMenuOpen((value) => !value)}
                aria-label="Действия со страницей"
                aria-expanded={menuOpen}
              >
                <MoreHorizontal size={18} />
              </button>
              {menuOpen && (
                <div className="wiki-menu">
                  <button type="button" onClick={handleDuplicate}>
                    <Copy size={14} /> Дублировать
                  </button>
                  <button type="button" onClick={handleTogglePin}>
                    <Pin size={14} /> {pinned ? 'Открепить' : 'Закрепить'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      setMoveDialog(true);
                    }}
                  >
                    <Move size={14} /> Переместить
                  </button>
                  <button type="button" onClick={handleCopyLink}>
                    <Share2 size={14} /> Ссылка на страницу
                  </button>
                  <button type="button" onClick={exportMarkdown}>
                    <Download size={14} /> Скачать .md
                  </button>
                  <button type="button" onClick={exportHtml}>
                    <Download size={14} /> Скачать .html
                  </button>
                  <button type="button" onClick={exportWord}>
                    <FileText size={14} /> Скачать .docx
                  </button>
                  <button type="button" onClick={exportExcel}>
                    <FileSpreadsheet size={14} /> Скачать .xlsx
                  </button>
                  <button type="button" onClick={printPage}>
                    <Printer size={14} /> Печать / PDF
                  </button>
                  <button type="button" onClick={handleSaveAsTemplate}>
                    <FileText size={14} /> Сохранить как шаблон
                  </button>
                  <div className="wiki-menu-sep" />
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      setConfirmAction({ type: 'archive' });
                    }}
                  >
                    <Archive size={14} /> {isArchived ? 'Вернуть из архива' : 'В архив'}
                  </button>
                  <button
                    type="button"
                    className="is-danger"
                    onClick={() => {
                      setMenuOpen(false);
                      setConfirmAction({ type: 'delete' });
                    }}
                  >
                    <Trash2 size={14} /> Удалить
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {draft && (
        <div className="wiki-draft-banner">
          <div>
            <strong>Найден несохранённый черновик</strong>
            <span>
              {' '}
              от {formatDate(draft.at)} — возможно, изменения не успели сохраниться.
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <button type="button" className="glass-btn !px-2 !py-1 !text-[0.68rem]" onClick={discardDraft}>
              Удалить
            </button>
            <button
              type="button"
              className="glass-btn glass-btn-primary !px-2 !py-1 !text-[0.68rem]"
              onClick={restoreDraft}
            >
              Восстановить
            </button>
          </div>
        </div>
      )}

      <header className="wiki-page-head">
        <div className="wiki-title-row">
          <span className="wiki-kind-icon" title={kindLabel}>
            <KindIcon size={18} />
          </span>
          {mode === 'edit' && canEdit ? (
            <input
              ref={titleInputRef}
              className="wiki-title-input"
              value={title}
              onChange={handleTitleInput}
              onBlur={() => {
                if (!title.trim()) {
                  handleTitleInput({ target: { value: 'Без названия' } });
                }
              }}
              placeholder="Название страницы"
              maxLength={200}
            />
          ) : (
            <h1 className="wiki-title">{title || 'Без названия'}</h1>
          )}
          <span className={`wiki-status-badge is-${meta.status}`}>{statusLabel}</span>
          <span className="wiki-kind-badge">{kindLabel}</span>
        </div>

        <div className="wiki-meta-row">
          <span>
            <UserIcon /> {author?.full_name || 'Сотрудник'}
          </span>
          <span>
            <Clock size={12} /> обновлено {formatDate(meta.updated_at)}
          </span>
          {editor && editor.id !== author?.id && <span>правил(а) {editor.full_name}</span>}
          <span>v{meta.version}</span>
          <span>{words} слов · {minutes} мин чтения</span>
          {page.status === 'draft' && <span className="wiki-meta-accent">черновик</span>}
          {visibility === 'restricted' && (
            <span className="wiki-meta-accent">
              <Lock size={11} /> ограниченный доступ
            </span>
          )}
        </div>
      </header>

      <div className="wiki-tabs-row">
        <div className="wiki-tabs">
          <button
            type="button"
            className={tab === 'page' ? 'is-active' : ''}
            onClick={() => setTab('page')}
          >
            <FileText size={14} /> Страница
          </button>
          <button
            type="button"
            className={tab === 'history' ? 'is-active' : ''}
            onClick={() => {
              setTab('history');
              loadVersions();
            }}
          >
            <History size={14} /> История <span className="wiki-tab-count">{meta.version}</span>
          </button>
          <button
            type="button"
            className={tab === 'comments' ? 'is-active' : ''}
            onClick={() => setTab('comments')}
          >
            <MessageSquare size={14} /> Комментарии
            {openComments > 0 && <span className="wiki-tab-count">{openComments}</span>}
          </button>
        </div>

        <div className="wiki-view-actions">
          {tab === 'page' && canEdit && mode === 'read' && (
            <button type="button" className="glass-btn glass-btn-primary !px-2.5 !py-1.5 !text-xs" onClick={startEditing}>
              <Pencil size={14} /> Редактировать
            </button>
          )}
          {tab === 'page' && mode === 'edit' && (
            <>
              <button
                type="button"
                className="glass-btn !px-2 !py-1.5 !text-xs"
                onClick={() => setPreviewOpen((value) => !value)}
                title="Показать/скрыть предпросмотр"
              >
                <Eye size={14} /> {previewOpen ? 'Скрыть просмотр' : 'Просмотр'}
              </button>
              <button
                type="button"
                className="glass-btn !px-2 !py-1.5 !text-xs"
                onClick={() => setSaveDialog(true)}
                title="Сохранить с комментарием"
              >
                <Save size={14} /> С комментарием
              </button>
              <button
                type="button"
                className="glass-btn glass-btn-primary !px-2.5 !py-1.5 !text-xs"
                onClick={() => handleSave('')}
                disabled={saveState === 'saving'}
              >
                {saveState === 'saving' ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
                Сохранить
              </button>
            </>
          )}
          {tab === 'page' && mode === 'edit' && (
            <button
              type="button"
              className="glass-btn !px-2 !py-1.5 !text-xs"
              onClick={() => setMode('read')}
            >
              <Check size={14} /> Готово
            </button>
          )}
          <button
            type="button"
            className={`wiki-icon-btn ${infoOpen ? 'is-active' : ''}`}
            onClick={() => setInfoOpen((value) => !value)}
            title="О странице"
          >
            <Menu size={16} />
          </button>
        </div>
      </div>

      {tab === 'page' && (
        <div className={`wiki-page-body ${infoOpen ? 'with-info' : ''}`}>
          <div className="wiki-page-content">
            {saveState !== 'saved' && canEdit && (
              <div className={`wiki-save-note is-${saveState}`}>
                {saveState === 'saving' ? <Loader2 size={12} className="animate-spin" /> : null}
                {SAVE_LABELS[saveState] || saveState}
                {saveState === 'dirty' && <span> · автосохранение через пару секунд</span>}
              </div>
            )}

            {mode === 'read' ? (
              <div className="wiki-read-wrap">
                <WikiPreview
                  content={renderedContent}
                  title={title}
                  pages={pages}
                  onOpenPage={onOpenPage}
                  onCreateLinked={onCreateLinked}
                  onSelection={setSelectionQuote}
                  previewRef={previewRef}
                />
                {selectionQuote?.text && (
                  <button
                    type="button"
                    className="wiki-quote-fab"
                    onClick={() => {
                      setCommentQuote(selectionQuote);
                      setSelectionQuote(null);
                      setTab('comments');
                    }}
                  >
                    <MessageSquare size={14} /> Комментировать выделенное
                  </button>
                )}
              </div>
            ) : (
              <>
                <WikiToolbar
                  onWrap={wrapSelection}
                  onLinePrefix={prefixLines}
                  onBlock={insertBlock}
                  onLink={insertExternalLink}
                  onWikiLink={openWikiLinkDialog}
                  onImage={insertImage}
                  onUploadImage={() => {
                    textareaRef.current?.focus();
                    imageInputRef.current?.click();
                  }}
                  onUploadFile={() => {
                    textareaRef.current?.focus();
                    fileInputRef.current?.click();
                  }}
                  onTable={insertTable}
                  onCodeBlock={insertCodeBlock}
                  onCallout={insertCallout}
                />
                <input
                  ref={imageInputRef}
                  type="file"
                  accept="image/*"
                  multiple
                  className="hidden"
                  onChange={(event) => handleAttachmentInput(event, 'image')}
                />
                <input
                  ref={fileInputRef}
                  type="file"
                  multiple
                  className="hidden"
                  onChange={(event) => handleAttachmentInput(event, 'file')}
                />
                {uploading && (
                  <div className="wiki-upload-note">
                    <Loader2 size={12} className="animate-spin" /> Загружаем файл…
                  </div>
                )}
                <div className={`wiki-editor-layout ${previewOpen ? 'with-preview' : ''}`}>
                  <div className="wiki-editor-pane">
                    <textarea
                      ref={textareaRef}
                      className="wiki-textarea scrollbar-slim"
                      value={content}
                      onChange={handleContentInput}
                      onKeyDown={handleTextareaKeyDown}
                      onPaste={handleEditorPaste}
                      onDrop={handleEditorDrop}
                      onDragOver={(event) => {
                        if (canEdit) event.preventDefault();
                      }}
                      onSelect={updateCursor}
                      onClick={updateCursor}
                      onKeyUp={updateCursor}
                      placeholder="Пишите здесь. Markdown поддерживается: # заголовок, **жирный**, - список, [[Ссылка на страницу]]."
                      spellCheck
                    />
                    <RemoteCursorRail peers={peers} content={content} />
                  </div>
                  {previewOpen && (
                    <div className="wiki-preview-pane">
                      <div className="wiki-preview-label">Предпросмотр</div>
                      <WikiPreview
                        content={renderedContent}
                        title={title}
                        pages={pages}
                        onOpenPage={onOpenPage}
                        onCreateLinked={onCreateLinked}
                      />
                    </div>
                  )}
                </div>
                <div className="wiki-editor-foot">
                  <span>Markdown · {words} слов</span>
                  <span>
                    <kbd>Ctrl</kbd>+<kbd>S</kbd> сохранить · <kbd>Ctrl</kbd>+<kbd>K</kbd> ссылка
                  </span>
                </div>
              </>
            )}
          </div>

          {infoOpen && (
            <aside className="wiki-info">
              {headings.length > 0 && (
                <section className="wiki-info-block">
                  <h3>
                    <ChevronRight size={13} /> Содержание
                  </h3>
                  <div className="wiki-toc">
                    {headings.map((heading) => (
                      <button
                        key={heading.id}
                        type="button"
                        className={`wiki-toc-link is-h${heading.level}`}
                        onClick={() => scrollToHeading(heading)}
                      >
                        {heading.text}
                      </button>
                    ))}
                  </div>
                </section>
              )}

              <section className="wiki-info-block">
                <h3>
                  <Tag size={13} /> Метки
                </h3>
                <div className="wiki-labels">
                  {labels.length === 0 && <span className="wiki-info-muted">Меток нет</span>}
                  {labels.map((label) => (
                    <span key={label} className="wiki-label">
                      {label}
                      {canEdit && (
                        <button type="button" onClick={() => removeLabel(label)} aria-label={`Убрать метку ${label}`}>
                          <X size={10} />
                        </button>
                      )}
                    </span>
                  ))}
                </div>
                {canEdit && (
                  <input
                    className="glass-input wiki-label-input"
                    value={labelInput}
                    onChange={(event) => setLabelInput(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter' || event.key === ',') {
                        event.preventDefault();
                        addLabel();
                      }
                    }}
                    placeholder="Добавить метку"
                    maxLength={40}
                  />
                )}
              </section>

              <section className="wiki-info-block">
                <h3>
                  <Paperclip size={13} /> Файлы {attachments.length > 0 ? `(${attachments.length})` : ''}
                </h3>
                {!attachmentsReady && (
                  <p className="wiki-info-muted">
                    Вложения не подключены. Примените миграцию 068.
                  </p>
                )}
                {attachmentsReady && attachments.length === 0 && (
                  <p className="wiki-info-muted">Файлов пока нет</p>
                )}
                {attachments.length > 0 && (
                  <div className="wiki-attachment-list">
                    {attachments.map((attachment) => {
                      const url = attachmentUrls.get(attachment.storage_path);
                      return (
                        <div key={attachment.id} className="wiki-attachment-row">
                          <a
                            className="wiki-attachment-main"
                            href={url || undefined}
                            target="_blank"
                            rel="noreferrer"
                            onClick={(event) => {
                              if (!url) event.preventDefault();
                            }}
                            title={url ? 'Открыть файл' : 'Ссылка обновится после перезагрузки'}
                          >
                            <Paperclip size={13} />
                            <span className="min-w-0 flex-1">
                              <span className="wiki-attachment-name">{attachment.file_name}</span>
                              <span className="wiki-attachment-meta">
                                {attachmentKindLabel(attachment.mime_type)} · {formatFileSize(attachment.size_bytes || 0)}
                              </span>
                            </span>
                          </a>
                          {canEdit && mode === 'edit' && (
                            <button
                              type="button"
                              className="wiki-icon-btn"
                              title="Вставить ссылку"
                              onClick={() => insertAttachmentLink(attachment)}
                            >
                              <Link2 size={12} />
                            </button>
                          )}
                          {canEdit && (
                            <button
                              type="button"
                              className="wiki-icon-btn wiki-icon-danger"
                              title="Удалить файл"
                              onClick={() => setConfirmAction({ type: 'attachment', attachment })}
                            >
                              <Trash2 size={12} />
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
                {canEdit && attachmentsReady && mode === 'edit' && (
                  <button
                    type="button"
                    className="wiki-attach-add"
                    onClick={() => {
                      textareaRef.current?.focus();
                      fileInputRef.current?.click();
                    }}
                  >
                    <Upload size={12} /> Прикрепить файл
                  </button>
                )}
              </section>

              {children.length > 0 && (
                <section className="wiki-info-block">
                  <h3>
                    <FileText size={13} /> Дочерние страницы
                  </h3>
                  <div className="wiki-link-list">
                    {children.map((child) => (
                      <button key={child.id} type="button" className="wiki-link-row" onClick={() => onOpenPage?.(child.id)}>
                        <ChevronRight size={12} />
                        <span className="min-w-0 flex-1 truncate">{child.title}</span>
                      </button>
                    ))}
                  </div>
                </section>
              )}

              {(incoming.length > 0 || unresolvedOutgoing.length > 0) && (
                <section className="wiki-info-block">
                  <h3>
                    <Link2 size={13} /> Связи
                  </h3>
                  <div className="wiki-link-list">
                    {incoming.map((link) => (
                      <button
                        key={`in-${link.id}`}
                        type="button"
                        className="wiki-link-row"
                        onClick={() => onOpenPage?.(link.page.id)}
                      >
                        <ArrowLeft size={12} />
                        <span className="min-w-0 flex-1 truncate">{link.page.title}</span>
                        <span className="wiki-link-kind">ссылается</span>
                      </button>
                    ))}
                    {unresolvedOutgoing.map((link) => (
                      <button
                        key={`out-${link.id}`}
                        type="button"
                        className="wiki-link-row is-missing"
                        onClick={() => onCreateLinked?.(link.target_title)}
                      >
                        <Link2 size={12} />
                        <span className="min-w-0 flex-1 truncate">{link.target_title}</span>
                        <span className="wiki-link-kind">создать</span>
                      </button>
                    ))}
                  </div>
                </section>
              )}

              <section className="wiki-info-block">
                <h3>
                  <Users size={13} /> Наблюдают
                </h3>
                <div className="wiki-watchers">
                  <Avatar
                    name={profile?.full_name}
                    color={profile?.color}
                    src={profile?.avatar_url}
                    className="h-6 w-6 text-[0.55rem]"
                  />
                  <span className="wiki-info-muted">
                    {watching
                      ? 'Вы следите за обсуждением'
                      : 'Подписка не оформлена — нажмите закладку в шапке'}
                  </span>
                </div>
              </section>

              <section className="wiki-info-block wiki-info-stats">
                <div>
                  <span>{words}</span>
                  <small>слов</small>
                </div>
                <div>
                  <span>{minutes}</span>
                  <small>мин</small>
                </div>
                <div>
                  <span>{meta.version}</span>
                  <small>версия</small>
                </div>
                <button
                  type="button"
                  className="wiki-info-link"
                  onClick={() => {
                    setTab('history');
                    loadVersions();
                  }}
                >
                  Вся история <ChevronRight size={12} />
                </button>
              </section>
            </aside>
          )}
        </div>
      )}

      {tab === 'history' && (
        <WikiHistory
          page={{ ...page, content_md: content, title, version: meta.version }}
          versions={versions}
          loading={versionsLoading}
          members={members}
          busy={actionBusy}
          canEdit={canEdit}
          onRestore={handleRestoreVersion}
          onNotify={onNotify}
        />
      )}

      {accessOpen && (
        <WikiAccessDialog
          page={{ ...page, visibility, share_enabled: shareEnabled, share_token: shareToken }}
          members={members}
          currentUserId={userId}
          inheritedRestricted={inheritedRestricted}
          onClose={() => setAccessOpen(false)}
          onSaved={handleAccessSaved}
          onNotify={onNotify}
        />
      )}

      {tab === 'comments' && (
        <WikiComments
          comments={comments}
          members={members}
          currentUserId={userId}
          canEdit={canEdit}
          canComment={Boolean(userId)}
          loading={commentsLoading}
          quote={commentQuote}
          onClearQuote={() => setCommentQuote(null)}
          onAdd={handleAddComment}
          onShowInPage={handleShowComment}
          onResolve={handleResolveComment}
          onDelete={handleDeleteComment}
          onNotify={onNotify}
        />
      )}

      {saveDialog && (
        <WikiSaveDialog
          page={{ ...page, version: meta.version, title }}
          busy={saveState === 'saving'}
          onSave={(summary) => handleSave(summary)}
          onClose={() => setSaveDialog(false)}
        />
      )}

      {moveDialog && (
        <WikiMoveDialog
          page={{ ...page, parent_id: page.parent_id }}
          pages={pages}
          busy={actionBusy}
          onMove={handleMove}
          onClose={() => setMoveDialog(false)}
        />
      )}

      {linkDialog && (
        <WikiLinkDialog
          pages={pages}
          currentPageId={page.id}
          onInsert={insertWikiLink}
          onClose={() => setLinkDialog(false)}
        />
      )}

      {confirmAction?.type === 'delete' && (
        <WikiConfirm
          title="Удалить страницу?"
          message={`«${title || 'Без названия'}» и её дочерние страницы попадут в корзину. Их можно восстановить.`}
          confirmLabel="В корзину"
          danger
          busy={actionBusy}
          onConfirm={handleDelete}
          onClose={() => setConfirmAction(null)}
        />
      )}

      {confirmAction?.type === 'archive' && (
        <WikiConfirm
          title={isArchived ? 'Вернуть страницу из архива?' : 'Отправить страницу в архив?'}
          message={
            isArchived
              ? 'Страница снова появится в дереве и станет доступна для редактирования.'
              : 'Страница скроется из дерева, но останется доступной по ссылке и в архиве.'
          }
          confirmLabel={isArchived ? 'Вернуть' : 'В архив'}
          busy={actionBusy}
          onConfirm={handleArchive}
          onClose={() => setConfirmAction(null)}
        />
      )}

      {confirmAction?.type === 'attachment' && (
        <WikiConfirm
          title="Удалить файл?"
          message={`«${confirmAction.attachment?.file_name || 'Файл'}» будет удалён со страницы и из хранилища. Ссылки на него в тексте перестанут работать.`}
          confirmLabel="Удалить файл"
          danger
          busy={actionBusy}
          onConfirm={confirmRemoveAttachment}
          onClose={() => setConfirmAction(null)}
        />
      )}

      {confirmAction?.type === 'comment' && (
        <WikiConfirm
          title="Удалить комментарий?"
          message="Комментарий исчезнет из обсуждения. Это действие не затрагивает версии страницы."
          confirmLabel="Удалить"
          danger
          busy={actionBusy}
          onConfirm={confirmDeleteComment}
          onClose={() => setConfirmAction(null)}
        />
      )}
    </article>
  );
}

function UserIcon() {
  return <Users size={12} />;
}
