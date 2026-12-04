/** Нормализация слова для пользовательского словаря орфографии. */
export function normalizeSpellWord(value) {
  const normalized = String(value || '')
    .toLocaleLowerCase('ru-RU')
    .replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '')
    .trim();
  return /\p{L}/u.test(normalized) ? normalized : '';
}
