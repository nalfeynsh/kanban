import { useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  FileText,
  Loader2,
  Upload,
  X,
} from 'lucide-react';
import { WikiModal } from './WikiDialogs';
import WikiPreview from './WikiPreview';
import { importPage } from './wikiApi';
import { ensureTitleHeading, formatFileSize, MAX_IMPORT_FILES, parseImportFile } from './wikiImport';

function flattenPages(pages, spaceId) {
  const map = new Map();
  pages
    .filter((page) => page.space_id === spaceId && page.status !== 'archived')
    .forEach((page) => map.set(page.id, { ...page, children: [] }));
  const roots = [];
  map.forEach((page) => {
    const parent = page.parent_id ? map.get(page.parent_id) : null;
    if (parent) parent.children.push(page);
    else roots.push(page);
  });
  const result = [];
  const walk = (nodes, depth) => {
    nodes
      .sort((a, b) => Number(a.sort_order) - Number(b.sort_order))
      .forEach((node) => {
        result.push({ ...node, depth });
        walk(node.children, depth + 1);
      });
  };
  walk(roots, 0);
  return result;
}

export default function WikiImportDialog({
  spaces = [],
  activeSpaceId,
  pages = [],
  defaultParentId = null,
  onClose,
  onImported,
  onNotify,
}) {
  const [spaceId, setSpaceId] = useState(activeSpaceId || spaces[0]?.id || '');
  const [parentId, setParentId] = useState(defaultParentId || '');
  const [status, setStatus] = useState('published');
  const [entries, setEntries] = useState([]);
  const [selectedId, setSelectedId] = useState(null);
  const [busy, setBusy] = useState(false);
  const [parsing, setParsing] = useState(false);
  const [errors, setErrors] = useState([]);
  const [dragOver, setDragOver] = useState(false);
  const inputRef = useRef(null);

  const pageOptions = flattenPages(pages, spaceId);
  const selected = entries.find((entry) => entry.id === selectedId) || entries[0] || null;
  const validEntries = entries.filter((entry) => entry.content && !entry.error);
  const previewContent = selected && !selected.error
    ? ensureTitleHeading(selected.content, selected.title)
    : '';
  const previewSource = previewContent.length > 60000
    ? `${previewContent.slice(0, 60000)}\n\n… показаны первые 60 000 символов`
    : previewContent;

  const addFiles = async (fileList) => {
    const files = Array.from(fileList || []).slice(0, MAX_IMPORT_FILES);
    if (files.length === 0) return;
    setErrors([]);
    setParsing(true);
    const parsed = [];
    for (const file of files) {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
      try {
        const data = await parseImportFile(file);
        parsed.push({ id, ...data, error: '' });
      } catch (error) {
        parsed.push({
          id,
          name: file.name,
          size: file.size,
          title: file.name,
          content: '',
          kind: 'article',
          warnings: [],
          imageCount: 0,
          error: error.message || 'Не удалось прочитать файл',
        });
      }
    }
    setParsing(false);
    setEntries((prev) => [...prev, ...parsed].slice(0, MAX_IMPORT_FILES));
    setSelectedId((prev) => prev || parsed[0]?.id || null);
  };

  const updateEntry = (id, patch) => {
    setEntries((prev) => prev.map((entry) => (entry.id === id ? { ...entry, ...patch } : entry)));
  };

  const removeEntry = (id) => {
    setEntries((prev) => prev.filter((entry) => entry.id !== id));
    if (selectedId === id) setSelectedId(null);
  };

  const submit = async () => {
    if (busy || validEntries.length === 0) return;
    setBusy(true);
    setErrors([]);
    const created = [];
    const failed = [];
    for (const entry of validEntries) {
      const title = entry.title.trim() || entry.name;
      const content = ensureTitleHeading(entry.content, title);
      const result = await importPage({
        spaceId,
        parentId: parentId || null,
        title,
        kind: entry.kind,
        content,
        status,
        labels: [],
        sourceName: entry.name,
      });
      if (result.error) {
        failed.push(`${entry.name}: ${result.error.message || 'ошибка импорта'}`);
      } else if (result.page) {
        created.push(result.page);
      }
    }
    setBusy(false);
    if (created.length > 0) {
      onImported?.(created);
      onNotify?.(`Импортировано страниц: ${created.length}`, 'success');
    }
    if (failed.length > 0) {
      setErrors(failed);
      return;
    }
    onClose?.();
  };

  return (
    <WikiModal
      title="Импорт документов"
      subtitle="Markdown, TXT и Word (.docx) → новая страница вики"
      onClose={busy ? undefined : onClose}
      wide
      footer={
        <>
          <span className="wiki-import-foot-hint">
            {validEntries.length > 0
              ? `К импорту: ${validEntries.length}`
              : 'Добавьте хотя бы один файл'}
          </span>
          <button type="button" className="glass-btn" onClick={onClose} disabled={busy}>
            Отмена
          </button>
          <button
            type="button"
            className="glass-btn glass-btn-primary"
            onClick={submit}
            disabled={busy || parsing || validEntries.length === 0}
          >
            {busy ? <Loader2 size={15} className="animate-spin" /> : <Upload size={15} />}
            {busy ? 'Импортируем…' : `Импортировать ${validEntries.length || ''}`}
          </button>
        </>
      }
    >
      <div className="wiki-import-grid">
        <div className="wiki-import-main">
          <div
            className={`wiki-dropzone ${dragOver ? 'is-over' : ''}`}
            onDragOver={(event) => {
              event.preventDefault();
              setDragOver(true);
            }}
            onDragLeave={() => setDragOver(false)}
            onDrop={(event) => {
              event.preventDefault();
              setDragOver(false);
              if (!parsing && !busy) addFiles(event.dataTransfer.files);
            }}
            onClick={() => {
              if (!parsing && !busy) inputRef.current?.click();
            }}
            role="button"
            tabIndex={0}
            onKeyDown={(event) => {
              if ((event.key === 'Enter' || event.key === ' ') && !parsing && !busy) {
                inputRef.current?.click();
              }
            }}
          >
            <span className="wiki-dropzone-icon">
              {parsing ? <Loader2 size={22} className="animate-spin" /> : <Upload size={22} />}
            </span>
            <strong>{parsing ? 'Разбираем файлы…' : 'Перетащите файлы сюда'}</strong>
            <span>{parsing ? 'DOCX может занять несколько секунд' : 'или нажмите, чтобы выбрать'}</span>
            <small>.md, .markdown, .txt, .docx · до {MAX_IMPORT_FILES} файлов · до 15 МБ</small>
            <input
              ref={inputRef}
              type="file"
              accept=".md,.markdown,.mdown,.txt,.text,.docx"
              multiple
              className="hidden"
              onChange={(event) => {
                addFiles(event.target.files);
                event.target.value = '';
              }}
            />
          </div>

          {entries.length > 0 && (
            <div className="wiki-import-list">
              {entries.map((entry) => (
                <button
                  key={entry.id}
                  type="button"
                  className={`wiki-import-row ${selected?.id === entry.id ? 'is-active' : ''} ${
                    entry.error ? 'is-error' : ''
                  }`}
                  onClick={() => setSelectedId(entry.id)}
                >
                  <span className="wiki-import-row-icon">
                    {entry.error ? <AlertTriangle size={15} /> : <FileText size={15} />}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="wiki-import-row-name">{entry.name}</span>
                    <span className="wiki-import-row-meta">
                      {formatFileSize(entry.size)}
                      {entry.error ? ` · ${entry.error}` : ` · ${entry.content.length.toLocaleString('ru-RU')} символов`}
                    </span>
                  </span>
                  <span
                    role="button"
                    tabIndex={0}
                    className="wiki-icon-btn"
                    onClick={(event) => {
                      event.stopPropagation();
                      removeEntry(entry.id);
                    }}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter' || event.key === ' ') {
                        event.preventDefault();
                        event.stopPropagation();
                        removeEntry(entry.id);
                      }
                    }}
                    aria-label={`Убрать ${entry.name}`}
                  >
                    <X size={14} />
                  </span>
                </button>
              ))}
            </div>
          )}

          {errors.length > 0 && (
            <div className="wiki-import-errors">
              <AlertTriangle size={15} />
              <div>
                {errors.map((error) => (
                  <p key={error}>{error}</p>
                ))}
              </div>
            </div>
          )}

          <div className="wiki-import-settings">
            <label className="wiki-field">
              <span>Пространство</span>
              <select
                className="glass-input"
                value={spaceId}
                onChange={(event) => {
                  setSpaceId(event.target.value);
                  setParentId('');
                }}
                disabled={busy}
              >
                {spaces.map((space) => (
                  <option key={space.id} value={space.id}>
                    {space.project_id ? `Проект · ${space.name}` : `Команда · ${space.name}`}
                  </option>
                ))}
              </select>
            </label>
            <label className="wiki-field">
              <span>Родительская страница</span>
              <select
                className="glass-input"
                value={parentId}
                onChange={(event) => setParentId(event.target.value)}
                disabled={busy}
              >
                <option value="">Корень пространства</option>
                {pageOptions.map((page) => (
                  <option key={page.id} value={page.id}>
                    {'— '.repeat(page.depth)}
                    {page.title}
                  </option>
                ))}
              </select>
            </label>
            <label className="wiki-field">
              <span>Статус после импорта</span>
              <select
                className="glass-input"
                value={status}
                onChange={(event) => setStatus(event.target.value)}
                disabled={busy}
              >
                <option value="published">Опубликовать</option>
                <option value="draft">Оставить черновиком</option>
              </select>
            </label>
          </div>
        </div>

        <div className="wiki-import-preview">
          {!selected ? (
            <div className="wiki-empty-small">
              <FileText size={24} />
              <p>Выберите файл, чтобы увидеть предпросмотр</p>
            </div>
          ) : selected.error ? (
            <div className="wiki-empty-small">
              <AlertTriangle size={24} />
              <p>{selected.error}</p>
            </div>
          ) : (
            <>
              <label className="wiki-field">
                <span>Название страницы</span>
                <input
                  className="glass-input"
                  value={selected.title}
                  onChange={(event) => updateEntry(selected.id, { title: event.target.value })}
                  maxLength={200}
                  disabled={busy}
                />
              </label>
              <div className="wiki-import-preview-head">
                <span className="wiki-import-badge">
                  {selected.kind === 'document' ? 'Документ' : 'Статья'}
                </span>
                {selected.imageCount > 0 && (
                  <span className="wiki-import-warning">
                    <AlertTriangle size={11} /> изображений пропущено: {selected.imageCount}
                  </span>
                )}
                {selected.warnings.map((warning) => (
                  <span key={warning} className="wiki-import-warning">
                    <AlertTriangle size={11} /> {warning}
                  </span>
                ))}
              </div>
              <div className="wiki-import-preview-body scrollbar-slim">
                <WikiPreview content={previewSource} title={selected.title} pages={pages} />
              </div>
              <div className="wiki-import-preview-foot">
                <CheckCircle2 size={12} />
                Источник: {selected.name}
              </div>
            </>
          )}
        </div>
      </div>
    </WikiModal>
  );
}
