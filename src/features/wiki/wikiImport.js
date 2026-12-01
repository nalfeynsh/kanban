/**
 * wikiImport.js — импорт Markdown/TXT/DOCX в вики-страницу.
 *
 * Markdown и TXT читаются как текст (UTF-8, при необходимости Windows-1251).
 * DOCX разбирается mammoth в HTML и конвертируется в Markdown через Turndown.
 * Тяжёлые библиотеки загружаются динамически — только при импорте Word.
 */

export const MAX_IMPORT_BYTES = 15 * 1024 * 1024;
export const MAX_IMPORT_CHARS = 500_000;
export const MAX_IMPORT_FILES = 10;

const TEXT_EXTENSIONS = new Set(['md', 'markdown', 'mdown', 'txt', 'text']);

export function fileExtension(name = '') {
  const match = String(name).toLowerCase().match(/\.([a-z0-9]+)$/);
  return match ? match[1] : '';
}

export function fileTitleFromName(name = '') {
  const base = String(name).replace(/^.*[\\/]/, '').replace(/\.[^.]+$/, '');
  return base.replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim() || 'Импортированная страница';
}

function cleanHeading(value = '') {
  return String(value)
    .replace(/[*_`~#[\]()]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 200);
}

/** Заголовок из первого H1 или из имени файла. */
export function deriveImportTitle(filename, markdown) {
  const heading = String(markdown || '').match(/^[ \t]*#[ \t]+(.+?)[ \t]*#*[ \t]*$/m);
  if (heading) {
    const title = cleanHeading(heading[1]);
    if (title) return title;
  }
  return cleanHeading(fileTitleFromName(filename)) || 'Импортированная страница';
}

/** Приводит первый H1 к названию страницы (или добавляет его). */
export function ensureTitleHeading(markdown, title) {
  const cleanTitle = cleanHeading(title) || 'Импортированная страница';
  const source = normalizeImportedMarkdown(markdown);
  const heading = source.match(/^[ \t]*#[ \t]+[^\n]*(\n|$)/);
  if (heading) {
    return normalizeImportedMarkdown(
      source.replace(/^[ \t]*#[ \t]+[^\n]*(\n|$)/, () => `# ${cleanTitle}\n`),
    );
  }
  return `# ${cleanTitle}\n\n${source}`.trim();
}

export function normalizeImportedMarkdown(markdown = '') {
  return String(markdown)
    .replace(/^\uFEFF/, '')
    .replace(/\r\n?/g, '\n')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

async function readTextSmart(file) {
  const buffer = await file.arrayBuffer();
  const bytes = new Uint8Array(buffer);

  try {
    const utf8 = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    return utf8.replace(/^\uFEFF/, '');
  } catch {
    try {
      return new TextDecoder('windows-1251').decode(bytes).replace(/^\uFEFF/, '');
    } catch {
      // совсем старый браузер — читаем как UTF-8 с заменами
      return new TextDecoder().decode(bytes).replace(/^\uFEFF/, '');
    }
  }
}

export async function convertDocxToMarkdown(file) {
  const [{ default: mammoth }, { default: TurndownService }, { gfm }] = await Promise.all([
    import('mammoth'),
    import('turndown'),
    import('turndown-plugin-gfm'),
  ]);

  const arrayBuffer = await file.arrayBuffer();
  const result = await mammoth.convertToHtml(
    { arrayBuffer },
    {
      styleMap: [
        "p[style-name='Title'] => h1:fresh",
        "p[style-name='Subtitle'] => p:fresh",
        "p[style-id='Title'] => h1:fresh",
        "p[style-name='Название'] => h1:fresh",
      ],
    },
  );
  let html = result.value || '';
  const imageCount = (html.match(/<img\b/gi) || []).length;
  // Картинки из Word в v1 не переносим: нет хранилища для вложений.
  html = html.replace(/<img\b[^>]*>/gi, '');

  const turndown = new TurndownService({
    headingStyle: 'atx',
    hr: '---',
    bulletListMarker: '-',
    codeBlockStyle: 'fenced',
    emDelimiter: '*',
    strongDelimiter: '**',
    linkStyle: 'inlined',
  });
  turndown.use(gfm);
  // Word-таблицы часто без <th>; GFM-правило Turndown их не понимает.
  turndown.addRule('wordTable', {
    filter: 'table',
    replacement: (_content, node) => {
      const rows = Array.from(node.querySelectorAll('tr')).map((row) =>
        Array.from(row.children).map((cell) =>
          String(cell.textContent || '')
            .replace(/\s+/g, ' ')
            .replace(/\|/g, '\\|')
            .trim(),
        ),
      );
      if (rows.length === 0) return '';
      const width = Math.max(...rows.map((row) => row.length));
      const normalized = rows.map((row) =>
        Array.from({ length: width }, (_, index) => row[index] || ''),
      );
      const header = normalized[0];
      const body = normalized.slice(1);
      const line = (cells) => `| ${cells.join(' | ')} |`;
      return `\n\n${line(header)}\n${line(header.map(() => '---'))}\n${
        body.map((row) => `${line(row)}\n`).join('')
      }\n`;
    },
  });

  const markdown = turndown
    .turndown(html)
    .replace(/\n{3,}/g, '\n\n')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/^(\s*)[-*+]\s{2,}/gm, '$1- ')
    .trim();

  return {
    markdown,
    imageCount,
    warnings: Array.isArray(result.messages) ? result.messages.length : 0,
  };
}

/**
 * Разбирает файл и возвращает данные для импорта.
 * @param {File} file
 * @returns {Promise<{ name:string, size:number, title:string, content:string, kind:string, warnings:string[], imageCount:number }>}
 */
export async function parseImportFile(file) {
  if (!file) throw new Error('Файл не выбран');
  if (file.size > MAX_IMPORT_BYTES) {
    throw new Error(`Файл больше ${Math.round(MAX_IMPORT_BYTES / 1024 / 1024)} МБ`);
  }

  const extension = fileExtension(file.name);
  if (extension === 'doc') {
    throw new Error('Старый формат .doc не поддерживается — сохраните документ как .docx');
  }

  if (extension === 'docx') {
    const { markdown, imageCount, warnings } = await convertDocxToMarkdown(file);
    const content = normalizeImportedMarkdown(markdown);
    if (!content) throw new Error('В документе не найден текст');
    if (content.length > MAX_IMPORT_CHARS) throw new Error('Документ слишком большой для одной страницы');
    const title = deriveImportTitle(file.name, content);
    return {
      name: file.name,
      size: file.size,
      title,
      content: ensureTitleHeading(content, title),
      kind: 'document',
      warnings: warnings > 0 ? [`Word сообщил о ${warnings} предупреждении при разборе`] : [],
      imageCount,
    };
  }

  if (!TEXT_EXTENSIONS.has(extension)) {
    throw new Error('Поддерживаются .md, .markdown, .txt и .docx');
  }

  const raw = normalizeImportedMarkdown(await readTextSmart(file));
  if (!raw) throw new Error('Файл пустой');
  if (raw.length > MAX_IMPORT_CHARS) throw new Error('Файл слишком большой для одной страницы');
  const title = deriveImportTitle(file.name, raw);
  return {
    name: file.name,
    size: file.size,
    title,
    content: ensureTitleHeading(raw, title),
    kind: extension === 'md' || extension === 'markdown' || extension === 'mdown' ? 'article' : 'article',
    warnings: [],
    imageCount: 0,
  };
}

export function formatFileSize(bytes = 0) {
  if (bytes < 1024) return `${bytes} Б`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} КБ`;
  return `${(bytes / 1024 / 1024).toFixed(1)} МБ`;
}
