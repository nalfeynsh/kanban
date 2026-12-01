/**
 * collab.js — провайдер совместного редактирования через Supabase Realtime.
 *
 * Yjs-обновления передаются broadcast-событиями, присутствие (кто читает,
 * кто редактирует, курсор) — через presence канала. Состояние страницы
 * дополнительно сохраняется в БД (wiki_pages.collab_state), поэтому
 * переподключение и новый участник получают актуальный документ.
 */
import { supabase } from '../../supabaseClient';
import { Y, fromBase64, toBase64 } from './yjs';

function randomId() {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export function createWikiCollab({
  pageId,
  doc,
  user,
  privateChannel = false,
  onPeers,
  onStatus,
  onPageEvent,
  onError,
  onRemoteApply,
}) {
  const clientId = randomId();
  const origin = { wikiCollab: clientId };
  const basePresence = {
    user_id: user?.id ?? null,
    name: user?.name || 'Сотрудник',
    color: user?.color || '#6366f1',
    avatar_url: user?.avatar_url || null,
    editing: false,
    cursor: null,
    at: Date.now(),
  };

  let presence = { ...basePresence };
  let connected = false;
  let destroyed = false;
  let broadcastTimer = null;
  let presenceTimer = null;
  let heartbeat = null;
  let lastPresenceSent = 0;
  let pendingPresence = null;
  const pendingUpdates = [];

  const channel = supabase.channel(`wiki:collab:${pageId}`, {
    config: {
      private: Boolean(privateChannel),
      broadcast: { self: false, ack: false },
      presence: { key: user?.id || clientId },
    },
  });

  const send = (event, payload) => {
    if (!connected || destroyed) return;
    channel.send({ type: 'broadcast', event, payload }).catch((error) => {
      onError?.(error);
    });
  };

  const flushUpdates = () => {
    broadcastTimer = null;
    if (pendingUpdates.length === 0) return;
    const merged = pendingUpdates.length === 1
      ? pendingUpdates[0]
      : Y.mergeUpdates(pendingUpdates);
    pendingUpdates.length = 0;
    send('y', { from: clientId, update: toBase64(merged) });
  };

  const handleDocUpdate = (update, updateOrigin) => {
    if (updateOrigin === origin) return;
    if (!connected || destroyed) return;
    pendingUpdates.push(update);
    if (!broadcastTimer) {
      broadcastTimer = window.setTimeout(flushUpdates, 50);
    }
  };

  const applyRemote = (payload) => {
    if (!payload?.update || payload.from === clientId) return;
    try {
      onRemoteApply?.();
      Y.applyUpdate(doc, fromBase64(payload.update), origin);
      onRemoteApply?.(true);
    } catch (error) {
      onError?.(error);
    }
  };

  const updatePeers = () => {
    if (!connected || destroyed) return;
    const state = channel.presenceState();
    const byUser = new Map();
    Object.values(state).forEach((metas) => {
      (Array.isArray(metas) ? metas : []).forEach((meta) => {
        if (!meta?.user_id || meta.user_id === user?.id) return;
        const previous = byUser.get(meta.user_id);
        if (!previous || (meta.at ?? 0) > (previous.at ?? 0)) byUser.set(meta.user_id, meta);
      });
    });
    onPeers?.(Array.from(byUser.values()));
  };

  const trackPresence = (force = false) => {
    if (!connected || destroyed) return;
    const now = Date.now();
    if (!force && now - lastPresenceSent < 220) {
      pendingPresence = { ...presence };
      if (!presenceTimer) {
        presenceTimer = window.setTimeout(() => {
          presenceTimer = null;
          if (pendingPresence) {
            presence = pendingPresence;
            pendingPresence = null;
            trackPresence(true);
          }
        }, 240);
      }
      return;
    }
    lastPresenceSent = now;
    channel.track({ ...presence, at: now }).catch(() => {});
  };

  channel
    .on('broadcast', { event: 'y' }, ({ payload }) => applyRemote(payload))
    .on('broadcast', { event: 'sync-request' }, ({ payload }) => {
      if (!payload?.from || payload.from === clientId) return;
      try {
        const stateVector = payload.sv ? fromBase64(payload.sv) : undefined;
        const update = Y.encodeStateAsUpdate(doc, stateVector);
        if (update.length > 0) {
          send('sync-reply', { from: clientId, to: payload.from, update: toBase64(update) });
        }
      } catch (error) {
        onError?.(error);
      }
    })
    .on('broadcast', { event: 'sync-reply' }, ({ payload }) => {
      if (payload?.to !== clientId) return;
      applyRemote(payload);
    })
    .on('broadcast', { event: 'page-event' }, ({ payload }) => {
      if (!payload || payload.from === clientId) return;
      onPageEvent?.(payload);
    })
    .on('presence', { event: 'sync' }, updatePeers)
    .on('presence', { event: 'join' }, updatePeers)
    .on('presence', { event: 'leave' }, updatePeers)
    .subscribe((status, error) => {
      if (destroyed) return;
      if (status === 'SUBSCRIBED') {
        connected = true;
        onStatus?.('online');
        trackPresence(true);
        send('sync-request', {
          from: clientId,
          sv: toBase64(Y.encodeStateVector(doc)),
        });
        if (heartbeat) window.clearInterval(heartbeat);
        heartbeat = window.setInterval(() => trackPresence(true), 25_000);
      } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
        connected = false;
        onStatus?.('offline');
        onError?.(error);
      } else if (status === 'CLOSED') {
        connected = false;
        onStatus?.('offline');
      } else {
        onStatus?.('connecting');
      }
    });

  doc.on('update', handleDocUpdate);

  return {
    clientId,
    origin,
    isConnected: () => connected,
    updatePresence(patch = {}) {
      presence = { ...presence, ...patch, at: Date.now() };
      trackPresence();
    },
    sendPageEvent(event, payload = {}) {
      send('page-event', { from: clientId, event, ...payload });
    },
    async destroy() {
      destroyed = true;
      connected = false;
      doc.off('update', handleDocUpdate);
      if (broadcastTimer) window.clearTimeout(broadcastTimer);
      if (presenceTimer) window.clearTimeout(presenceTimer);
      if (heartbeat) window.clearInterval(heartbeat);
      try {
        await channel.untrack();
      } catch {
        // канал уже мог закрыться
      }
      await supabase.removeChannel(channel);
    },
  };
}
