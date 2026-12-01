import { useCallback, useEffect, useMemo, useState } from 'react';
import ChatView from './ChatView';
import ChatModerationModal from './ChatModerationModal';
import {
  ensureTeamChat,
  fetchChatCandidates,
  fetchChatRestrictions,
  fetchDialogs,
  fetchMessages,
  isChatSchemaMissing,
  markDialogRead,
  openDialog,
  sendMessage,
  subscribeToMessages,
  deleteChatMessage,
  uploadChatFile,
  MAX_CHAT_FILE_SIZE,
} from '../lib/chat';

export default function ChatModal({
  isOpen,
  onClose,
  currentUserId,
  members = [],
  currentUserRole = 'member',
  peerId = null,
  initialConversationId = null,
  initialDraft = '',
  onOpenProfile,
  onOpenTask,
  onUnreadChange,
  onActiveChange,
}) {
  const [dialogs, setDialogs] = useState([]);
  const [activeId, setActiveId] = useState(null);
  const [messages, setMessages] = useState([]);
  const [loadingDialogs, setLoadingDialogs] = useState(true);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [schemaMissing, setSchemaMissing] = useState(false);
  const [teamUnavailable, setTeamUnavailable] = useState(false);
  const [candidates, setCandidates] = useState([]);
  const [loadingCandidates, setLoadingCandidates] = useState(true);
  const [moderationOpen, setModerationOpen] = useState(false);
  const [myRestriction, setMyRestriction] = useState(null);

  const profilesById = useMemo(() => new Map(members.map((member) => [member.id, member])), [members]);
  const activeMemberIds = useMemo(
    () => new Set(members.filter((member) => !member.deleted_at && member.is_active !== false).map((member) => member.id)),
    [members],
  );
  const visibleDialogs = useMemo(
    () => dialogs.filter((dialog) => dialog.is_team || activeMemberIds.has(dialog.peer_id)),
    [dialogs, activeMemberIds],
  );
  const visibleCandidates = useMemo(
    () => candidates.filter((member) => activeMemberIds.has(member.id)),
    [candidates, activeMemberIds],
  );
  const visibleMessages = useMemo(
    () => messages.filter((message) => message.author_id === currentUserId || activeMemberIds.has(message.author_id)),
    [messages, activeMemberIds, currentUserId],
  );

  const selectDialog = useCallback(async (conversationId) => {
    setActiveId(conversationId);
    onActiveChange?.(conversationId);
    setLoadingMessages(true);
    setError('');

    const { messages: rows, error: loadError } = await fetchMessages(conversationId);
    setMessages(rows);
    setLoadingMessages(false);

    if (loadError) {
      setSchemaMissing(isChatSchemaMissing(loadError));
      setError(loadError.message);
      return;
    }

    await markDialogRead(conversationId);
    setDialogs((prev) =>
      prev.map((dialog) =>
        dialog.conversation_id === conversationId ? { ...dialog, unread: 0 } : dialog,
      ),
    );
  }, [onActiveChange]);

  // Загрузка списка диалогов + опционально открытие диалога с сотрудником
  useEffect(() => {
    let alive = true;

    (async () => {
      const { error: teamError } = await ensureTeamChat();
      if (!alive) return;
      if (teamError) setTeamUnavailable(true);

      const { dialogs: list, error: loadError } = await fetchDialogs();
      if (!alive) return;

      if (loadError) {
        setSchemaMissing(isChatSchemaMissing(loadError));
        setError(loadError.message);
        setLoadingDialogs(false);
        return;
      }

      setDialogs(list.filter((dialog) => dialog.is_team || activeMemberIds.has(dialog.peer_id)));
      setLoadingDialogs(false);

      if (peerId) {
        const { conversationId, error: openError } = await openDialog(peerId);
        if (!alive) return;
        if (openError) {
          setError(openError.message);
          return;
        }
        await selectDialog(conversationId);
        return;
      }

      if (initialConversationId) {
        await selectDialog(initialConversationId);
        return;
      }

      // На телефоне сначала показываем список диалогов и контактов,
      // чтобы можно было выбрать личный чат, а не только общий.
      const narrow = window.matchMedia?.('(max-width: 900px)').matches;
      const team = list.find((dialog) => dialog.is_team);
      if (team && !narrow) await selectDialog(team.conversation_id);
    })();

    return () => {
      alive = false;
    };
  }, [peerId, initialConversationId, selectDialog, activeMemberIds]);

  // Список собеседников: только зарегистрированные пользователи (RPC 006)
  useEffect(() => {
    let alive = true;

    (async () => {
      const { candidates: list, error: loadError } = await fetchChatCandidates();
      if (!alive) return;

      if (loadError) {
        // Миграция 006 не применена — показываем профили из команды
        setCandidates(members.filter((member) => !member.deleted_at && member.is_active !== false));
      } else {
        setCandidates(list.filter((member) => activeMemberIds.has(member.id)));
      }
      setLoadingCandidates(false);
    })();

    return () => {
      alive = false;
    };
  }, [members, activeMemberIds]);

  // Realtime-подписка на активный диалог
  useEffect(() => {
    if (!isOpen || !activeId) return undefined;

    return subscribeToMessages(activeId, (row) => {
      setMessages((prev) => (prev.some((message) => message.id === row.id) ? prev : [...prev, row]));
      markDialogRead(activeId);
    });
  }, [isOpen, activeId]);

  // Текущие ограничения пользователя: показываем, если ему запрещено писать.
  useEffect(() => {
    if (!isOpen) return undefined;
    let alive = true;
    fetchChatRestrictions().then(({ restrictions }) => {
      if (!alive) return;
      const row = restrictions.find((item) => item.user_id === currentUserId) || null;
      const active =
        row && (!row.expires_at || new Date(row.expires_at).getTime() > Date.now()) ? row : null;
      setMyRestriction(active);
    });
    return () => {
      alive = false;
    };
  }, [isOpen, currentUserId]);

  const handleModerationChanged = async () => {
    const { restrictions } = await fetchChatRestrictions();
    const row = restrictions.find((item) => item.user_id === currentUserId) || null;
    const active =
      row && (!row.expires_at || new Date(row.expires_at).getTime() > Date.now()) ? row : null;
    setMyRestriction(active);
  };

  const handleChatCleared = async () => {
    if (activeId) await selectDialog(activeId);
    const { dialogs: list } = await fetchDialogs();
    setDialogs(list.filter((dialog) => dialog.is_team || activeMemberIds.has(dialog.peer_id)));
  };

  // Сумма непрочитанных для бейджа в шапке
  useEffect(() => {
    const total = visibleDialogs.reduce((sum, dialog) => sum + (Number(dialog.unread) || 0), 0);
    onUnreadChange?.(total);
  }, [visibleDialogs, onUnreadChange]);

  /** На телефоне — вернуться от переписки к списку диалогов и контактов. */
  const handleBackToDialogs = useCallback(() => {
    setActiveId(null);
    onActiveChange?.(null);
  }, [onActiveChange]);

  if (!isOpen) return null;

  const handleSend = async (text) => {
    if (!activeId || sending) return;

    setSending(true);
    setError('');

    const optimistic = {
      id: `tmp-${Date.now()}`,
      body: text,
      author_id: currentUserId,
      created_at: new Date().toISOString(),
      pending: true,
    };
    setMessages((prev) => [...prev, optimistic]);

    const { message, error: sendError } = await sendMessage(activeId, text, currentUserId);

    if (sendError) {
      setMessages((prev) => prev.filter((item) => item.id !== optimistic.id));
      setError(sendError.message);
      setSending(false);
      return;
    }

    setMessages((prev) => prev.map((item) => (item.id === optimistic.id ? message : item)));

    const { dialogs: list } = await fetchDialogs();
    if (list.length > 0) setDialogs(list);

    setSending(false);
  };

  /** Отправка файлов: каждый файл — отдельное сообщение с вложением */
  const handleSendFiles = async (files) => {
    if (!activeId || sending || !files?.length) return;

    setSending(true);
    setError('');

    for (const file of Array.from(files).slice(0, 5)) {
      if (file.size > MAX_CHAT_FILE_SIZE) {
        setError(`«${file.name}» больше 20 МБ — такой файл не отправить.`);
        continue;
      }

      const { path, error: uploadError } = await uploadChatFile({
        conversationId: activeId,
        userId: currentUserId,
        file,
      });

      if (uploadError) {
        setError(
          /bucket|not found|does not exist/i.test(uploadError.message || '')
            ? 'Хранилище для файлов ещё не создано — примените миграцию 009.'
            : `Файл не загружен: ${uploadError.message}`,
        );
        break;
      }

      const optimistic = {
        id: `tmp-file-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        body: file.name,
        author_id: currentUserId,
        created_at: new Date().toISOString(),
        pending: true,
        attachment_path: path,
        attachment_name: file.name,
        attachment_type: file.type || null,
        attachment_size: file.size,
      };
      setMessages((prev) => [...prev, optimistic]);

      const { message, error: sendError } = await sendMessage(activeId, file.name, currentUserId, {
        path,
        name: file.name,
        type: file.type,
        size: file.size,
      });

      if (sendError) {
        setMessages((prev) => prev.filter((item) => item.id !== optimistic.id));
        setError(
          /attachment_|schema cache|does not exist/i.test(sendError.message || '')
            ? 'В базе нет полей для файлов — примените миграцию 009.'
            : sendError.message,
        );
        break;
      }

      setMessages((prev) => prev.map((item) => (item.id === optimistic.id ? message : item)));
    }

    const { dialogs: list } = await fetchDialogs();
    if (list.length > 0) setDialogs(list);
    setSending(false);
  };

  const handleDeleteMessage = async (message) => {
    setError('');
    const { error: deleteError } = await deleteChatMessage(message);
    if (deleteError) {
      setError(deleteError.message);
      return;
    }

    setMessages((prev) => prev.filter((item) => item.id !== message.id));
    const { dialogs: list } = await fetchDialogs();
    if (list.length > 0) setDialogs(list);
  };

  /** Пересылка: копируем сообщение (и ссылку на файл) в другой диалог */
  const handleForwardMessage = async (message, target) => {
    setError('');
    let conversationId = target?.conversationId || null;

    if (!conversationId && target?.memberId) {
      const { conversationId: openedId, error: openError } = await openDialog(target.memberId);
      if (openError) {
        setError(openError.message);
        return;
      }
      conversationId = openedId;
    }
    if (!conversationId) return;

    const attachment = message.attachment_path
      ? {
          path: message.attachment_path,
          name: message.attachment_name,
          type: message.attachment_type,
          size: message.attachment_size,
        }
      : null;

    const { error: forwardError } = await sendMessage(
      conversationId,
      message.body || message.attachment_name || 'Файл',
      currentUserId,
      attachment,
    );

    if (forwardError) {
      setError(forwardError.message);
      return;
    }

    const { dialogs: list } = await fetchDialogs();
    if (list.length > 0) setDialogs(list);
    await selectDialog(conversationId);
  };

  const handleOpenProfile = (peer) => {
    const full = profilesById.get(peer.id);
    onOpenProfile?.(full || peer);
  };

  const handleStartDialog = async (memberId) => {
    setError('');
    const { conversationId, error: openError } = await openDialog(memberId);
    if (openError) {
      setError(openError.message);
      return;
    }

    const { dialogs: list } = await fetchDialogs();
    if (list.length > 0) setDialogs(list);

    await selectDialog(conversationId);
  };

  return (
    <>
      <ChatView
        dialogs={visibleDialogs}
        activeId={activeId}
        messages={visibleMessages}
        candidates={visibleCandidates}
        profilesById={profilesById}
        currentUserId={currentUserId}
        currentUserRole={currentUserRole}
        myRestriction={myRestriction}
        teamMemberCount={activeMemberIds.size}
        loadingDialogs={loadingDialogs}
        loadingMessages={loadingMessages}
        loadingCandidates={loadingCandidates}
        sending={sending}
        error={error}
        schemaMissing={schemaMissing}
        teamUnavailable={teamUnavailable}
        initialConversationId={initialConversationId}
        initialDraft={initialDraft}
        onSelect={(dialog) => selectDialog(dialog.conversation_id)}
        onSend={handleSend}
        onSendFiles={handleSendFiles}
        onDeleteMessage={handleDeleteMessage}
        onForwardMessage={handleForwardMessage}
        onClose={onClose}
        onBack={handleBackToDialogs}
        onOpenProfile={handleOpenProfile}
        onOpenTask={onOpenTask}
        onStartDialog={handleStartDialog}
        onOpenModeration={() => setModerationOpen(true)}
      />
      {moderationOpen && (
        <ChatModerationModal
          conversationId={activeId}
          members={members}
          currentUserId={currentUserId}
          currentUserRole={currentUserRole}
          onClose={() => setModerationOpen(false)}
          onChanged={handleModerationChanged}
          onCleared={handleChatCleared}
        />
      )}
    </>
  );
}
