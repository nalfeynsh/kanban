import { useEffect, useMemo, useState } from 'react';
import { Loader2, Search, Trash2, UserPlus, Users, X } from 'lucide-react';
import { supabase } from '../supabaseClient';
import Avatar from './Avatar';

const ROLE_LABELS = { owner: 'Руководитель проекта', manager: 'Руководитель', member: 'Сотрудник' };

export default function ProjectMembersPanel({ project, members = [], currentUserId, canManage = false }) {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [pickerOpen, setPickerOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [selectedIds, setSelectedIds] = useState([]);

  const byId = useMemo(() => new Map(members.map((member) => [member.id, member])), [members]);
  const memberIds = useMemo(() => new Set(rows.map((row) => row.profile_id)), [rows]);
  const candidates = members.filter((member) => !memberIds.has(member.id) && member.id !== project?.owner_id);
  const visibleCandidates = candidates.filter((member) => {
    const haystack = `${member.full_name || ''} ${member.work_email || ''} ${member.email || ''}`.toLowerCase();
    return !query.trim() || haystack.includes(query.trim().toLowerCase());
  });

  const reload = async () => {
    if (!project?.id) return;
    setLoading(true);
    const { data, error: loadError } = await supabase
      .from('project_members')
      .select('profile_id,role')
      .eq('project_id', project.id);
    setLoading(false);
    if (loadError) setError(loadError.message);
    else {
      setError('');
      setRows(data || []);
    }
  };

  useEffect(() => {
    if (!project?.id) return undefined;
    let active = true;
    supabase
      .from('project_members')
      .select('profile_id,role')
      .eq('project_id', project.id)
      .then(({ data, error: loadError }) => {
        if (!active) return;
        if (loadError) setError(loadError.message);
        else {
          setError('');
          setRows(data || []);
        }
      });
    return () => { active = false; };
  }, [project?.id]);

  const addSelected = async () => {
    if (!selectedIds.length || !project?.id) return;
    setBusy('add');
    setError('');
    const { error: addError } = await supabase
      .from('project_members')
      .upsert(
        selectedIds.map((profileId) => ({ project_id: project.id, profile_id: profileId, role: 'member' })),
        { onConflict: 'project_id,profile_id' },
      );
    setBusy('');
    if (addError) setError(addError.message);
    else {
      setSelectedIds([]);
      setPickerOpen(false);
      setQuery('');
      await reload();
    }
  };

  const toggleCandidate = (profileId) => {
    setSelectedIds((prev) => (
      prev.includes(profileId) ? prev.filter((id) => id !== profileId) : [...prev, profileId]
    ));
  };

  const changeRole = async (profileId, role) => {
    if (!project?.id) return;
    setBusy(profileId);
    const { error: roleError } = await supabase
      .from('project_members')
      .update({ role })
      .eq('project_id', project.id)
      .eq('profile_id', profileId);
    setBusy('');
    if (roleError) setError(roleError.message);
    else await reload();
  };

  const removeMember = async (profileId) => {
    if (!project?.id || profileId === project.owner_id || profileId === currentUserId) return;
    setBusy(profileId);
    const { error: removeError } = await supabase
      .from('project_members')
      .delete()
      .eq('project_id', project.id)
      .eq('profile_id', profileId);
    setBusy('');
    if (removeError) setError(removeError.message);
    else await reload();
  };

  return (
    <div className="mt-2 rounded-2xl border border-white/45 bg-white/35 p-3 dark:border-white/10 dark:bg-white/5">
      <p className="flex items-center gap-1.5 text-[0.65rem] font-semibold tracking-[0.1em] text-slate-500 uppercase dark:text-slate-400">
        <Users size={12} /> Участники проекта
      </p>
      <p className="mt-0.5 text-[0.6rem] text-slate-500 dark:text-slate-400">
        Создатель проекта — руководитель направления. Он может приглашать сотрудников и менять их роль на проекте.
      </p>
      {loading ? (
        <p className="mt-2 flex items-center gap-1.5 text-[0.68rem] text-slate-500"><Loader2 size={12} className="animate-spin" /> Загружаем…</p>
      ) : (
        <div className="mt-2 space-y-1">
          {rows.map((row) => {
            const member = byId.get(row.profile_id);
            const isOwner = row.profile_id === project?.owner_id;
            return (
              <div key={row.profile_id} className="flex items-center gap-2 rounded-lg bg-white/50 px-2 py-1.5 dark:bg-white/10">
                <Avatar name={member?.full_name} color={member?.color} src={member?.avatar_url} className="h-6 w-6 text-[0.5rem]" />
                <span className="min-w-0 flex-1 truncate text-[0.68rem] font-medium text-slate-700 dark:text-slate-200">
                  {member?.full_name || 'Сотрудник'} {row.profile_id === currentUserId ? '(вы)' : ''}
                </span>
                {isOwner ? (
                  <span className="text-[0.6rem] text-indigo-600 dark:text-indigo-300">Руководитель</span>
                ) : canManage ? (
                  <>
                    <select
                      value={row.role}
                      onChange={(event) => changeRole(row.profile_id, event.target.value)}
                      disabled={busy === row.profile_id}
                      className="glass-input !w-32 !py-0.5 !text-[0.6rem]"
                    >
                      <option value="manager">Руководитель</option>
                      <option value="member">Сотрудник</option>
                    </select>
                    {row.profile_id !== currentUserId && (
                      <button type="button" onClick={() => removeMember(row.profile_id)} disabled={busy === row.profile_id} className="text-slate-400 hover:text-rose-500" title="Убрать из проекта">
                        <Trash2 size={12} />
                      </button>
                    )}
                  </>
                ) : (
                  <span className="text-[0.6rem] text-slate-500">{ROLE_LABELS[row.role] || row.role}</span>
                )}
              </div>
            );
          })}
        </div>
      )}
      {canManage && (
        <div className="mt-2">
          <button
            type="button"
            onClick={() => setPickerOpen(true)}
            className="glass-btn w-full !justify-center !px-2 !py-1.5 !text-[0.65rem]"
          >
            <UserPlus size={12} /> Добавить участников
          </button>
          <p className="mt-1 text-[0.58rem] text-slate-500 dark:text-slate-400">
            Показываются только участники этого проекта. Роль на проекте не меняет роль в сервисе.
          </p>
        </div>
      )}
      {error && <p className="mt-1 text-[0.62rem] text-rose-600 dark:text-rose-300">{error}</p>}

      {pickerOpen && canManage && (
        <div className="fixed inset-0 z-[95] flex items-center justify-center bg-slate-950/45 p-4 backdrop-blur-sm" onMouseDown={(event) => {
          if (event.target === event.currentTarget) setPickerOpen(false);
        }}>
          <div className="glass-panel w-full max-w-lg rounded-3xl p-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-sm font-bold text-slate-900 dark:text-white">Добавить участников проекта</p>
                <p className="mt-0.5 text-[0.65rem] text-slate-500 dark:text-slate-400">
                  Отметьте сотрудников — они станут участниками проекта с ролью «Сотрудник».
                </p>
              </div>
              <button type="button" onClick={() => setPickerOpen(false)} className="rounded-lg p-1 text-slate-400 hover:bg-white/60 dark:hover:bg-white/10" title="Закрыть">
                <X size={16} />
              </button>
            </div>

            <label className="mt-3 flex items-center gap-2 rounded-xl border border-slate-300/60 bg-white/60 px-2.5 py-1.5 dark:border-white/10 dark:bg-white/5">
              <Search size={13} className="text-slate-400" />
              <input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Найти сотрудника"
                className="min-w-0 flex-1 bg-transparent text-xs outline-none placeholder:text-slate-400"
              />
            </label>

            <div className="scrollbar-slim mt-2 max-h-72 space-y-1 overflow-y-auto">
              {visibleCandidates.length === 0 ? (
                <p className="rounded-xl border border-dashed border-slate-300/60 px-3 py-6 text-center text-xs text-slate-500 dark:border-white/10 dark:text-slate-400">
                  {candidates.length === 0 ? 'Все сотрудники уже добавлены в проект.' : 'Ничего не найдено.'}
                </p>
              ) : visibleCandidates.map((member) => (
                <label key={member.id} className="flex cursor-pointer items-center gap-2 rounded-xl border border-white/45 bg-white/35 px-2.5 py-2 hover:bg-white/60 dark:border-white/10 dark:bg-white/5 dark:hover:bg-white/10">
                  <input
                    type="checkbox"
                    checked={selectedIds.includes(member.id)}
                    onChange={() => toggleCandidate(member.id)}
                    className="h-4 w-4 accent-indigo-500"
                  />
                  <Avatar name={member.full_name} color={member.color} src={member.avatar_url} className="h-6 w-6 text-[0.5rem]" />
                  <span className="min-w-0 flex-1 truncate text-xs font-medium text-slate-700 dark:text-slate-200">
                    {member.full_name || member.work_email || 'Сотрудник'}
                  </span>
                </label>
              ))}
            </div>

            <div className="mt-3 flex items-center justify-between gap-2">
              <span className="text-[0.65rem] text-slate-500 dark:text-slate-400">Выбрано: {selectedIds.length}</span>
              <div className="flex gap-1.5">
                <button type="button" onClick={() => setPickerOpen(false)} className="glass-btn !px-3 !py-1.5 !text-xs">Отмена</button>
                <button type="button" onClick={addSelected} disabled={!selectedIds.length || busy === 'add'} className="glass-btn glass-btn-primary !px-3 !py-1.5 !text-xs">
                  {busy === 'add' ? <Loader2 size={13} className="animate-spin" /> : <UserPlus size={13} />}
                  Добавить{selectedIds.length > 1 ? ` (${selectedIds.length})` : ''}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
