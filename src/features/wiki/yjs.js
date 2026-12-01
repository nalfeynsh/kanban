/**
 * yjs.js — чистые помощники совместного редактирования.
 *
 * Канонический текст страницы — Markdown в Y.Text('content').
 * Начальное содержимое задаётся детерминированным обновлением (clientID = 1):
 * два клиента, открывшие страницу с одинаковым текстом, создают идентичные
 * структуры, поэтому Yjs не дублирует текст при синхронизации.
 */
import * as Y from 'yjs';

export const LOCAL_ORIGIN = 'wiki-local';
const SEED_CLIENT_ID = 1;

export function toBase64(bytes) {
  let binary = '';
  const chunk = 0x8000;
  for (let index = 0; index < bytes.length; index += chunk) {
    binary += String.fromCharCode(...bytes.subarray(index, index + chunk));
  }
  return btoa(binary);
}

export function fromBase64(value) {
  const binary = atob(String(value ?? ''));
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return bytes;
}

/** Детерминированное начальное состояние: одинаковый текст → одинаковый update. */
export function createSeedUpdate(content, title) {
  const seed = new Y.Doc();
  seed.clientID = SEED_CLIENT_ID;
  if (content) seed.getText('content').insert(0, String(content));
  if (title) seed.getText('title').insert(0, String(title));
  return Y.encodeStateAsUpdate(seed);
}

export function createWikiDoc({ content = '', title = '', state = null } = {}) {
  const doc = new Y.Doc();
  let restored = false;

  if (state) {
    try {
      Y.applyUpdate(doc, fromBase64(state));
      restored = true;
    } catch {
      restored = false;
    }
  }

  const ytext = doc.getText('content');
  const hasText = ytext.length > 0 || doc.getText('title').length > 0;
  if (!restored || (!hasText && (content || title))) {
    Y.applyUpdate(doc, createSeedUpdate(content, title));
  }

  return doc;
}

export function encodeDoc(doc) {
  return toBase64(Y.encodeStateAsUpdate(doc));
}

export function contentOf(doc) {
  return doc.getText('content').toString();
}

export function titleOf(doc) {
  return doc.getText('title').toString();
}

/**
 * Применяет изменение textarea к Y.Text минимальной вставкой/удалением.
 * Так совместные правки не превращаются в «заменить весь текст».
 */
export function applyLocalTextChange(doc, ytext, oldValue, newValue) {
  if (oldValue === newValue) return false;

  let start = 0;
  const minLength = Math.min(oldValue.length, newValue.length);
  while (start < minLength && oldValue.charCodeAt(start) === newValue.charCodeAt(start)) {
    start += 1;
  }

  let oldEnd = oldValue.length;
  let newEnd = newValue.length;
  while (
    oldEnd > start &&
    newEnd > start &&
    oldValue.charCodeAt(oldEnd - 1) === newValue.charCodeAt(newEnd - 1)
  ) {
    oldEnd -= 1;
    newEnd -= 1;
  }

  doc.transact(() => {
    if (oldEnd > start) ytext.delete(start, oldEnd - start);
    if (newEnd > start) ytext.insert(start, newValue.slice(start, newEnd));
  }, LOCAL_ORIGIN);

  return true;
}

/** Полная замена текста (восстановление версии, импорт). */
export function replaceAllContent(doc, content, title, origin = LOCAL_ORIGIN) {
  const ytext = doc.getText('content');
  const ytitle = doc.getText('title');

  doc.transact(() => {
    if (ytext.length > 0) ytext.delete(0, ytext.length);
    if (content) ytext.insert(0, String(content));
    if (typeof title === 'string') {
      if (ytitle.length > 0) ytitle.delete(0, ytitle.length);
      ytitle.insert(0, title);
    }
  }, origin);
}

export function captureSelection(ytext, start, end) {
  try {
    return {
      start: Y.createRelativePositionFromTypeIndex(ytext, Math.max(0, start)),
      end: Y.createRelativePositionFromTypeIndex(ytext, Math.max(0, end)),
    };
  } catch {
    return null;
  }
}

export function resolveSelection(doc, relative) {
  if (!relative) return null;
  try {
    const start = Y.createAbsolutePositionFromRelativePosition(relative.start, doc);
    const end = Y.createAbsolutePositionFromRelativePosition(relative.end, doc);
    if (!start || !end) return null;
    return { start: start.index, end: end.index };
  } catch {
    return null;
  }
}

export function cursorLine(text, index) {
  const before = String(text ?? '').slice(0, Math.max(0, index));
  const lines = before.split('\n');
  return { line: lines.length, column: (lines[lines.length - 1]?.length ?? 0) + 1 };
}

export { Y };
