import { useMemo, useState } from 'react';
import { Check, CornerDownRight, Eye, LocateFixed, MessageSquare, Pencil, Send, Trash2, X } from 'lucide-react';
import Avatar from '../../components/Avatar';
import { renderMarkdown } from './markdown';

function CommentBody({ text }) {
  const html = useMemo(() => renderMarkdown(text || ''), [text]);
  return (
    <div
      className="wiki-comment-text"
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}

function formatCommentDate(value) {
  const date = new Date(value);
  return date.toLocaleString('ru-RU', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function Composer({
  placeholder = 'Написать комментарий…',
  value,
  onChange,
  onSubmit,
  onCancel,
  busy,
  quote,
  onClearQuote,
  compact = false,
  autoFocus = false,
}) {
  const [preview, setPreview] = useState(false);

  return (
    <div className={`wiki-composer ${compact ? 'is-compact' : ''}`}>
      {quote && (
        <div className="wiki-composer-quote">
          <span>{quote}</span>
          <button type="button" onClick={onClearQuote} aria-label="Убрать цитату">
            <X size={12} />
          </button>
        </div>
      )}
      {preview ? (
        <div className="wiki-comment-text wiki-composer-preview">
          {value.trim() ? <CommentBody text={value} /> : <span className="wiki-hint">Пусто</span>}
        </div>
      ) : (
        <textarea
          className="glass-input wiki-composer-input"
          value={value}
          onChange={(event) => onChange(event.target.value)}
          placeholder={placeholder}
          rows={compact ? 2 : 3}
          autoFocus={autoFocus}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
              event.preventDefault();
              onSubmit();
            }
          }}
        />
      )}
      <div className="wiki-composer-actions">
        <button
          type="button"
          className={`glass-btn !px-2 !py-1 !text-[0.68rem] ${preview ? 'glass-btn-primary' : ''}`}
          onClick={() => setPreview((value) => !value)}
        >
          <Eye size={12} /> {preview ? 'Текст' : 'Просмотр'}
        </button>
        <span className="wiki-composer-hint">Ctrl+Enter — отправить</span>
        <div className="ml-auto flex items-center gap-1.5">
          {onCancel && (
            <button type="button" className="glass-btn !px-2 !py-1 !text-[0.68rem]" onClick={onCancel}>
              Отмена
            </button>
          )}
          <button
            type="button"
            className="glass-btn glass-btn-primary !px-2 !py-1 !text-[0.68rem]"
            onClick={onSubmit}
            disabled={busy || !value.trim()}
          >
            <Send size={12} /> {busy ? 'Отправляем…' : 'Отправить'}
          </button>
        </div>
      </div>
    </div>
  );
}

export default function WikiComments({
  comments = [],
  members = [],
  currentUserId,
  canEdit = false,
  canComment = true,
  loading = false,
  quote = '',
  onClearQuote,
  onAdd,
  onShowInPage,
  onResolve,
  onDelete,
  onNotify,
}) {
  const [body, setBody] = useState('');
  const [replyTo, setReplyTo] = useState(null);
  const [replyBody, setReplyBody] = useState('');
  const [busy, setBusy] = useState(false);
  const memberById = useMemo(() => new Map(members.map((member) => [member.id, member])), [members]);
  const quoteText = typeof quote === 'string' ? quote : quote?.text || '';

  const threads = useMemo(() => {
    const roots = comments.filter((comment) => !comment.parent_id && !comment.resolved_at);
    const resolved = comments.filter((comment) => comment.resolved_at);
    const childrenByParent = new Map();
    comments.forEach((comment) => {
      if (!comment.parent_id) return;
      if (!childrenByParent.has(comment.parent_id)) childrenByParent.set(comment.parent_id, []);
      childrenByParent.get(comment.parent_id).push(comment);
    });
    return { roots, resolved, childrenByParent };
  }, [comments]);

  const submit = async () => {
    const text = body.trim();
    if (!text || busy) return;
    setBusy(true);
    const result = await onAdd?.({
      body: text,
      parentId: null,
      quote: quoteText,
      anchor: typeof quote === 'object' ? quote : null,
    });
    setBusy(false);
    if (result?.error) {
      onNotify?.(result.error.message || 'Не удалось отправить комментарий', 'error');
      return;
    }
    setBody('');
    onClearQuote?.();
  };

  const submitReply = async (parentId) => {
    const text = replyBody.trim();
    if (!text || busy) return;
    setBusy(true);
    const result = await onAdd?.({ body: text, parentId, quote: '', anchor: null });
    setBusy(false);
    if (result?.error) {
      onNotify?.(result.error.message || 'Не удалось отправить ответ', 'error');
      return;
    }
    setReplyBody('');
    setReplyTo(null);
  };

  const renderComment = (comment, depth = 0) => {
    const author = memberById.get(comment.author_id);
    const isAuthor = comment.author_id === currentUserId;
    const children = (threads.childrenByParent.get(comment.id) || []).filter(
      (child) => !child.resolved_at,
    );
    return (
      <div key={comment.id} className={`wiki-comment ${depth > 0 ? 'is-reply' : ''}`}>
        <div className="wiki-comment-head">
          <Avatar
            name={author?.full_name}
            color={author?.color}
            src={author?.avatar_url}
            className="h-7 w-7 text-[0.6rem]"
          />
          <div className="min-w-0 flex-1">
            <p className="wiki-comment-author">{author?.full_name || 'Сотрудник'}</p>
            <p className="wiki-comment-date">
              {formatCommentDate(comment.created_at)}
              {comment.updated_at && comment.updated_at !== comment.created_at ? ' · изменён' : ''}
            </p>
          </div>
          <div className="wiki-comment-actions">
            <button
              type="button"
              className="wiki-icon-btn"
              title="Ответить"
              onClick={() => {
                setReplyTo(comment.id);
                setReplyBody('');
              }}
            >
              <CornerDownRight size={14} />
            </button>
            {(isAuthor || canEdit) && (
              <button
                type="button"
                className="wiki-icon-btn"
                title="Решить комментарий"
                onClick={() => onResolve?.(comment, true)}
              >
                <Check size={14} />
              </button>
            )}
            {(isAuthor || canEdit) && (
              <button
                type="button"
                className="wiki-icon-btn wiki-icon-danger"
                title="Удалить комментарий"
                onClick={() => onDelete?.(comment)}
              >
                <Trash2 size={14} />
              </button>
            )}
          </div>
        </div>
        {comment.quote && (
          <blockquote className="wiki-comment-quote">
            <span>{comment.quote}</span>
            {onShowInPage && (
              <button
                type="button"
                className="wiki-comment-locate"
                title="Показать в тексте"
                onClick={() => onShowInPage(comment)}
              >
                <LocateFixed size={11} /> В тексте
              </button>
            )}
          </blockquote>
        )}
        <CommentBody text={comment.body_md} />
        {children.map((child) => renderComment(child, depth + 1))}
        {replyTo === comment.id && (
          <Composer
            compact
            autoFocus
            placeholder="Ответить…"
            value={replyBody}
            onChange={setReplyBody}
            onSubmit={() => submitReply(comment.id)}
            onCancel={() => setReplyTo(null)}
            busy={busy}
          />
        )}
        {depth === 0 && children.length === 0 && replyTo !== comment.id && (
          <button
            type="button"
            className="wiki-comment-reply-link"
            onClick={() => {
              setReplyTo(comment.id);
              setReplyBody('');
            }}
          >
            <CornerDownRight size={12} /> Ответить
          </button>
        )}
      </div>
    );
  };

  return (
    <div className="wiki-comments">
      <div className="wiki-comments-head">
        <div className="flex items-center gap-2">
          <MessageSquare size={17} />
          <h3>Комментарии</h3>
          <span className="wiki-comments-count">{comments.filter((item) => !item.resolved_at).length}</span>
        </div>
        {!canComment && <span className="wiki-comment-note">Только чтение</span>}
      </div>

      {canComment && (
        <Composer
          value={body}
          onChange={setBody}
          onSubmit={submit}
          busy={busy}
          quote={quoteText}
          onClearQuote={onClearQuote}
        />
      )}

      {loading ? (
        <p className="wiki-hint">Загружаем комментарии…</p>
      ) : threads.roots.length === 0 ? (
        <div className="wiki-empty-small">
          <MessageSquare size={22} />
          <p>Комментариев пока нет. Начните обсуждение страницы.</p>
        </div>
      ) : (
        <div className="wiki-comment-list">{threads.roots.map((comment) => renderComment(comment))}</div>
      )}

      {threads.resolved.length > 0 && (
        <details className="wiki-resolved">
          <summary>
            <Check size={13} /> Решённые комментарии ({threads.resolved.length})
          </summary>
          <div className="wiki-comment-list">
            {threads.resolved.map((comment) => (
              <div key={comment.id} className="wiki-comment is-resolved">
                <div className="wiki-comment-head">
                  <Avatar
                    name={memberById.get(comment.author_id)?.full_name}
                    color={memberById.get(comment.author_id)?.color}
                    src={memberById.get(comment.author_id)?.avatar_url}
                    className="h-6 w-6 text-[0.55rem]"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="wiki-comment-author">
                      {memberById.get(comment.author_id)?.full_name || 'Сотрудник'}
                    </p>
                    <p className="wiki-comment-date">{formatCommentDate(comment.created_at)}</p>
                  </div>
                  {canEdit && (
                    <button
                      type="button"
                      className="glass-btn !px-2 !py-1 !text-[0.65rem]"
                      onClick={() => onResolve?.(comment, false)}
                    >
                      <Pencil size={11} /> Вернуть
                    </button>
                  )}
                </div>
                <CommentBody text={comment.body_md} />
              </div>
            ))}
          </div>
        </details>
      )}
    </div>
  );
}
