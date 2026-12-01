import { useEffect, useState } from 'react';
import { AlertTriangle, Link2, Search, X } from 'lucide-react';

export function WikiModal({ title, subtitle, onClose, children, footer, wide = false, compact = false }) {
  useEffect(() => {
    const onKeyDown = (event) => {
      if (event.key === 'Escape') onClose?.();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  return (
    <div
      className="modal-overlay !z-[95]"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose?.();
      }}
    >
      <div
        className={`glass-panel wiki-modal ${wide ? 'wiki-modal-wide' : ''} ${compact ? 'wiki-modal-compact' : ''}`}
        role="dialog"
        aria-modal="true"
        aria-label={title}
      >
        <div className="wiki-modal-head">
          <div className="min-w-0">
            <h2>{title}</h2>
            {subtitle && <p>{subtitle}</p>}
          </div>
          <button type="button" className="wiki-icon-btn" onClick={onClose} aria-label="Закрыть">
            <X size={17} />
          </button>
        </div>
        <div className="wiki-modal-body scrollbar-slim">{children}</div>
        {footer && <div className="wiki-modal-foot">{footer}</div>}
      </div>
    </div>
  );
}

export function WikiConfirm({
  title = 'Подтвердите действие',
  message,
  confirmLabel = 'Подтвердить',
  danger = false,
  busy = false,
  onConfirm,
  onClose,
}) {
  return (
    <WikiModal
      title={title}
      onClose={onClose}
      compact
      footer={
        <>
          <button type="button" className="glass-btn" onClick={onClose} disabled={busy}>
            Отмена
          </button>
          <button
            type="button"
            className={`glass-btn ${danger ? 'glass-btn-danger' : 'glass-btn-primary'}`}
            onClick={onConfirm}
            disabled={busy}
          >
            {busy ? 'Выполняем…' : confirmLabel}
          </button>
        </>
      }
    >
      <div className="flex items-start gap-3">
        <AlertTriangle size={20} className={danger ? 'text-rose-500' : 'text-amber-500'} />
        <p className="text-sm leading-relaxed text-slate-700 dark:text-slate-200">{message}</p>
      </div>
    </WikiModal>
  );
}

export function WikiSaveDialog({ page, busy, onSave, onClose }) {
  const [summary, setSummary] = useState('');

  return (
    <WikiModal
      title="Сохранить версию"
      subtitle={`Версия ${Number(page?.version || 0) + 1} · ${page?.title || 'Без названия'}`}
      onClose={onClose}
      compact
      footer={
        <>
          <button type="button" className="glass-btn" onClick={onClose} disabled={busy}>
            Отмена
          </button>
          <button
            type="button"
            className="glass-btn glass-btn-primary"
            onClick={() => onSave(summary)}
            disabled={busy}
          >
            {busy ? 'Сохраняем…' : 'Сохранить'}
          </button>
        </>
      }
    >
      <label className="wiki-field">
        <span>Что изменилось</span>
        <input
          className="glass-input"
          value={summary}
          onChange={(event) => setSummary(event.target.value)}
          placeholder="Необязательно: краткое описание правки"
          maxLength={200}
          autoFocus
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault();
              onSave(summary);
            }
          }}
        />
      </label>
      <p className="wiki-hint">
        Версия сохранится в истории. Черновик и автосохранение останутся доступны до этого шага.
      </p>
    </WikiModal>
  );
}

function collectDescendants(pages, rootId) {
  const childrenByParent = new Map();
  pages.forEach((page) => {
    const key = page.parent_id || 'root';
    if (!childrenByParent.has(key)) childrenByParent.set(key, []);
    childrenByParent.get(key).push(page);
  });
  const result = new Set([rootId]);
  const stack = [rootId];
  while (stack.length > 0) {
    const current = stack.pop();
    (childrenByParent.get(current) || []).forEach((child) => {
      if (!result.has(child.id)) {
        result.add(child.id);
        stack.push(child.id);
      }
    });
  }
  return result;
}

export function WikiMoveDialog({ page, pages, busy, onMove, onClose }) {
  const [parentId, setParentId] = useState(page?.parent_id || '');
  const blocked = page?.id ? collectDescendants(pages, page.id) : new Set();
  const options = pages
    .filter(
      (item) =>
        item.space_id === page?.space_id &&
        !blocked.has(item.id) &&
        item.status !== 'archived',
    )
    .sort((a, b) => String(a.title).localeCompare(String(b.title), 'ru'));

  return (
    <WikiModal
      title="Переместить страницу"
      subtitle={page?.title}
      onClose={onClose}
      compact
      footer={
        <>
          <button type="button" className="glass-btn" onClick={onClose} disabled={busy}>
            Отмена
          </button>
          <button
            type="button"
            className="glass-btn glass-btn-primary"
            onClick={() => onMove(parentId || null)}
            disabled={busy}
          >
            {busy ? 'Перемещаем…' : 'Переместить'}
          </button>
        </>
      }
    >
      <label className="wiki-field">
        <span>Родительская страница</span>
        <select
          className="glass-input"
          value={parentId}
          onChange={(event) => setParentId(event.target.value)}
        >
          <option value="">Корень пространства</option>
          {options.map((item) => (
            <option key={item.id} value={item.id}>
              {item.title}
            </option>
          ))}
        </select>
      </label>
      <p className="wiki-hint">
        Страницу нельзя переместить внутрь её собственного поддерева. Вложенные страницы переедут
        вместе с ней.
      </p>
    </WikiModal>
  );
}

export function WikiLinkDialog({ pages, currentPageId, onInsert, onClose }) {
  const [query, setQuery] = useState('');
  const value = query.trim().toLowerCase();
  const filtered = pages
    .filter((page) => page.id !== currentPageId && page.status !== 'archived')
    .filter((page) => !value || String(page.title).toLowerCase().includes(value))
    .sort((a, b) => String(a.title).localeCompare(String(b.title), 'ru'))
    .slice(0, 50);

  return (
    <WikiModal
      title="Ссылка на страницу"
      subtitle="Вставьте внутреннюю ссылку в текст"
      onClose={onClose}
      compact
    >
      <div className="wiki-search wiki-search-inline">
        <Search size={14} className="wiki-search-icon" />
        <input
          className="glass-input"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Название страницы"
          autoFocus
        />
      </div>
      <div className="wiki-link-list scrollbar-slim">
        {filtered.length === 0 ? (
          <p className="wiki-hint">Страницы не найдены.</p>
        ) : (
          filtered.map((page) => (
            <button
              key={page.id}
              type="button"
              className="wiki-link-row"
              onClick={() => onInsert(page)}
            >
              <Link2 size={14} />
              <span className="min-w-0 flex-1 truncate">{page.title}</span>
              <span className="wiki-link-kind">
                {page.kind === 'document' ? 'Документ' : page.kind === 'note' ? 'Заметка' : 'Статья'}
              </span>
            </button>
          ))
        )}
      </div>
    </WikiModal>
  );
}
