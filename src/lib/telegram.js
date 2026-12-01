/** Работа с Telegram-ником сотрудника. */

/** Приводит любой ввод к виду «@nick» */
export function normalizeTelegram(value) {
  if (!value) return '';
  let handle = String(value).trim();
  handle = handle.replace(/^https?:\/\//i, '').replace(/^t\.me\//i, '').replace(/^@/, '');
  handle = handle.split(/[?#/]/)[0];
  // Telegram-ник не может содержать второй «@» или точку. Это защищает
  // от случая, когда браузерный автозаполнитель подставляет почту.
  if (!/^[A-Za-z0-9_]{2,32}$/.test(handle)) return '';
  return `@${handle}`;
}

/** Ссылка на чат: https://t.me/nick */
export function telegramUrl(handle) {
  if (!handle) return null;
  const clean = String(handle)
    .replace(/^@/, '')
    .replace(/^https?:\/\/t\.me\//i, '')
    .trim();
  if (!/^[A-Za-z0-9_]{2,32}$/.test(clean)) return null;
  return `https://t.me/${clean}`;
}
