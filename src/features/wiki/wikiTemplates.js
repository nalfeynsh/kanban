/** Резервные шаблоны, если таблица wiki_templates ещё недоступна. */
export const DEFAULT_WIKI_TEMPLATES = [
  {
    id: 'fallback-blank',
    name: 'Пустая статья',
    description: 'Чистый лист для любой темы',
    kind: 'article',
    icon: 'file-text',
    content_md: '# Новый документ\n\nНачните писать. Используйте **Markdown** или панель форматирования.\n\n## Раздел\n\n- пункт списка\n- ещё один пункт\n',
  },
  {
    id: 'fallback-meeting',
    name: 'Заметка со встречи',
    description: 'Участники, повестка, решения и задачи',
    kind: 'note',
    icon: 'calendar-check',
    content_md:
      '# Встреча: тема\n\n**Дата:** \n**Участники:** \n\n## Повестка\n\n1. \n2. \n\n## Обсуждение\n\n\n## Решения\n\n- \n\n## Задачи\n\n- [ ] \n',
  },
  {
    id: 'fallback-spec',
    name: 'Техническое задание',
    description: 'Цели, требования, критерии приёмки',
    kind: 'document',
    icon: 'file-cog',
    content_md:
      '# Техническое задание: проект\n\n## 1. Цель\n\n\n## 2. Область работ\n\n\n## 3. Функциональные требования\n\n1. \n\n## 4. Нефункциональные требования\n\n- \n\n## 5. Критерии приёмки\n\n- [ ] \n\n## 6. Сроки и ответственные\n\n',
  },
  {
    id: 'fallback-howto',
    name: 'Инструкция (How-to)',
    description: 'Пошаговое руководство для команды',
    kind: 'article',
    icon: 'book-open',
    content_md:
      '# Как сделать …\n\n**Кому:** \n**Время:** \n\n## Что понадобится\n\n- \n\n## Шаги\n\n1. \n2. \n3. \n\n## Проверка результата\n\n- [ ] \n\n## Частые ошибки\n\n',
  },
];

export const PAGE_KIND_LABELS = {
  article: 'Статья',
  document: 'Документ',
  note: 'Заметка',
};

export const PAGE_STATUS_LABELS = {
  draft: 'Черновик',
  published: 'Опубликовано',
  archived: 'Архив',
};

export function wikiKindLabel(kind) {
  return PAGE_KIND_LABELS[kind] || 'Статья';
}
