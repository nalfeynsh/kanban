export const PROJECT_MODULE_OPTIONS = [
  {
    key: 'module_meetings_enabled',
    label: 'Встречи и ВКС',
    hint: 'Встречи, комнаты и календарь встреч',
  },
  {
    key: 'module_whiteboard_enabled',
    label: 'Командная доска',
    hint: 'Холст, стикеры, схемы и BPMN',
  },
  {
    key: 'module_wiki_enabled',
    label: 'Вики',
    hint: 'Статьи, документы и база знаний',
  },
  {
    key: 'module_gantt_enabled',
    label: 'Диаграмма Ганта',
    hint: 'Таймлайн, зависимости и ресурсы',
  },
  {
    key: 'module_analytics_enabled',
    label: 'Аналитика',
    hint: 'KPI, отчёты и нагрузка команды',
  },
];

export const PROJECT_TASK_OPTIONS = [
  { key: 'task_planning_enabled', label: 'Планирование', hint: 'Сроки и начало задачи' },
  { key: 'task_milestones_enabled', label: 'Вехи', hint: 'Отдельные даты и вехи' },
  { key: 'task_effort_enabled', label: 'Трудозатраты', hint: 'Оценка и факт часов' },
  { key: 'task_sprint_enabled', label: 'Спринты', hint: 'Спринты и story points' },
  { key: 'task_dependencies_enabled', label: 'Зависимости', hint: 'Связи и критический путь' },
  { key: 'task_relations_enabled', label: 'Связанные задачи', hint: 'Смысловые связи' },
  { key: 'task_checklist_enabled', label: 'Чек-листы', hint: 'Пункты и прогресс' },
];

const BASE_TASKS = {
  task_planning_enabled: true,
  task_milestones_enabled: false,
  task_effort_enabled: false,
  task_sprint_enabled: false,
  task_dependencies_enabled: false,
  task_relations_enabled: false,
  task_checklist_enabled: true,
};

const BASE_MODULES = {
  module_meetings_enabled: false,
  module_whiteboard_enabled: false,
  module_wiki_enabled: true,
  module_gantt_enabled: false,
  module_analytics_enabled: false,
  story_points_enabled: false,
};

export const PROJECT_PRESETS = [
  {
    key: 'minimal',
    name: 'Минимальный',
    kicker: 'Быстрый старт',
    description: 'Для личных задач и небольшой команды.',
    included: ['3 блока доски', 'Задачи, сроки и файлы', 'Чек-листы', 'Без лишних модулей'],
    columns: ['Сделать', 'В работе', 'Готово'],
    modules: { ...BASE_MODULES },
    tasks: { ...BASE_TASKS },
  },
  {
    key: 'work',
    name: 'Рабочий',
    kicker: 'Для команды',
    description: 'Когда нужны календарь, повторения и связи задач.',
    included: [
      '4 блока доски',
      'Задачи и календарь',
      'Повторяющиеся задачи',
      'Связанные задачи',
      'Чек-листы',
    ],
    columns: ['Сделать', 'В работе', 'На проверке', 'Готово'],
    modules: { ...BASE_MODULES },
    tasks: {
      ...BASE_TASKS,
      task_relations_enabled: true,
      task_milestones_enabled: true,
    },
  },
  {
    key: 'team',
    name: 'Командный',
    kicker: 'Полный набор',
    description: 'Для проектной команды с обсуждениями и планированием.',
    included: [
      '5 блоков доски',
      'Встречи и ВКС',
      'Командная доска',
      'Аналитика',
      'Зависимости и вехи',
      'Чек-листы',
    ],
    columns: ['Сделать', 'В работе', 'На проверке', 'На тестировании', 'Готово'],
    modules: {
      ...BASE_MODULES,
      module_meetings_enabled: true,
      module_whiteboard_enabled: true,
      module_analytics_enabled: true,
    },
    tasks: {
      ...BASE_TASKS,
      task_milestones_enabled: true,
      task_effort_enabled: true,
      task_sprint_enabled: true,
      task_dependencies_enabled: true,
      task_relations_enabled: true,
    },
  },
];

export const DEFAULT_PROJECT_PRESET = 'minimal';

export function presetByKey(key) {
  return PROJECT_PRESETS.find((preset) => preset.key === key) || PROJECT_PRESETS[0];
}

export function settingsForPreset(preset, overrides = {}) {
  return {
    ...preset.modules,
    ...preset.tasks,
    ...overrides,
  };
}

export function settingsToProjectPatch(settings = {}) {
  const allowed = new Set([
    ...PROJECT_MODULE_OPTIONS.map((item) => item.key),
    ...PROJECT_TASK_OPTIONS.map((item) => item.key),
    'story_points_enabled',
    'methodology',
  ]);
  return Object.fromEntries(
    Object.entries(settings).filter(([key, value]) => allowed.has(key) && value !== undefined),
  );
}
