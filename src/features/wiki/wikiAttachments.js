/** Ссылки на вложения в Markdown: `attachment:<uuid>`. */

export function attachmentToken(id) {
  return `attachment:${id}`;
}

export function extractAttachmentIds(markdown = '') {
  const ids = new Set();
  String(markdown).replace(/attachment:([0-9a-fA-F-]{36})/g, (match, id) => {
    ids.add(id.toLowerCase());
    return match;
  });
  return ids;
}

/** Подставляет временные signed URL вместо внутренних токенов. */
export function resolveAttachmentTokens(markdown = '', urlById = new Map()) {
  return String(markdown).replace(
    /attachment:([0-9a-fA-F-]{36})/g,
    (match, id) => urlById.get(id.toLowerCase()) || urlById.get(id) || match,
  );
}

export function attachmentKindLabel(mimeType = '') {
  if (String(mimeType).startsWith('image/')) return 'Изображение';
  if (String(mimeType).includes('pdf')) return 'PDF';
  if (String(mimeType).includes('word') || String(mimeType).includes('document')) return 'Документ';
  if (String(mimeType).includes('sheet') || String(mimeType).includes('excel')) return 'Таблица';
  if (String(mimeType).includes('zip') || String(mimeType).includes('archive')) return 'Архив';
  return 'Файл';
}

export function isImageAttachment(attachment) {
  return String(attachment?.mime_type || '').startsWith('image/');
}
