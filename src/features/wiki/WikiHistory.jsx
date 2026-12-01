import { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Download,
  History,
  Loader2,
  RotateCcw,
  Save,
  Sparkles,
} from 'lucide-react';
import Avatar from '../../components/Avatar';
import { fetchVersion } from './wikiApi';
import WikiDiff from './WikiDiff';
import { WikiConfirm } from './WikiDialogs';

const SOURCE_META = {
  create: { label: 'Создание', icon: Sparkles },
  manual: { label: 'Сохранение', icon: Save },
  autosave: { label: 'Автосохранение', icon: History },
  restore: { label: 'Восстановление', icon: RotateCcw },
  import: { label: 'Импорт', icon: Download },
};

function formatDate(value) {
  if (!value) return '';
  const date = new Date(value);
  const today = new Date();
  const sameDay = date.toDateString() === today.toDateString();
  return sameDay
    ? `сегодня, ${date.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })}`
    : date.toLocaleString('ru-RU', {
        day: '2-digit',
        month: 'short',
        year: date.getFullYear() === today.getFullYear() ? undefined : 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });
}

export default function WikiHistory({
  page,
  versions = [],
  loading = false,
  members = [],
  busy = false,
  canEdit = true,
  onRestore,
  onNotify,
}) {
  const [selectedId, setSelectedId] = useState('');
  const [detail, setDetail] = useState(null);
  const [previousDetail, setPreviousDetail] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [compare, setCompare] = useState('current');
  const [confirmRestore, setConfirmRestore] = useState(false);
  const [showAll, setShowAll] = useState(false);

  const memberById = useMemo(() => new Map(members.map((member) => [member.id, member])), [members]);
  const effectiveSelectedId = versions.some((version) => version.id === selectedId)
    ? selectedId
    : versions[0]?.id || '';
  const selected = versions.find((version) => version.id === effectiveSelectedId) || null;
  const selectedIndex = versions.findIndex((version) => version.id === effectiveSelectedId);
  const previous = selectedIndex >= 0 ? versions[selectedIndex + 1] || null : null;

  useEffect(() => {
    if (!effectiveSelectedId) return undefined;
    let alive = true;
    const timer = window.setTimeout(() => {
      setDetailLoading(true);
      fetchVersion(effectiveSelectedId).then(({ version, error }) => {
        if (!alive) return;
        setDetailLoading(false);
        if (error) {
          onNotify?.(error.message, 'error');
          return;
        }
        setDetail(version);
      });
    }, 0);
    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
  }, [effectiveSelectedId, onNotify]);

  useEffect(() => {
    if (!previous?.id) return undefined;
    let alive = true;
    fetchVersion(previous.id).then(({ version }) => {
      if (alive) setPreviousDetail(version);
    });
    return () => {
      alive = false;
    };
  }, [previous?.id]);

  const oldText = compare === 'previous'
    ? (previousDetail?.id === previous?.id ? previousDetail?.content_md : '') || ''
    : detail?.content_md || '';
  const newText = compare === 'previous' ? detail?.content_md || '' : page?.content_md || '';
  const oldLabel = compare === 'previous' ? `Версия ${previous?.version ?? '—'}` : `Версия ${selected?.version ?? '—'}`;
  const newLabel = compare === 'previous' ? `Версия ${selected?.version ?? '—'}` : 'Текущая';

  const download = () => {
    if (!detail) return;
    const blob = new Blob([detail.content_md || ''], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${detail.title || 'page'}-v${detail.version}.md`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="wiki-history">
      <div className="wiki-history-list">
        <div className="wiki-history-list-head">
          <span>Версии</span>
          <span className="wiki-history-count">{versions.length}</span>
        </div>
        {loading ? (
          <div className="wiki-history-loading">
            <Loader2 size={16} className="animate-spin" /> Загружаем историю…
          </div>
        ) : versions.length === 0 ? (
          <p className="wiki-hint">История пуста.</p>
        ) : (
          <div className="wiki-version-list scrollbar-slim">
            {versions.map((version) => {
              const source = SOURCE_META[version.source] || SOURCE_META.manual;
              const Icon = source.icon;
              const author = memberById.get(version.author_id);
              return (
                <button
                  key={version.id}
                  type="button"
                  className={`wiki-version-row ${version.id === effectiveSelectedId ? 'is-active' : ''}`}
                  onClick={() => setSelectedId(version.id)}
                >
                  <span className="wiki-version-number">v{version.version}</span>
                  <span className="min-w-0 flex-1">
                    <span className="wiki-version-title">{version.title || 'Без названия'}</span>
                    <span className="wiki-version-meta">
                      <Icon size={11} /> {source.label} · {formatDate(version.created_at)}
                    </span>
                    {version.summary && <span className="wiki-version-summary">{version.summary}</span>}
                  </span>
                  <Avatar
                    name={author?.full_name}
                    color={author?.color}
                    src={author?.avatar_url}
                    className="h-5 w-5 text-[0.5rem]"
                  />
                </button>
              );
            })}
          </div>
        )}
      </div>

      <div className="wiki-history-main">
        {!selected ? (
          <div className="wiki-empty-small">
            <History size={26} />
            <p>Выберите версию, чтобы увидеть изменения</p>
          </div>
        ) : (
          <>
            <div className="wiki-history-toolbar">
              <div className="wiki-history-compare">
                <button
                  type="button"
                  className={compare === 'current' ? 'is-active' : ''}
                  onClick={() => setCompare('current')}
                >
                  С текущей
                </button>
                <button
                  type="button"
                  className={compare === 'previous' ? 'is-active' : ''}
                  onClick={() => setCompare('previous')}
                  disabled={!previous}
                >
                  С предыдущей
                </button>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  className="glass-btn !px-2 !py-1 !text-[0.7rem]"
                  onClick={download}
                  disabled={!detail}
                >
                  <Download size={13} /> .md
                </button>
                <button
                  type="button"
                  className="glass-btn glass-btn-primary !px-2 !py-1 !text-[0.7rem]"
                  onClick={() => setConfirmRestore(true)}
                  disabled={busy || detailLoading || !canEdit}
                  title={canEdit ? 'Восстановить версию' : 'Нет прав на редактирование'}
                >
                  <RotateCcw size={13} /> Восстановить
                </button>
              </div>
            </div>

            <div className="wiki-version-detail">
              <div>
                <strong>Версия {selected.version}</strong>
                <span> · {formatDate(selected.created_at)}</span>
                <span>
                  {' '}
                  · {memberById.get(selected.author_id)?.full_name || 'Сотрудник'} · {selected.word_count} слов
                </span>
              </div>
              {selected.summary && <p>{selected.summary}</p>}
            </div>

            {detailLoading ? (
              <div className="wiki-history-loading">
                <Loader2 size={16} className="animate-spin" /> Загружаем текст версии…
              </div>
            ) : (
              <WikiDiff
                oldText={oldText}
                newText={newText}
                oldLabel={oldLabel}
                newLabel={newLabel}
                collapsed={!showAll}
              />
            )}

            <button
              type="button"
              className="wiki-history-toggle"
              onClick={() => setShowAll((value) => !value)}
            >
              {showAll ? 'Свернуть неизменённые строки' : 'Показать все строки'}
              <ArrowRight size={12} />
            </button>
          </>
        )}
      </div>

      {confirmRestore && selected && (
        <WikiConfirm
          title={`Восстановить версию ${selected.version}?`}
          message="Текущий текст будет заменён текстом выбранной версии. Новая версия сохранится в истории — откатить восстановление можно так же."
          confirmLabel="Восстановить"
          busy={busy}
          onConfirm={() => {
            setConfirmRestore(false);
            onRestore?.(selected);
          }}
          onClose={() => setConfirmRestore(false)}
        />
      )}
    </div>
  );
}
