import { useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  AlertTriangle,
  CalendarDays,
  CheckCircle2,
  Gift,
  Link2,
  List,
  ListOrdered,
  Loader2,
  Lock,
  Play,
  Pencil,
  RotateCcw,
  ShieldCheck,
  Trash2,
  UserPlus,
  Users,
  XCircle,
} from 'lucide-react';
import Avatar from '../../components/Avatar';
import { STATUS_LABELS, budgetLabel, countdownLabel, formatDate, participantName } from './utils';

function safeUrl(value) {
  if (!value) return '';
  try {
    const url = new URL(value);
    return ['http:', 'https:'].includes(url.protocol) ? url.href : '';
  } catch {
    return '';
  }
}

function StatusBadge({ status }) {
  const tone =
    status === 'drawn'
      ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
      : status === 'cancelled'
        ? 'bg-slate-500/15 text-slate-600 dark:text-slate-300'
        : status === 'collecting'
          ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
          : 'bg-indigo-500/15 text-indigo-700 dark:text-indigo-300';
  return (
    <span className={`rounded-full px-2 py-0.5 text-[0.7rem] font-semibold ${tone}`}>
      {STATUS_LABELS[status] || status}
    </span>
  );
}

export default function SecretSantaGame({
  game,
  assignment,
  members = [],
  currentUserId,
  currentRole = 'member',
  canManage,
  canControl = false,
  canDelete,
  busy,
  invitations = [],
  onInvite,
  onAdminAdd,
  onRespondInvitation,
  onBack,
  onJoin,
  onLeave,
  onSaveWishlist,
  onAddExclusion,
  onRemoveExclusion,
  onSetStatus,
  onDraw,
  onEdit,
  onDelete,
  onReload,
}) {
  const activeParticipants = useMemo(
    () => game.participants.filter((item) => (
      !item.withdrawn_at
      && members.some((member) => member.id === item.user_id && !member.deleted_at && member.is_active !== false)
    )),
    [game.participants, members],
  );
  const myParticipant = activeParticipants.find((item) => item.user_id === currentUserId) || null;
  const myWithdrawn = game.participants.find((item) => item.user_id === currentUserId && item.withdrawn_at) || null;
  const isAdmin = currentRole === 'admin';
  const [wishlist, setWishlist] = useState(myParticipant?.wishlist || '');
  const wishlistRef = useRef(null);
  const [wishlistUrl, setWishlistUrl] = useState(myParticipant?.wishlist_url || '');
  const [preferences, setPreferences] = useState(myParticipant?.preferences || '');
  const [exclusionA, setExclusionA] = useState('');
  const [exclusionB, setExclusionB] = useState('');
  const [inviteUserId, setInviteUserId] = useState('');
  const [localError, setLocalError] = useState('');
  const [savedToast, setSavedToast] = useState(false);
  const [leaveOpen, setLeaveOpen] = useState(false);
  const [adminUserId, setAdminUserId] = useState('');

  const participantById = useMemo(
    () => new Map(activeParticipants.map((participant) => [participant.id, participant])),
    [activeParticipants],
  );
  const participantUserIds = new Set(activeParticipants.map((participant) => participant.user_id));
  const pendingInviteeIds = new Set(
    invitations.filter((invitation) => invitation.status === 'pending').map((invitation) => invitation.invitee_id),
  );
  const inviteCandidates = members.filter((member) => (
    member.id !== currentUserId
    && !participantUserIds.has(member.id)
    && !pendingInviteeIds.has(member.id)
  ));
  const adminCandidates = members.filter((member) => (
    !participantUserIds.has(member.id)
  ));
  const myPendingInvitations = invitations.filter(
    (invitation) => invitation.invitee_id === currentUserId && invitation.status === 'pending',
  );

  const insertWishlistAtCursor = (text) => {
    const element = wishlistRef.current;
    const start = element?.selectionStart ?? wishlist.length;
    const end = element?.selectionEnd ?? wishlist.length;
    const next = `${wishlist.slice(0, start)}${text}${wishlist.slice(end)}`;
    setWishlist(next);
    window.requestAnimationFrame(() => {
      if (!element) return;
      element.focus();
      const position = start + text.length;
      element.setSelectionRange(position, position);
    });
  };

  const applyWishlistList = (type) => {
    const element = wishlistRef.current;
    const start = element?.selectionStart ?? wishlist.length;
    const lineStart = wishlist.lastIndexOf('\n', Math.max(0, start - 1)) + 1;
    const lineBeforeCursor = wishlist.slice(lineStart, start);
    const prefix = type === 'ordered' ? '1. ' : '• ';
    if (lineBeforeCursor.trim()) {
      const next = `${wishlist.slice(0, lineStart)}${prefix}${wishlist.slice(lineStart)}`;
      setWishlist(next);
      window.requestAnimationFrame(() => {
        if (!element) return;
        element.focus();
        const position = start + prefix.length;
        element.setSelectionRange(position, position);
      });
      return;
    }
    const next = `${wishlist.slice(0, lineStart)}${prefix}${wishlist.slice(lineStart)}`;
    setWishlist(next);
    window.requestAnimationFrame(() => {
      if (!element) return;
      element.focus();
      element.setSelectionRange(lineStart + prefix.length, lineStart + prefix.length);
    });
  };

  const handleWishlistKeyDown = (event) => {
    if (event.key !== 'Enter' || event.shiftKey) return;
    const element = wishlistRef.current;
    if (!element) return;
    const start = element.selectionStart;
    const before = wishlist.slice(0, start);
    const line = before.slice(before.lastIndexOf('\n') + 1);
    const ordered = line.match(/^(\s*)(\d+)\.\s+(.+)$/);
    const bullet = line.match(/^(\s*)[•-]\s+(.+)$/);
    if (ordered) {
      event.preventDefault();
      insertWishlistAtCursor(`\n${ordered[1]}${Number(ordered[2]) + 1}. `);
      return;
    }
    if (bullet) {
      event.preventDefault();
      insertWishlistAtCursor(`\n${bullet[1]}• `);
    }
  };

  const saveWishlist = async (event) => {
    event.preventDefault();
    setLocalError('');
    if (wishlistUrl && !safeUrl(wishlistUrl)) {
      setLocalError('Ссылка должна начинаться с http:// или https://');
      return;
    }
    const result = await onSaveWishlist({ wishlist, wishlistUrl, preferences });
    if (result?.error) return;
    setSavedToast(true);
    window.setTimeout(() => setSavedToast(false), 3200);
  };

  const addExclusion = async () => {
    setLocalError('');
    if (!exclusionA || !exclusionB || exclusionA === exclusionB) {
      setLocalError('Выберите двух разных участников.');
      return;
    }
    await onAddExclusion(exclusionA, exclusionB);
    setExclusionA('');
    setExclusionB('');
  };

  const assignmentUrl = safeUrl(assignment?.wishlist_url);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <button
            type="button"
            onClick={onBack}
            className="glass-btn !px-2 !py-1 !text-[0.72rem]"
          >
            <ArrowLeft size={12} /> К списку игр
          </button>
          <h3 className="mt-2 truncate text-xl font-bold text-slate-900 dark:text-white">
            {game.title}
          </h3>
          <div className="mt-1.5 flex flex-wrap items-center gap-2.5 text-[0.82rem] text-slate-500 dark:text-slate-400">
            <StatusBadge status={game.status} />
            <span className="flex items-center gap-1">
              <Users size={12} /> {activeParticipants.length}
            </span>
            <span className="flex items-center gap-1">
              <CalendarDays size={12} /> обмен: {formatDate(game.exchange_at)}
              {game.exchange_at && <span className="text-indigo-600 dark:text-indigo-300">· {countdownLabel(game.exchange_at)}</span>}
            </span>
            <span className="rounded-full bg-rose-500/10 px-2 py-0.5 font-semibold text-rose-600 dark:bg-rose-400/10 dark:text-rose-300">
              {budgetLabel(game.budget_min, game.budget_max, game.currency)}
            </span>
            <span>
              ответственный: {members.find((member) => member.id === game.manager_id)?.full_name || 'организатор'}
            </span>
          </div>
        </div>
        {canManage && (
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => onEdit?.()}
              disabled={busy}
              className="glass-btn !px-2.5 !py-1.5 !text-[0.8rem]"
              title="Редактировать игру"
            >
              <Pencil size={13} /> Изменить
            </button>
            {canDelete && (
              <button
                type="button"
                onClick={() => onDelete?.()}
                disabled={busy}
                className="glass-btn glass-btn-danger !px-2.5 !py-1.5 !text-[0.8rem]"
                title="Удалить игру"
              >
                <Trash2 size={13} /> Удалить
              </button>
            )}
          </div>
        )}
      </div>

      {game.description && (
        <p className="whitespace-pre-wrap text-[0.8rem] text-slate-600 dark:text-slate-300">{game.description}</p>
      )}

      {localError && (
        <p className="rounded-xl border border-rose-400/40 bg-rose-500/10 px-3 py-2 text-[0.8rem] text-rose-700 dark:text-rose-300">
          {localError}
        </p>
      )}

      <div className="grid gap-3 lg:grid-cols-[1.15fr_0.85fr]">
        <section className="space-y-3">
          <div className="glass-card rounded-2xl p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="flex items-center gap-1.5 text-[0.95rem] font-semibold text-slate-800 dark:text-slate-100">
                <Users size={14} /> Участники
              </h4>
              {!myParticipant && ['draft', 'collecting'].includes(game.status) && (
                <button
                  type="button"
                  onClick={onJoin}
                  disabled={busy}
                  className="glass-btn glass-btn-primary !px-2.5 !py-1.5 !text-[0.8rem]"
                >
                  {busy ? <Loader2 size={13} className="animate-spin" /> : <UserPlus size={13} />}
                  {myWithdrawn ? 'Вернуть участие' : 'Подать заявку'}
                </button>
              )}
              {myParticipant && ['draft', 'collecting'].includes(game.status) && (
                <button
                  type="button"
                  onClick={() => setLeaveOpen(true)}
                  disabled={busy}
                  className="glass-btn glass-btn-danger !px-2.5 !py-1.5 !text-[0.8rem]"
                >
                  Отозвать участие
                </button>
              )}
            </div>

            {activeParticipants.length === 0 ? (
              <p className="mt-3 text-[0.8rem] text-slate-500 dark:text-slate-400">
                Пока никто не участвует. Пригласите коллег из проекта.
              </p>
            ) : (
              <div className="mt-3 space-y-2">
                {activeParticipants.map((participant) => {
                  const member = members.find((item) => item.id === participant.user_id);
                  const isMe = participant.user_id === currentUserId;
                  return (
                    <div
                      key={participant.id}
                      className="flex items-center gap-2 rounded-xl border border-white/45 bg-white/35 px-2.5 py-2 dark:border-white/10 dark:bg-white/5"
                    >
                      <Avatar
                        name={member?.full_name || 'Сотрудник'}
                        color={member?.color}
                        src={member?.avatar_url}
                        className="h-7 w-7 text-[0.6rem]"
                      />
                      <span className="min-w-0 flex-1 truncate text-[0.8rem] font-medium text-slate-800 dark:text-slate-100">
                        {member?.full_name || 'Сотрудник'} {isMe && <span className="text-slate-400">· вы</span>}
                      </span>
                      {participant.wishlist && <Gift size={12} className="text-rose-400" />}
                    </div>
                  );
                })}
              </div>
            )}
            <p className="mt-2 text-[0.7rem] text-slate-500 dark:text-slate-400">
              Нечётное число участников — не проблема: жеребьёвка составит кольцо, каждый дарит одному и получает от одного. Взаимные пары не обязательны.
            </p>
          </div>

          {myPendingInvitations.length > 0 && (
            <div className="glass-card rounded-2xl border-amber-400/30 p-4">
              <h4 className="flex items-center gap-1.5 text-[0.95rem] font-semibold text-slate-800 dark:text-slate-100">
                <UserPlus size={14} /> Приглашения для вас
              </h4>
              <div className="mt-2 space-y-2">
                {myPendingInvitations.map((invitation) => (
                  <div key={invitation.id} className="flex flex-wrap items-center gap-2 rounded-xl bg-white/40 px-2.5 py-2 dark:bg-white/5">
                    <span className="min-w-0 flex-1 text-[0.8rem] text-slate-700 dark:text-slate-200">
                      Вас пригласили в игру «{game.title}»
                    </span>
                    <button type="button" onClick={() => onRespondInvitation?.(invitation.id, true)} disabled={busy} className="glass-btn glass-btn-primary !px-2 !py-1 !text-[0.72rem]">
                      <CheckCircle2 size={11} /> Принять
                    </button>
                    <button type="button" onClick={() => onRespondInvitation?.(invitation.id, false)} disabled={busy} className="glass-btn !px-2 !py-1 !text-[0.72rem]">
                      <XCircle size={11} /> Отклонить
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {isAdmin && ['draft', 'collecting'].includes(game.status) && (
            <div className="glass-card rounded-2xl border-emerald-400/30 p-4">
              <h4 className="flex items-center gap-1.5 text-[0.95rem] font-semibold text-slate-800 dark:text-slate-100">
                <ShieldCheck size={14} /> Добавить участника администратором
              </h4>
              <p className="mt-0.5 text-[0.72rem] text-slate-500 dark:text-slate-400">
                Сотрудник сразу становится участником — без приглашения и подтверждения. Если он ранее отозвал участие, пожелания сохранятся.
              </p>
              {adminCandidates.length > 0 ? (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  <select
                    value={adminUserId}
                    onChange={(event) => setAdminUserId(event.target.value)}
                    className="glass-input min-w-0 flex-1 !py-1.5 !text-[0.8rem]"
                  >
                    <option value="">Выберите сотрудника</option>
                    {adminCandidates.map((member) => (
                      <option key={member.id} value={member.id}>
                        {member.full_name || member.work_email || 'Сотрудник'}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={async () => {
                      if (!adminUserId) return;
                      const result = await onAdminAdd?.(adminUserId);
                      if (!result?.error) setAdminUserId('');
                    }}
                    disabled={busy || !adminUserId}
                    className="glass-btn glass-btn-primary !px-2.5 !py-1.5 !text-[0.8rem]"
                  >
                    {busy ? <Loader2 size={12} className="animate-spin" /> : <UserPlus size={12} />}
                    Добавить
                  </button>
                </div>
              ) : (
                <p className="mt-2 text-[0.72rem] text-slate-500 dark:text-slate-400">
                  Все активные сотрудники уже участвуют.
                </p>
              )}
            </div>
          )}

          {canManage && ['draft', 'collecting'].includes(game.status) && (
            <div className="glass-card rounded-2xl p-4">
              <h4 className="flex items-center gap-1.5 text-[0.95rem] font-semibold text-slate-800 dark:text-slate-100">
                <UserPlus size={14} /> Пригласить сотрудника
              </h4>
              <p className="mt-0.5 text-[0.72rem] text-slate-500 dark:text-slate-400">
                Приглашённый получит личное уведомление в сервисе и сможет принять или отклонить приглашение.
              </p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                <select
                  value={inviteUserId}
                  onChange={(event) => setInviteUserId(event.target.value)}
                  className="glass-input min-w-0 flex-1 !py-1.5 !text-[0.8rem]"
                >
                  <option value="">Выберите сотрудника</option>
                  {inviteCandidates.map((member) => (
                    <option key={member.id} value={member.id}>{member.full_name || member.work_email || 'Сотрудник'}</option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={async () => {
                    if (!inviteUserId) return;
                    await onInvite?.(inviteUserId);
                    setInviteUserId('');
                  }}
                  disabled={busy || !inviteUserId}
                  className="glass-btn glass-btn-primary !px-2.5 !py-1.5 !text-[0.8rem]"
                >
                  <UserPlus size={12} /> Пригласить
                </button>
              </div>
              {invitations.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-1.5 text-[0.7rem] text-slate-500 dark:text-slate-400">
                  {invitations.map((invitation) => (
                    <span key={invitation.id} className="rounded-full bg-white/50 px-2 py-0.5 dark:bg-white/10">
                      {members.find((member) => member.id === invitation.invitee_id)?.full_name || 'Сотрудник'}:{' '}
                      {invitation.status === 'accepted' ? 'принял' : invitation.status === 'declined' ? 'отклонил' : 'ожидает'}
                    </span>
                  ))}
                </div>
              )}
            </div>
          )}

          {myParticipant && (
            <form onSubmit={saveWishlist} className="glass-card rounded-2xl p-4">
              <h4 className="flex items-center gap-1.5 text-[0.95rem] font-semibold text-slate-800 dark:text-slate-100">
                <Gift size={14} /> Мои пожелания
              </h4>
              <p className="mt-0.5 text-[0.72rem] text-slate-500 dark:text-slate-400">
                Их увидит тот, кто будет вам дарить.
              </p>
              <label className="mt-2 block text-[0.76rem] font-medium text-slate-600 dark:text-slate-300">
                <span className="flex flex-wrap items-center justify-between gap-1.5">
                  <span>Что хотите получить</span>
                  <span className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => applyWishlistList('ordered')}
                      className="rounded-md border border-slate-300/60 bg-white/60 p-1 text-slate-500 transition hover:border-emerald-400/60 hover:text-emerald-700 dark:border-white/10 dark:bg-white/5 dark:text-slate-400 dark:hover:text-emerald-300"
                      title="Нумерованный список"
                    >
                      <ListOrdered size={13} />
                    </button>
                    <button
                      type="button"
                      onClick={() => applyWishlistList('bullet')}
                      className="rounded-md border border-slate-300/60 bg-white/60 p-1 text-slate-500 transition hover:border-emerald-400/60 hover:text-emerald-700 dark:border-white/10 dark:bg-white/5 dark:text-slate-400 dark:hover:text-emerald-300"
                      title="Список с точками"
                    >
                      <List size={13} />
                    </button>
                  </span>
                </span>
                <textarea
                  ref={wishlistRef}
                  value={wishlist}
                  onChange={(event) => setWishlist(event.target.value)}
                  onKeyDown={handleWishlistKeyDown}
                  className="glass-input mt-1 min-h-24 resize-y"
                  placeholder="Книга, настольная игра, что-то для дома... Можно писать списком: 1. … 2. …"
                />
              </label>
              <label className="mt-2 block text-[0.76rem] font-medium text-slate-600 dark:text-slate-300">
                Ссылка на вишлист
                <input
                  value={wishlistUrl}
                  onChange={(event) => setWishlistUrl(event.target.value)}
                  className="glass-input mt-1"
                  placeholder="https://..."
                  inputMode="url"
                />
              </label>
              <label className="mt-2 block text-[0.76rem] font-medium text-slate-600 dark:text-slate-300">
                Предпочтения
                <input
                  value={preferences}
                  onChange={(event) => setPreferences(event.target.value)}
                  className="glass-input mt-1"
                  placeholder="Размер, цвет, аллергии, любимые бренды"
                />
              </label>
              <div className="mt-2 flex justify-end">
                <button
                  type="submit"
                  disabled={busy}
                  className="glass-btn santa-save-btn !px-2.5 !py-1.5 !text-[0.8rem]"
                >
                  {busy ? <Loader2 size={13} className="animate-spin" /> : <CheckCircle2 size={13} />}
                  Сохранить пожелания
                </button>
              </div>
            </form>
          )}

          {(game.status === 'drawn' || game.status === 'completed') && myParticipant && (
            <div className="glass-card rounded-2xl border-indigo-400/30 p-4">
              <h4 className="flex items-center gap-1.5 text-[0.95rem] font-semibold text-slate-800 dark:text-slate-100">
                <Lock size={14} /> Ваш получатель
              </h4>
              {assignment ? (
                <div className="mt-2">
                  <div className="flex items-center gap-2.5">
                    <Avatar
                      name={assignment.recipient_name}
                      color={assignment.recipient_color}
                      src={assignment.recipient_avatar_url}
                      className="h-10 w-10 text-[0.72rem]"
                    />
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-slate-900 dark:text-white">
                        {assignment.recipient_name}
                      </p>
                      <p className="text-[0.72rem] text-slate-500 dark:text-slate-400">
                        {budgetLabel(assignment.budget_min, assignment.budget_max, assignment.currency)}
                      </p>
                    </div>
                  </div>
                  {assignment.wishlist && (
                    <p className="mt-3 whitespace-pre-wrap text-[0.8rem] text-slate-600 dark:text-slate-300">
                      {assignment.wishlist}
                    </p>
                  )}
                  {assignment.preferences && (
                    <p className="mt-1 text-[0.7rem] text-slate-500 dark:text-slate-400">
                      Предпочтения: {assignment.preferences}
                    </p>
                  )}
                  {assignmentUrl && (
                    <a
                      href={assignmentUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="mt-2 inline-flex items-center gap-1 text-[0.8rem] font-medium text-indigo-600 hover:underline dark:text-indigo-300"
                    >
                      <Link2 size={12} /> Открыть вишлист
                    </a>
                  )}
                  <p className="mt-3 text-[0.7rem] text-slate-500 dark:text-slate-400">
                    Обмен: {formatDate(assignment.exchange_at)}
                  </p>
                </div>
              ) : (
                <p className="mt-2 text-[0.8rem] text-slate-500 dark:text-slate-400">
                  Жеребьёвка проведена, но ваша пара не найдена. Обратитесь к организатору.
                </p>
              )}
            </div>
          )}
        </section>

        <section className="space-y-3">
          {canManage && (
            <div className="glass-card rounded-2xl p-4">
              <h4 className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                Управление игрой
              </h4>
              <p className="mt-0.5 text-[0.72rem] text-slate-500 dark:text-slate-400">
                Вы не видите пары участников — это защита сюрприза. Напоминания о дате жеребьёвки приходят администратору за 24 часа и за 1 час.
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                {!canControl && (
                  <p className="w-full text-[0.72rem] text-slate-500 dark:text-slate-400">
                    Запуск набора, жеребьёвку и завершение игры выполняет администратор.
                  </p>
                )}
                {canControl && game.status === 'draft' && (
                  <button
                    type="button"
                    onClick={() => onSetStatus?.('collecting')}
                    disabled={busy}
                    className="glass-btn glass-btn-primary !px-2.5 !py-1.5 !text-[0.8rem]"
                  >
                    <Play size={13} /> Открыть набор
                  </button>
                )}
                {canControl && game.status === 'collecting' && (
                  <>
                    <button
                      type="button"
                      onClick={onDraw}
                      disabled={busy}
                      className="glass-btn glass-btn-primary !px-2.5 !py-1.5 !text-[0.8rem]"
                    >
                      {busy ? <Loader2 size={13} className="animate-spin" /> : <Gift size={13} />}
                      Провести жеребьёвку
                    </button>
                    <button
                      type="button"
                      onClick={() => onSetStatus?.('draft')}
                      disabled={busy}
                      className="glass-btn !px-2.5 !py-1.5 !text-[0.8rem]"
                    >
                      <RotateCcw size={13} /> Вернуть в черновик
                    </button>
                  </>
                )}
                {game.status === 'drawn' && (
                  <button
                    type="button"
                    onClick={onReload}
                    disabled={busy}
                    className="glass-btn !px-2.5 !py-1.5 !text-[0.8rem]"
                  >
                    <RotateCcw size={13} /> Обновить
                  </button>
                )}
                {canControl && game.status === 'drawn' && (
                  <>
                    <button
                      type="button"
                      onClick={() => onSetStatus?.('completed')}
                      disabled={busy}
                      className="glass-btn glass-btn-primary !px-2.5 !py-1.5 !text-[0.8rem]"
                    >
                      <CheckCircle2 size={13} /> Завершить игру
                    </button>
                    <button
                      type="button"
                      onClick={() => onSetStatus?.('collecting')}
                      disabled={busy}
                      className="glass-btn !px-2.5 !py-1.5 !text-[0.8rem]"
                    >
                      <RotateCcw size={13} /> Вернуть к набору
                    </button>
                  </>
                )}
                {canControl && game.status === 'completed' && (
                  <button
                    type="button"
                    onClick={() => onSetStatus?.('drawn')}
                    disabled={busy}
                    className="glass-btn !px-2.5 !py-1.5 !text-[0.8rem]"
                  >
                    <RotateCcw size={13} /> Вернуть к жеребьёвке
                  </button>
                )}
                {canControl && game.status === 'cancelled' && (
                  <button
                    type="button"
                    onClick={() => onSetStatus?.(game.previous_status || 'collecting')}
                    disabled={busy}
                    className="glass-btn glass-btn-primary !px-2.5 !py-1.5 !text-[0.8rem]"
                  >
                    <RotateCcw size={13} /> Вернуть на предыдущий этап
                  </button>
                )}
              </div>
              {canControl && game.status === 'drawn' && (
                <p className="mt-2 rounded-xl bg-slate-500/10 px-2.5 py-2 text-[0.72rem] text-slate-500 dark:text-slate-400">
                  Жеребьёвка уже проведена. Верните игру к набору, если нужно изменить участников и провести её заново.
                </p>
              )}
            </div>
          )}

          {canManage && ['draft', 'collecting'].includes(game.status) && (
            <div className="glass-card rounded-2xl p-4">
              <h4 className="text-sm font-semibold text-slate-800 dark:text-slate-100">Исключения</h4>
              <p className="mt-0.5 text-[0.72rem] text-slate-500 dark:text-slate-400">
                Кто не должен дарить друг другу.
              </p>
              <div className="mt-2 grid grid-cols-[1fr_auto_1fr] items-center gap-1.5">
                <select
                  value={exclusionA}
                  onChange={(event) => setExclusionA(event.target.value)}
                  className="glass-input !py-1.5 !text-[0.8rem]"
                >
                  <option value="">Кто</option>
                  {activeParticipants.map((participant) => (
                    <option key={participant.id} value={participant.id}>
                      {participantName(participant, members)}
                    </option>
                  ))}
                </select>
                <span className="text-[0.8rem] text-slate-400">↔</span>
                <select
                  value={exclusionB}
                  onChange={(event) => setExclusionB(event.target.value)}
                  className="glass-input !py-1.5 !text-[0.8rem]"
                >
                  <option value="">Кому</option>
                  {activeParticipants.map((participant) => (
                    <option key={participant.id} value={participant.id}>
                      {participantName(participant, members)}
                    </option>
                  ))}
                </select>
              </div>
              <button
                type="button"
                onClick={addExclusion}
                disabled={busy || activeParticipants.length < 2}
                className="glass-btn mt-2 !px-2.5 !py-1.5 !text-[0.8rem]"
              >
                Добавить исключение
              </button>

              {game.exclusions.length > 0 && (
                <div className="mt-3 space-y-1.5">
                  {game.exclusions.map((exclusion) => (
                    <div
                      key={exclusion.id}
                      className="flex items-center gap-1.5 rounded-lg bg-white/35 px-2 py-1.5 text-[0.72rem] dark:bg-white/5"
                    >
                      <span className="min-w-0 flex-1 truncate">
                        {participantName(participantById.get(exclusion.participant_a), members)} ↔{' '}
                        {participantName(participantById.get(exclusion.participant_b), members)}
                      </span>
                      <button
                        type="button"
                        onClick={() => onRemoveExclusion?.(exclusion.id)}
                        className="text-slate-400 hover:text-rose-500"
                        title="Удалить исключение"
                      >
                        <Trash2 size={12} />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {game.rules && (
            <div className="glass-card rounded-2xl p-4">
              <h4 className="text-sm font-semibold text-slate-800 dark:text-slate-100">Правила</h4>
              <p className="mt-1 whitespace-pre-wrap text-[0.8rem] text-slate-600 dark:text-slate-300">
                {game.rules}
              </p>
            </div>
          )}
        </section>
      </div>
      {leaveOpen && (
        <div className="fixed inset-0 z-[130] flex items-center justify-center bg-slate-950/45 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl border border-white/50 bg-white/95 p-5 shadow-2xl dark:border-white/10 dark:bg-slate-900/95">
            <div className="flex items-start gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-rose-500/15 text-rose-600 dark:text-rose-300">
                <AlertTriangle size={20} />
              </span>
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">Отозвать участие?</h3>
                <p className="mt-1 text-[0.8rem] leading-5 text-slate-600 dark:text-slate-300">
                  Вы откажетесь от участия в Тайном Санте. Ваши пожелания, вишлист и предпочтения сохранятся — вернуться можно, пока идёт набор и не проведена жеребьёвка.
                </p>
              </div>
            </div>
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setLeaveOpen(false)}
                disabled={busy}
                className="glass-btn !px-3 !py-1.5 !text-[0.8rem]"
              >
                Остаться
              </button>
              <button
                type="button"
                onClick={async () => {
                  const result = await onLeave?.();
                  if (!result?.error) setLeaveOpen(false);
                }}
                disabled={busy}
                className="glass-btn glass-btn-danger !px-3 !py-1.5 !text-[0.8rem]"
              >
                {busy ? <Loader2 size={13} className="animate-spin" /> : <Trash2 size={13} />}
                Да, отозвать
              </button>
            </div>
          </div>
        </div>
      )}

      {savedToast && (
        <div className="fixed right-4 bottom-4 z-[120] flex items-center gap-2 rounded-2xl border border-emerald-400/50 bg-emerald-50/95 px-3 py-2 text-[0.8rem] font-semibold text-emerald-800 shadow-lg backdrop-blur dark:border-emerald-300/25 dark:bg-emerald-950/90 dark:text-emerald-200">
          <CheckCircle2 size={15} /> Пожелания сохранены
        </div>
      )}
    </div>
  );
}
