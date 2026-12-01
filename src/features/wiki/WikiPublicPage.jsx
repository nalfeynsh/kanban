import { useEffect, useMemo, useState } from 'react';
import { BookOpen, CalendarDays, Loader2, Lock, User } from 'lucide-react';
import { fetchPublicPage } from './wikiApi';
import { renderMarkdown, stripLeadingTitle } from './markdown';
import './wiki.css';

function formatPublicDate(value) {
  if (!value) return '';
  return new Date(value).toLocaleDateString('ru-RU', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  });
}

export default function WikiPublicPage({ token }) {
  const [page, setPage] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    fetchPublicPage(token).then(({ page: row, error: loadError }) => {
      if (!active) return;
      if (loadError) {
        setError(loadError.message || 'Не удалось открыть страницу');
      } else if (!row) {
        setError('Ссылка недействительна или доступ к странице отключён');
      } else {
        setPage(row);
      }
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [token]);

  const html = useMemo(() => {
    if (!page) return '';
    return renderMarkdown(stripLeadingTitle(page.content_md || '', page.title || ''), {
      pageTitles: new Set(),
      pageTitlesById: new Map(),
    });
  }, [page]);

  const hasAttachments = String(page?.content_md || '').includes('attachment:');

  return (
    <div className="app-bg wiki-public-page">
      <header className="wiki-public-head">
        <a className="wiki-public-brand" href="/">
          <span className="wiki-public-mark">
            <BookOpen size={20} />
          </span>
          <span>
            <strong>Мой Канбан</strong>
            <small>Вики · гостевая страница</small>
          </span>
        </a>
        <span className="wiki-public-readonly">
          <Lock size={12} /> Только чтение
        </span>
      </header>

      <main className="wiki-public-main glass-panel">
        {loading ? (
          <div className="wiki-public-state">
            <Loader2 size={24} className="animate-spin" />
            <p>Открываем страницу…</p>
          </div>
        ) : error ? (
          <div className="wiki-public-state">
            <Lock size={26} />
            <h1>Страница недоступна</h1>
            <p>{error}</p>
            <a className="glass-btn" href="/">
              Перейти в Канбан
            </a>
          </div>
        ) : (
          <>
            <div className="wiki-public-title-row">
              <h1>{page.title || 'Без названия'}</h1>
              <span className="wiki-public-badge">Гостевой доступ</span>
            </div>
            <div className="wiki-public-meta">
              <span>
                <User size={12} /> {page.author_name || 'Сотрудник'}
              </span>
              <span>
                <CalendarDays size={12} /> обновлено {formatPublicDate(page.updated_at)}
              </span>
              {page.project_name && <span>{page.project_name}</span>}
            </div>
            <article
              className="wiki-preview wiki-public-content"
              dangerouslySetInnerHTML={{ __html: html }}
            />
            {hasAttachments && (
              <div className="wiki-public-note">
                <Lock size={13} /> Файлы и изображения этой страницы доступны только участникам
                Канбана.
              </div>
            )}
            <footer className="wiki-public-foot">
              <span>Опубликовано в «Моём Канбане»</span>
              <a href="/">Открыть Канбан</a>
            </footer>
          </>
        )}
      </main>
    </div>
  );
}
