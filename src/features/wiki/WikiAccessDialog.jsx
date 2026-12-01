import { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Globe2,
  Loader2,
  Lock,
  Search,
  Users,
} from 'lucide-react';
import Avatar from '../../components/Avatar';
import { WikiModal } from './WikiDialogs';
import { fetchPageAccess, setPageVisibility, sharePage } from './wikiApi';

export default function WikiAccessDialog({
  page,
  members = [],
  currentUserId,
  inheritedRestricted = false,
  onClose,
  onSaved,
  onNotify,
}) {
  const [visibility, setVisibility] = useState(page.visibility === 'restricted' ? 'restricted' : 'space');
  const [selected, setSelected] = useState(() => new Set());
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [search, setSearch] = useState('');
  const [shareEnabled, setShareEnabled] = useState(Boolean(page.share_enabled));
  const [shareToken, setShareToken] = useState(page.share_token || '');
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    fetchPageAccess(page.id).then(({ userIds, error: loadError }) => {
      if (!active) return;
      setLoading(false);
      if (loadError) {
        setError(loadError.message || 'Не удалось загрузить доступ');
        return;
      }
      setSelected(new Set(userIds));
    });
    return () => {
      active = false;
    };
  }, [page.id]);

  const filteredMembers = useMemo(() => {
    const query = search.trim().toLowerCase();
    return members
      .filter((member) => member.id !== currentUserId)
      .filter((member) => !query || String(member.full_name || '').toLowerCase().includes(query));
  }, [members, currentUserId, search]);

  const toggleMember = (id) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const save = async () => {
    if (saving) return;
    setSaving(true);
    setError('');
    const result = await setPageVisibility({
      pageId: page.id,
      visibility,
      userIds: [...selected],
    });
    if (result.error) {
      setSaving(false);
      setError(result.error.message || 'Не удалось сохранить доступ');
      return;
    }

    let updatedPage = result.page;
    const shareChanged =
      shareEnabled !== Boolean(page.share_enabled) ||
      (shareEnabled && shareToken !== (page.share_token || ''));
    if (shareChanged) {
      const shareResult = await sharePage({
        pageId: page.id,
        enabled: shareEnabled,
        token: shareEnabled ? shareToken || crypto.randomUUID().replace(/-/g, '') : null,
      });
      if (shareResult.error) {
        setSaving(false);
        setError(shareResult.error.message || 'Не удалось изменить гостевую ссылку');
        return;
      }
      updatedPage = shareResult.page || updatedPage;
    }

    setSaving(false);
    onSaved?.({
      page: updatedPage,
      visibility,
      userIds: [...selected],
      shareEnabled,
      shareToken,
    });
    onNotify?.('Доступ к странице обновлён', 'success');
    onClose?.();
  };

  const toggleShare = () => {
    const next = !shareEnabled;
    setShareEnabled(next);
    if (next) {
      setShareToken((prev) => prev || crypto.randomUUID().replace(/-/g, ''));
    } else {
      setShareToken('');
    }
  };

  const shareUrl = shareToken
    ? `${window.location.origin}${window.location.pathname}#wiki-public/${shareToken}`
    : '';

  const copyShare = async () => {
    if (!shareUrl) return;
    try {
      await navigator.clipboard.writeText(shareUrl);
      onNotify?.('Гостевая ссылка скопирована', 'success');
    } catch {
      onNotify?.('Не удалось скопировать ссылку', 'error');
    }
  };

  return (
    <WikiModal
      title="Доступ к странице"
      subtitle="Кто может читать и редактировать эту статью"
      onClose={onClose}
      footer={
        <>
          <span className="wiki-access-foot">
            {visibility === 'restricted'
              ? `Доступ: выбранные (${selected.size + 1})`
              : 'Доступ: всё пространство'}
          </span>
          <button type="button" className="glass-btn" onClick={onClose} disabled={saving}>
            Отмена
          </button>
          <button
            type="button"
            className="glass-btn glass-btn-primary"
            onClick={save}
            disabled={saving || loading}
          >
            {saving ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />}
            Сохранить
          </button>
        </>
      }
    >
      <div className="wiki-access">
        {error && <div className="wiki-access-error">{error}</div>}

        <div className="wiki-access-modes">
          <button
            type="button"
            className={`wiki-access-mode ${visibility === 'space' ? 'is-active' : ''}`}
            onClick={() => setVisibility('space')}
          >
            <Globe2 size={18} />
            <strong>Всё пространство</strong>
            <span>Читают все, у кого есть доступ к проекту или команде</span>
          </button>
          <button
            type="button"
            className={`wiki-access-mode ${visibility === 'restricted' ? 'is-active' : ''}`}
            onClick={() => setVisibility('restricted')}
          >
            <Lock size={18} />
            <strong>Только выбранные</strong>
            <span>Вы, администраторы и сотрудники из списка</span>
          </button>
        </div>

        {inheritedRestricted && (
          <div className="wiki-access-note wiki-access-inherited">
            <Lock size={12} /> Доступ наследуется: родительская страница ограничена. Пока она
            закрыта, эта страница тоже скрыта, даже в режиме «Всё пространство».
          </div>
        )}

        {visibility === 'restricted' && (
          <div className="wiki-access-members">
            <div className="wiki-access-members-head">
              <div className="flex items-center gap-2">
                <Users size={14} />
                <strong>Кому разрешить чтение</strong>
              </div>
              <div className="wiki-access-search">
                <Search size={12} />
                <input
                  className="glass-input"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="Найти сотрудника"
                />
              </div>
            </div>
            {loading ? (
              <p className="wiki-hint">Загружаем доступ…</p>
            ) : filteredMembers.length === 0 ? (
              <p className="wiki-hint">Сотрудники не найдены</p>
            ) : (
              <div className="wiki-access-list scrollbar-slim">
                {filteredMembers.map((member) => (
                  <label key={member.id} className="wiki-access-person">
                    <input
                      type="checkbox"
                      checked={selected.has(member.id)}
                      onChange={() => toggleMember(member.id)}
                    />
                    <Avatar
                      name={member.full_name}
                      color={member.color}
                      src={member.avatar_url}
                      className="h-7 w-7 text-[0.6rem]"
                    />
                    <span className="min-w-0 flex-1">
                      <span className="wiki-access-person-name">{member.full_name || 'Сотрудник'}</span>
                      <span className="wiki-access-person-role">{member.role || 'member'}</span>
                    </span>
                  </label>
                ))}
              </div>
            )}
            <p className="wiki-access-note">
              Автор страницы и глобальные редакторы всегда сохраняют доступ.
            </p>
          </div>
        )}

        <div className="wiki-access-share">
          <div className="wiki-access-share-head">
            <div>
              <strong>Гостевая ссылка</strong>
              <p>Чтение без входа в Канбан. Редактирование и комментарии недоступны.</p>
            </div>
            <button
              type="button"
              className={`wiki-switch ${shareEnabled ? 'is-on' : ''}`}
              onClick={toggleShare}
              aria-pressed={shareEnabled}
              aria-label="Разрешить гостевую ссылку"
            >
              <span />
            </button>
          </div>
          {shareEnabled && shareToken && (
            <div className="wiki-share-row">
              <input className="glass-input" value={shareUrl} readOnly />
              <button type="button" className="glass-btn" onClick={copyShare}>
                <Copy size={14} /> Копировать
              </button>
            </div>
          )}
        </div>
      </div>
    </WikiModal>
  );
}
