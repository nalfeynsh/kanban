import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowLeft,
  BarChart3,
  Check,
  Eye,
  EyeOff,
  Loader2,
  Plus,
  Send,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import Avatar from './Avatar';
import { createPoll, deletePoll, fetchPoll, fetchPolls, pollError, votePoll } from '../lib/polls';

const EMPTY_FORM = {
  title: '',
  description: '',
  options: ['', ''],
  audience: 'all',
  userIds: [],
  showVoters: true,
  resultsVisibility: 'after_vote',
  allowRevote: true,
};

function percent(votes, total) {
  if (!total) return 0;
  return Math.round((votes / total) * 100);
}

function PollOptionRow({ option, total, leader, myChoice, canVote, busy, onVote, voters, showVoters }) {
  const share = percent(option.votes, total);
  return (
    <div className={`overflow-hidden rounded-xl border transition ${
      myChoice ? 'border-indigo-400/70 bg-indigo-500/10' : 'border-slate-300/60 bg-white/55 dark:border-white/10 dark:bg-white/5'
    }`}>
      <button
        type="button"
        onClick={() => onVote(option.id)}
        disabled={!canVote || busy}
        className="relative block w-full px-3 py-2.5 text-left disabled:cursor-default"
      >
        <span
          className={`absolute inset-y-0 left-0 transition-all ${
            leader ? 'bg-emerald-400/20' : 'bg-indigo-400/10'
          }`}
          style={{ width: `${share}%` }}
        />
        <span className="relative flex items-center gap-2">
          <span className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-full border ${
            myChoice ? 'border-indigo-500 bg-indigo-500 text-white' : 'border-slate-400/70'
          }`}>
            {myChoice && <Check size={10} />}
          </span>
          <span className="min-w-0 flex-1 break-words text-xs font-medium text-slate-800 dark:text-slate-100">
            {option.text}
          </span>
          {total > 0 && (
            <span className="shrink-0 text-[0.68rem] font-semibold text-slate-600 dark:text-slate-300">
              {option.votes} · {share}%
            </span>
          )}
        </span>
      </button>
      {showVoters && voters.length > 0 && (
        <div className="flex flex-wrap gap-1 border-t border-slate-300/40 px-2.5 py-1.5 dark:border-white/10">
          {voters.map((voter) => (
            <span key={voter.user_id} className="inline-flex items-center gap-1 rounded-full bg-white/60 px-1.5 py-0.5 text-[0.6rem] text-slate-600 dark:bg-white/10 dark:text-slate-300">
              <Avatar name={voter.full_name} src={voter.avatar_url} className="h-4 w-4 text-[0.45rem]" />
              {voter.full_name || 'Сотрудник'}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

export default function PollsModal({ isOpen, onClose, currentUserId, currentRole = 'member', members = [], embedded = false, initialPollId = null }) {
  const [polls, setPolls] = useState([]);
  const [poll, setPoll] = useState(null);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);

  const loadPolls = async () => {
    setLoading(true);
    const { polls: rows, error: loadError } = await fetchPolls();
    setLoading(false);
    if (loadError) {
      setError(pollError(loadError));
      return;
    }
    setPolls(rows);
  };

  const openPoll = async (pollId) => {
    setBusy(true);
    setError('');
    const { poll: row, error: loadError } = await fetchPoll(pollId);
    setBusy(false);
    if (loadError) {
      setError(pollError(loadError));
      return;
    }
    setPoll(row);
  };

  useEffect(() => {
    if (!isOpen) return;
    void (async () => {
      await loadPolls();
      if (initialPollId) await openPoll(initialPollId);
    })();
  }, [isOpen, initialPollId]);

  const closePoll = () => {
    setPoll(null);
    setError('');
    loadPolls();
  };

  const updateOption = (index, value) => {
    setForm((current) => ({
      ...current,
      options: current.options.map((item, itemIndex) => (itemIndex === index ? value : item)),
    }));
  };

  const addOption = () => {
    setForm((current) => (
      current.options.length >= 10
        ? current
        : { ...current, options: [...current.options, ''] }
    ));
  };

  const removeOption = (index) => {
    setForm((current) => ({
      ...current,
      options: current.options.filter((_, itemIndex) => itemIndex !== index),
    }));
  };

  const toggleUser = (userId) => {
    setForm((current) => ({
      ...current,
      userIds: current.userIds.includes(userId)
        ? current.userIds.filter((id) => id !== userId)
        : [...current.userIds, userId],
    }));
  };

  const handleCreate = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    const result = await createPoll({
      title: form.title,
      description: form.description,
      options: form.options,
      audience: form.audience,
      userIds: form.userIds,
      showVoters: form.showVoters,
      resultsVisibility: form.resultsVisibility,
      allowRevote: form.allowRevote,
    });
    setBusy(false);
    if (result.error) {
      setError(pollError(result.error));
      return;
    }
    setCreating(false);
    setForm(EMPTY_FORM);
    await loadPolls();
    await openPoll(result.pollId);
  };

  const handleVote = async (optionId) => {
    if (!poll || busy) return;
    const canVote = !poll.my_option_id || poll.allow_revote;
    if (!canVote) return;
    setBusy(true);
    setError('');
    const { error: voteError } = await votePoll(poll.id, optionId);
    if (voteError) {
      setError(pollError(voteError));
      setBusy(false);
      return;
    }
    await openPoll(poll.id);
    setBusy(false);
  };

  const handleDelete = async () => {
    if (!poll) return;
    if (!window.confirm(`Удалить опрос «${poll.title}» вместе со всеми голосами?`)) return;
    setBusy(true);
    const { error: deleteError } = await deletePoll(poll.id);
    setBusy(false);
    if (deleteError) {
      setError(pollError(deleteError));
      return;
    }
    closePoll();
  };

  const votersByOption = useMemo(() => {
    const map = new Map();
    (poll?.voters || []).forEach((voter) => {
      const list = map.get(voter.option_id) || [];
      list.push(voter);
      map.set(voter.option_id, list);
    });
    return map;
  }, [poll]);

  if (!isOpen) return null;

  const canDelete = poll && (poll.author_id === currentUserId || currentRole === 'admin');
  const total = poll?.total_votes || 0;
  const topVotes = Math.max(0, ...(poll?.options || []).map((option) => option.votes || 0));

  const panel = (
      <div className={embedded ? 'flex min-h-0 flex-1 flex-col overflow-hidden' : 'modal-panel max-w-3xl'}>
        {!embedded && (
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-slate-300/50 px-5 py-4 dark:border-white/10">
          <div className="flex items-center gap-2">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-500/12 text-indigo-600 dark:text-indigo-300">
              <BarChart3 size={18} />
            </span>
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">Опросы и голосования</h2>
              <p className="text-[0.68rem] text-slate-500 dark:text-slate-400">
                {poll ? 'Результаты и голоса' : 'Создайте опрос по форме — без программирования'}
              </p>
            </div>
          </div>
          {!embedded && (
            <button type="button" onClick={onClose} className="text-slate-400 hover:text-slate-600" aria-label="Закрыть">
              <X size={17} />
            </button>
          )}
        </div>

        )}

        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
          {error && (
            <div className="mb-3 flex items-start gap-2 rounded-xl border border-rose-400/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-700 dark:text-rose-300">
              <X size={14} className="mt-0.5 shrink-0" /> {error}
            </div>
          )}

          {poll ? (
            <div className="space-y-4">
              <button type="button" onClick={closePoll} className="glass-btn !px-2 !py-1 !text-[0.65rem]">
                <ArrowLeft size={12} /> К списку опросов
              </button>
              <div>
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <h3 className="break-words text-lg font-bold text-slate-900 dark:text-white">{poll.title}</h3>
                    <p className="mt-0.5 text-[0.68rem] text-slate-500 dark:text-slate-400">
                      Автор: {poll.author_name || 'Сотрудник'} · {poll.audience === 'all' ? 'Все сотрудники' : 'Выбранные сотрудники'}
                    </p>
                  </div>
                  {canDelete && (
                    <button type="button" onClick={handleDelete} disabled={busy} className="glass-btn glass-btn-danger !px-2.5 !py-1.5 !text-xs">
                      <Trash2 size={13} /> Удалить
                    </button>
                  )}
                </div>
                {poll.description && (
                  <p className="mt-2 whitespace-pre-wrap text-xs text-slate-600 dark:text-slate-300">{poll.description}</p>
                )}
              </div>

              {!poll.can_see_results ? (
                <div className="rounded-xl border border-amber-400/40 bg-amber-400/10 px-3 py-2.5 text-xs text-amber-800 dark:text-amber-200">
                  <p className="flex items-center gap-1.5 font-semibold"><EyeOff size={13} /> Результаты пока скрыты</p>
                  <p className="mt-0.5 text-amber-700/80 dark:text-amber-300/80">
                    Проголосуйте, чтобы увидеть результаты. Автор опроса видит их всегда.
                  </p>
                </div>
              ) : (
                <div className="flex items-center justify-between rounded-xl bg-slate-500/8 px-3 py-2 text-xs text-slate-600 dark:text-slate-300">
                  <span><Users size={13} className="mr-1 inline" /> Проголосовало: <b>{total}</b></span>
                  <span>{poll.can_see_voters ? <><Eye size={13} className="mr-1 inline" /> имена видны</> : <><EyeOff size={13} className="mr-1 inline" /> имена скрыты</>}</span>
                </div>
              )}

              <div className="space-y-2">
                {poll.options.map((option) => (
                  <PollOptionRow
                    key={option.id}
                    option={option}
                    total={total}
                    leader={total > 0 && option.votes > 0 && option.votes === topVotes}
                    myChoice={poll.my_option_id === option.id}
                    canVote={!poll.my_option_id || poll.allow_revote}
                    busy={busy}
                    onVote={handleVote}
                    voters={votersByOption.get(option.id) || []}
                    showVoters={Boolean(poll.can_see_voters)}
                  />
                ))}
              </div>

              <p className="text-[0.65rem] text-slate-500 dark:text-slate-400">
                {poll.my_option_id
                  ? poll.allow_revote
                    ? 'Ваш голос учтён. Можно выбрать другой вариант — голос перезапишется.'
                    : 'Ваш голос учтён. Переголосование в этом опросе отключено.'
                  : poll.allow_revote
                    ? 'Выберите один вариант. Пока опрос не закрыт, можно переголосовать.'
                    : 'Выберите один вариант. Переголосование будет недоступно.'}
              </p>
            </div>
          ) : creating ? (
            <form onSubmit={handleCreate} className="space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">Новый опрос</h3>
                <button type="button" onClick={() => { setCreating(false); setError(''); }} className="text-xs text-slate-500 hover:underline">
                  Отмена
                </button>
              </div>

              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                Тема опроса
                <input
                  value={form.title}
                  onChange={(event) => setForm({ ...form, title: event.target.value })}
                  maxLength={200}
                  required
                  className="glass-input mt-1"
                  placeholder="Например: куда пойдём на корпоратив?"
                />
              </label>

              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                Описание <span className="font-normal text-slate-400">(необязательно)</span>
                <textarea
                  value={form.description}
                  onChange={(event) => setForm({ ...form, description: event.target.value })}
                  rows={2}
                  className="glass-input mt-1 resize-y"
                  placeholder="Коротко о том, что голосуем"
                />
              </label>

              <div>
                <div className="mb-1 flex items-center justify-between">
                  <span className="text-xs font-medium text-slate-600 dark:text-slate-300">Варианты ответа</span>
                  <button type="button" onClick={addOption} disabled={form.options.length >= 10} className="text-[0.68rem] font-semibold text-indigo-600 disabled:opacity-40 dark:text-indigo-300">
                    <Plus size={12} className="mr-0.5 inline" /> Добавить вариант
                  </button>
                </div>
                <div className="space-y-2">
                  {form.options.map((option, index) => (
                    <div key={index} className="flex gap-1.5">
                      <input
                        value={option}
                        onChange={(event) => updateOption(index, event.target.value)}
                        className="glass-input !py-1.5 !text-xs"
                        placeholder={`Вариант ${index + 1}`}
                        maxLength={300}
                      />
                      <button
                        type="button"
                        onClick={() => removeOption(index)}
                        disabled={form.options.length <= 2}
                        className="shrink-0 rounded-lg px-2 text-slate-400 hover:text-rose-500 disabled:opacity-30"
                        title="Удалить вариант"
                      >
                        <X size={14} />
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              <div className="rounded-xl border border-slate-300/60 bg-white/55 p-3 dark:border-white/10 dark:bg-white/5">
                <p className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200">
                  <Users size={13} /> Кто участвует
                </p>
                <div className="flex flex-wrap gap-2">
                  <button type="button" onClick={() => setForm({ ...form, audience: 'all', userIds: [] })} className={`glass-btn !px-2.5 !py-1.5 !text-xs ${form.audience === 'all' ? 'glass-btn-primary' : ''}`}>
                    Все сотрудники
                  </button>
                  <button type="button" onClick={() => setForm({ ...form, audience: 'selected' })} className={`glass-btn !px-2.5 !py-1.5 !text-xs ${form.audience === 'selected' ? 'glass-btn-primary' : ''}`}>
                    Выбранные
                  </button>
                </div>
                {form.audience === 'selected' && (
                  <div className="mt-2 max-h-44 overflow-y-auto rounded-lg border border-slate-300/50 p-1.5 dark:border-white/10">
                    {members.map((member) => (
                      <label key={member.id} className="flex cursor-pointer items-center gap-2 rounded-md px-1.5 py-1 text-xs hover:bg-white/50 dark:hover:bg-white/10">
                        <input type="checkbox" checked={form.userIds.includes(member.id)} onChange={() => toggleUser(member.id)} className="h-3.5 w-3.5 rounded border-slate-300 text-indigo-600" />
                        <span className="truncate">{member.full_name || member.work_email || 'Сотрудник'}</span>
                      </label>
                    ))}
                  </div>
                )}
              </div>

              <div className="grid gap-2 rounded-xl border border-slate-300/60 bg-white/55 p-3 dark:border-white/10 dark:bg-white/5">
                <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
                  <input type="checkbox" checked={form.showVoters} onChange={(event) => setForm({ ...form, showVoters: event.target.checked })} className="h-4 w-4 rounded border-slate-300 text-indigo-600" />
                  Показывать, кто проголосовал
                </label>
                <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
                  <input type="checkbox" checked={form.allowRevote} onChange={(event) => setForm({ ...form, allowRevote: event.target.checked })} className="h-4 w-4 rounded border-slate-300 text-indigo-600" />
                  Разрешить переголосовать
                </label>
                <label className="flex flex-wrap items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
                  Кому видны результаты
                  <select value={form.resultsVisibility} onChange={(event) => setForm({ ...form, resultsVisibility: event.target.value })} className="glass-input ml-auto !w-48 !py-1 !text-xs">
                    <option value="always">Всем участникам</option>
                    <option value="after_vote">После голосования</option>
                    <option value="author_only">Только автору</option>
                  </select>
                </label>
              </div>

              <button type="submit" disabled={busy} className="glass-btn glass-btn-primary w-full !justify-center !py-2.5 !text-sm">
                {busy ? <Loader2 size={15} className="animate-spin" /> : <Send size={15} />}
                Создать опрос
              </button>
            </form>
          ) : (
            <div className="space-y-3">
              <button type="button" onClick={() => { setCreating(true); setError(''); }} className="glass-btn glass-btn-primary !px-3 !py-2 !text-xs">
                <Plus size={14} /> Создать опрос
              </button>

              {loading ? (
                <div className="flex items-center justify-center gap-2 py-10 text-xs text-slate-500 dark:text-slate-400">
                  <Loader2 size={16} className="animate-spin" /> Загружаем опросы…
                </div>
              ) : polls.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-indigo-300/60 bg-white/40 p-6 text-center dark:border-indigo-300/20 dark:bg-white/[0.04]">
                  <BarChart3 size={24} className="mx-auto text-indigo-400" />
                  <p className="mt-2 text-sm font-semibold text-slate-800 dark:text-slate-100">Опросов пока нет</p>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">Создайте первый — тема, варианты и аудитория.</p>
                </div>
              ) : (
                <div className="space-y-2">
                  {polls.map((item) => (
                    <button key={item.id} type="button" onClick={() => openPoll(item.id)} className="w-full rounded-2xl border border-slate-300/60 bg-white/65 p-3 text-left transition hover:border-indigo-400/60 hover:bg-white/85 dark:border-white/10 dark:bg-white/5 dark:hover:bg-white/10">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="break-words text-sm font-semibold text-slate-800 dark:text-slate-100">{item.title}</p>
                          <p className="mt-0.5 text-[0.65rem] text-slate-500 dark:text-slate-400">
                            {item.author_name || 'Сотрудник'} · {item.audience === 'all' ? 'все сотрудники' : 'выбранные'} · {item.total_votes} голосов
                          </p>
                        </div>
                        {item.my_option_id && <span className="shrink-0 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[0.6rem] font-semibold text-emerald-700 dark:text-emerald-300">вы проголосовали</span>}
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {!embedded && (
          <div className="flex shrink-0 justify-end border-t border-slate-300/50 px-5 py-3 dark:border-white/10">
            <button type="button" onClick={onClose} className="glass-btn !px-4 !py-1.5 !text-xs">Закрыть</button>
          </div>
        )}
      </div>
  );
  if (embedded) return panel;
  return createPortal(<div className="modal-overlay">{panel}</div>, document.body);
}
