import { useMemo, useState } from 'react';
import { BookOpen, FileCog, FileText, FolderKanban, StickyNote } from 'lucide-react';
import { WikiModal } from './WikiDialogs';
import { DEFAULT_WIKI_TEMPLATES } from './wikiTemplates';

const KINDS = [
  { key: 'article', label: 'Статья', icon: FileText, hint: 'Текст, инструкция, заметка' },
  { key: 'document', label: 'Документ', icon: FileCog, hint: 'ТЗ, регламент, договор' },
  { key: 'note', label: 'Заметка', icon: StickyNote, hint: 'Короткая запись' },
];

function flattenPages(pages, spaceId) {
  const map = new Map();
  pages
    .filter((page) => page.space_id === spaceId && page.status !== 'archived')
    .forEach((page) => map.set(page.id, { ...page, children: [] }));
  const roots = [];
  map.forEach((page) => {
    const parent = page.parent_id ? map.get(page.parent_id) : null;
    if (parent) parent.children.push(page);
    else roots.push(page);
  });
  const result = [];
  const walk = (nodes, depth) => {
    nodes
      .sort((a, b) => Number(a.sort_order) - Number(b.sort_order))
      .forEach((node) => {
        result.push({ ...node, depth });
        walk(node.children, depth + 1);
      });
  };
  walk(roots, 0);
  return result;
}

export default function WikiCreateDialog({
  spaces = [],
  activeSpaceId,
  pages = [],
  templates = [],
  defaultParentId = null,
  defaultTitle = '',
  defaultTemplateId = '',
  busy = false,
  error = '',
  onClose,
  onCreate,
}) {
  const [spaceId, setSpaceId] = useState(activeSpaceId || spaces[0]?.id || '');
  const availableTemplates = templates.length > 0 ? templates : DEFAULT_WIKI_TEMPLATES;
  const [templateId, setTemplateId] = useState(defaultTemplateId);
  const [title, setTitle] = useState(defaultTitle);
  const [kind, setKind] = useState(
    availableTemplates.find((item) => item.id === defaultTemplateId)?.kind || 'article',
  );
  const [parentId, setParentId] = useState(defaultParentId || '');

  const selectedTemplate = availableTemplates.find((item) => item.id === templateId) || null;
  const pageOptions = useMemo(() => flattenPages(pages, spaceId), [pages, spaceId]);
  const currentSpace = spaces.find((space) => space.id === spaceId) || null;

  const selectTemplate = (template) => {
    setTemplateId(template.id);
    if (template.kind) setKind(template.kind);
  };

  const submit = () => {
    if (busy) return;
    let content = selectedTemplate?.content_md || '';
    const cleanTitle = title.trim();
    if (content && cleanTitle) {
      // Шаблон начинается с H1-заглушки — подставляем настоящее название страницы.
      content = content.replace(/^#\s+[^\n]+/, `# ${cleanTitle}`);
    }
    onCreate?.({
      spaceId,
      parentId: parentId || null,
      title: cleanTitle,
      kind,
      content,
      status: 'draft',
    });
  };

  return (
    <WikiModal
      title="Новая страница"
      subtitle="Выберите пространство и шаблон — текст можно изменить в любой момент"
      onClose={onClose}
      wide
      footer={
        <>
          <button type="button" className="glass-btn" onClick={onClose} disabled={busy}>
            Отмена
          </button>
          <button
            type="button"
            className="glass-btn glass-btn-primary"
            onClick={submit}
            disabled={busy || !title.trim() || !spaceId}
          >
            {busy ? 'Создаём…' : 'Создать страницу'}
          </button>
        </>
      }
    >
      <div className="wiki-create-grid">
        <div className="wiki-create-main">
          <label className="wiki-field">
            <span>Название</span>
            <input
              className="glass-input"
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              placeholder="Например, «Регламент релизов»"
              autoFocus
              maxLength={200}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault();
                  submit();
                }
              }}
            />
          </label>

          <div className="wiki-field">
            <span>Тип</span>
            <div className="wiki-kind-row">
              {KINDS.map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.key}
                    type="button"
                    className={`wiki-kind-card ${kind === item.key ? 'is-active' : ''}`}
                    onClick={() => setKind(item.key)}
                  >
                    <Icon size={16} />
                    <span>{item.label}</span>
                    <small>{item.hint}</small>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="wiki-create-row">
            <label className="wiki-field">
              <span>Пространство</span>
              <select
                className="glass-input"
                value={spaceId}
                onChange={(event) => {
                  setSpaceId(event.target.value);
                  setParentId('');
                }}
              >
                {spaces.map((space) => (
                  <option key={space.id} value={space.id}>
                    {space.project_id ? `Проект · ${space.name}` : `Команда · ${space.name}`}
                  </option>
                ))}
              </select>
            </label>
            <label className="wiki-field">
              <span>Родительская страница</span>
              <select
                className="glass-input"
                value={parentId}
                onChange={(event) => setParentId(event.target.value)}
              >
                <option value="">Корень пространства</option>
                {pageOptions.map((page) => (
                  <option key={page.id} value={page.id}>
                    {'— '.repeat(page.depth)}
                    {page.title}
                  </option>
                ))}
              </select>
            </label>
          </div>

          {error && (
            <p className="wiki-error" role="alert">
              {error}
            </p>
          )}
        </div>

        <div className="wiki-template-panel">
          <p className="wiki-template-title">Шаблон</p>
          <div className="wiki-template-list scrollbar-slim">
            <button
              type="button"
              className={`wiki-template-card ${!selectedTemplate ? 'is-active' : ''}`}
              onClick={() => setTemplateId('')}
            >
              <span className="wiki-template-icon">
                <FileText size={15} />
              </span>
              <span className="min-w-0">
                <strong>Без шаблона</strong>
                <small>Пустая страница</small>
              </span>
            </button>
            {availableTemplates.map((template) => {
              const Icon = template.kind === 'document'
                ? FileCog
                : template.kind === 'note'
                  ? StickyNote
                  : FileText;
              return (
                <button
                  key={template.id}
                  type="button"
                  className={`wiki-template-card ${selectedTemplate?.id === template.id ? 'is-active' : ''}`}
                  onClick={() => selectTemplate(template)}
                >
                  <span className="wiki-template-icon">
                    <Icon size={15} />
                  </span>
                  <span className="min-w-0">
                    <strong>{template.name}</strong>
                    <small>{template.description}</small>
                  </span>
                </button>
              );
            })}
          </div>
          <div className="wiki-template-hint">
            {currentSpace && (
              <span className="flex items-center gap-1">
                {currentSpace.project_id ? <FolderKanban size={12} /> : <BookOpen size={12} />}
                Страница появится в пространстве «{currentSpace.name}»
              </span>
            )}
          </div>
        </div>
      </div>
    </WikiModal>
  );
}
