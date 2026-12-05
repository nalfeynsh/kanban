/**
 * markdown.js — безопасный рендер Markdown для Вики.
 *
 * Текст страниц хранится в Markdown (переносимый текстовый формат).
 * Рендер не использует внешние библиотеки и не пропускает сырой HTML:
 * всё, что не является поддерживаемой разметкой, экранируется.
 *
 * Поддерживается: заголовки, абзацы, списки (в т.ч. вложенные и чек-листы),
 * цитаты и callout-блоки, таблицы, блоки кода, горизонтальные линии,
 * **жирный**, *курсив*, ~~зачёркнутый~~, ==выделение==, `код`, ссылки,
 * изображения, внутренние ссылки [[Страница]] и [[page:uuid|подпись]],
 * упоминания @[Имя](user:uuid).
 */

const PLACEHOLDER = '\u0000';

const CALLOUTS = {
  note: { label: 'Заметка', tone: 'note' },
  info: { label: 'Информация', tone: 'info' },
  tip: { label: 'Совет', tone: 'tip' },
  warning: { label: 'Внимание', tone: 'warning' },
  important: { label: 'Важно', tone: 'important' },
  caution: { label: 'Осторожно', tone: 'caution' },
  danger: { label: 'Опасно', tone: 'danger' },
  success: { label: 'Готово', tone: 'success' },
};

export function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function safeUrl(value, { image = false } = {}) {
  const url = String(value ?? '').trim();
  if (!url) return null;
  if (/^(https?:\/\/|mailto:)/i.test(url)) return url;
  if (/^(\/|\.\/|\.\.\/|#)/.test(url)) return url;
  if (image && /^data:image\/(png|jpe?g|gif|webp|svg\+xml);base64,/i.test(url)) return url;
  return null;
}

/** Слаг для якоря заголовка: кириллица сохраняется. */
export function slugify(value) {
  const base = String(value ?? '')
    .toLowerCase()
    .replace(/[`*_~[\]()#|]/g, '')
    .replace(/[^\p{L}\p{N}\s-]/gu, '')
    .trim()
    .replace(/\s+/g, '-')
    .slice(0, 80);
  return base || 'section';
}

function makeHeadingIdFactory() {
  const used = new Map();
  return (text) => {
    const base = slugify(text);
    const count = used.get(base) ?? 0;
    used.set(base, count + 1);
    return count === 0 ? base : `${base}-${count}`;
  };
}

function normalize(md) {
  return String(md ?? '').replace(/\r\n?/g, '\n').replace(/\t/g, '  ');
}

function inline(text, ctx) {
  const saved = [];
  const keep = (html) => {
    saved.push(html);
    return `${PLACEHOLDER}${saved.length - 1}${PLACEHOLDER}`;
  };

  let source = String(text ?? '');

  // Код в строке — до всего остального, чтобы внутри не срабатывала разметка.
  source = source.replace(/`([^`\n]+)`/g, (match, code) => keep(`<code>${escapeHtml(code)}</code>`));

  // Внутренние ссылки по id страницы.
  source = source.replace(
    /\[\[page:([0-9a-fA-F-]{36})(?:\|([^\]]+))?\]\]/gi,
    (match, id, label) => {
      const title = label || ctx.pageTitlesById?.get(id) || 'Страница';
      return keep(
        `<a class="wiki-link" href="#" data-wiki-page="${escapeHtml(id)}">${escapeHtml(title)}</a>`,
      );
    },
  );

  // Внутренние ссылки по названию.
  source = source.replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (match, title, label) => {
    const clean = String(title).trim();
    if (!clean) return match;
    if (/^page:/i.test(clean)) return match;
    const resolved = ctx.pageTitles?.has(clean.toLowerCase());
    const cls = resolved ? 'wiki-link' : 'wiki-link is-missing';
    return keep(
      `<a class="${cls}" href="#" data-wiki-title="${escapeHtml(clean)}">${escapeHtml(
        label || clean,
      )}</a>`,
    );
  });

  // Изображения.
  source = source.replace(
    /!\[([^\]]*)\]\(([^)\s]+)(?:\s+"([^"]*)")?\)/g,
    (match, alt, url, title) => {
      const src = safeUrl(url, { image: true });
      if (!src) return escapeHtml(alt || '');
      const titleAttr = title ? ` title="${escapeHtml(title)}"` : '';
      return keep(
        `<img src="${escapeHtml(src)}" alt="${escapeHtml(alt)}"${titleAttr} loading="lazy" />`,
      );
    },
  );

  // Обычные ссылки.
  source = source.replace(
    /\[([^\]]+)\]\(([^)\s]+)(?:\s+"([^"]*)")?\)/g,
    (match, label, url, title) => {
      const href = safeUrl(url);
      if (!href) return escapeHtml(label);
      const external = /^https?:\/\//i.test(href);
      const titleAttr = title ? ` title="${escapeHtml(title)}"` : '';
      const attrs = external ? ' target="_blank" rel="noreferrer noopener"' : '';
      return keep(
        `<a href="${escapeHtml(href)}"${titleAttr}${attrs}>${escapeHtml(label)}</a>`,
      );
    },
  );

  // Голые http(s)-ссылки: вставляются из буфера/сообщений без Markdown-разметки.
  // Знаки препинания в конце ссылки оставляем текстом, а не частью href.
  source = source.replace(/(^|[\s(])(https?:\/\/[^\s<]+)/g, (match, prefix, rawUrl) => {
    let url = rawUrl;
    let trailing = '';
    while (/[.,;:!?]$/.test(url)) {
      trailing = url.slice(-1) + trailing;
      url = url.slice(0, -1);
    }
    const href = safeUrl(url);
    if (!href) return match;
    return `${prefix}${keep(
      `<a href="${escapeHtml(href)}" target="_blank" rel="noreferrer noopener">${escapeHtml(url)}</a>`,
    )}${trailing}`;
  });

  // Упоминания сотрудников.
  source = source.replace(/@\[([^\]]+)\]\(user:([0-9a-fA-F-]{36})\)/g, (match, name, id) =>
    keep(`<span class="wiki-mention" data-user-id="${escapeHtml(id)}">@${escapeHtml(name)}</span>`),
  );

  // Автоссылки в угловых скобках.
  source = source.replace(/<((?:https?:\/\/)[^>\s]+)>/g, (match, url) =>
    keep(
      `<a href="${escapeHtml(url)}" target="_blank" rel="noreferrer noopener">${escapeHtml(url)}</a>`,
    ),
  );

  let html = escapeHtml(source);

  // Выделения. Экранированный текст безопасен, теги не участвуют.
  html = html
    .replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>')
    .replace(/__([^_\n]+)__/g, '<strong>$1</strong>')
    .replace(/~~([^~\n]+)~~/g, '<del>$1</del>')
    .replace(/==([^=\n]+)==/g, '<mark>$1</mark>')
    .replace(/\*([^*\n]+)\*/g, '<em>$1</em>')
    .replace(/(^|[\s(])_([^_\n]+)_(?=[\s).,!?:;]|$)/g, '$1<em>$2</em>');

  html = html.replace(/\n/g, '<br />');

  // Возвращаем сохранённые фрагменты (в обратном порядке вложенности не бывает).
  return html.replace(new RegExp(`${PLACEHOLDER}(\\d+)${PLACEHOLDER}`, 'g'), (match, index) =>
    saved[Number(index)] ?? '',
  );
}

function isFence(line) {
  return /^\s*(```|~~~)\s*[\w-]*\s*$/.test(line);
}

function fenceInfo(line) {
  const match = line.match(/^\s*(```|~~~)\s*([\w-]*)\s*$/);
  return { marker: match?.[1] || '```', language: match?.[2] || '' };
}

function isTableSeparator(line) {
  return /^\s*\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)+\|?\s*$/.test(line);
}

function isTableRow(line) {
  const trimmed = line.trim();
  return trimmed.includes('|') && trimmed.startsWith('|');
}

function splitTableRow(line) {
  let source = line.trim();
  if (source.startsWith('|')) source = source.slice(1);
  if (source.endsWith('|')) source = source.slice(0, -1);
  return source.split(/(?<!\\)\|/).map((cell) => cell.replace(/\\\|/g, '|').trim());
}

function tableAlignments(separator) {
  const cells = splitTableRow(separator);
  return cells.map((cell) => {
    const left = cell.startsWith(':');
    const right = cell.endsWith(':');
    if (left && right) return 'center';
    if (right) return 'right';
    return left ? 'left' : '';
  });
}

function listMatch(line) {
  const match = line.match(/^(\s*)([-*+]|\d{1,9}[.)])\s+(.*)$/);
  if (!match) return null;
  return {
    indent: match[1].replace(/\t/g, '  ').length,
    marker: match[2],
    ordered: /\d/.test(match[2]),
    text: match[3],
  };
}

function startsBlock(line) {
  return (
    !line.trim() ||
    isFence(line) ||
    /^(#{1,6})\s+/.test(line) ||
    /^\s*>\s?/.test(line) ||
    isTableRow(line) ||
    listMatch(line) ||
    /^\s*([-*_])\s*(\1\s*){2,}$/.test(line)
  );
}

function parseList(lines, start, ctx) {
  const first = listMatch(lines[start]);
  const baseIndent = first.indent;
  const ordered = first.ordered;
  const items = [];
  let i = start;

  while (i < lines.length) {
    const match = listMatch(lines[i]);
    if (!match || match.indent < baseIndent) break;

    if (match.indent > baseIndent) {
      const nested = parseList(lines, i, ctx);
      if (items.length > 0) items[items.length - 1].children.push(nested.html);
      i = nested.next;
      continue;
    }

    if (match.ordered !== ordered) break;

    let text = match.text;
    i += 1;

    const extra = [];
    while (i < lines.length && lines[i].trim() && !listMatch(lines[i]) && !startsBlock(lines[i])) {
      extra.push(lines[i].trim());
      i += 1;
    }

    const task = text.match(/^\[([ xX])\]\s+(.*)$/);
    const body = task ? task[2] : text;
    const bodyHtml = extra.length
      ? `${inline(body, ctx)}<br />${extra.map((line) => inline(line, ctx)).join('<br />')}`
      : inline(body, ctx);

    items.push({
      html: task
        ? `<label class="wiki-task"><input type="checkbox" disabled ${
            task[1].toLowerCase() === 'x' ? 'checked' : ''
          } /><span>${bodyHtml}</span></label>`
        : bodyHtml,
      children: [],
    });
  }

  const tag = ordered ? 'ol' : 'ul';
  const body = items
    .map((item) => `<li>${item.html}${item.children.join('')}</li>`)
    .join('');

  return { html: `<${tag}>${body}</${tag}>`, next: i };
}

function parseBlocks(lines, ctx, start = 0) {
  let html = '';
  let i = start;

  while (i < lines.length) {
    const line = lines[i];

    if (!line.trim()) {
      i += 1;
      continue;
    }

    if (isFence(line)) {
      const { marker, language } = fenceInfo(line);
      const code = [];
      i += 1;
      while (i < lines.length && !lines[i].trim().startsWith(marker)) {
        code.push(lines[i]);
        i += 1;
      }
      if (i < lines.length) i += 1;
      const langClass = language ? ` class="language-${escapeHtml(language)}"` : '';
      html += `<pre class="wiki-code"><code${langClass}>${escapeHtml(code.join('\n'))}</code></pre>`;
      continue;
    }

    const heading = line.match(/^(#{1,6})\s+(.*)$/);
    if (heading) {
      const level = heading[1].length;
      const text = heading[2].replace(/\s+#+\s*$/, '');
      const id = ctx.nextHeadingId(text);
      html += `<h${level} id="${id}">${inline(text, ctx)}</h${level}>`;
      i += 1;
      continue;
    }

    if (/^\s*([-*_])\s*(\1\s*){2,}$/.test(line)) {
      html += '<hr />';
      i += 1;
      continue;
    }

    if (/^\s*>\s?/.test(line)) {
      const quote = [];
      while (i < lines.length && /^\s*>\s?/.test(lines[i])) {
        quote.push(lines[i].replace(/^\s*>\s?/, ''));
        i += 1;
      }
      const callout = quote[0]?.match(/^\[!(\w+)\]\s*(.*)$/);
      if (callout && CALLOUTS[callout[1].toLowerCase()]) {
        const type = callout[1].toLowerCase();
        const meta = CALLOUTS[type];
        const rest = [callout[2], ...quote.slice(1)].filter((item, index) => item || index > 0);
        html += `<div class="wiki-callout wiki-callout-${meta.tone}"><div class="wiki-callout-title">${escapeHtml(
          meta.label,
        )}</div><div class="wiki-callout-body">${parseBlocks(rest, ctx)}</div></div>`;
      } else {
        html += `<blockquote>${parseBlocks(quote, ctx)}</blockquote>`;
      }
      continue;
    }

    if (isTableRow(line) && i + 1 < lines.length && isTableSeparator(lines[i + 1])) {
      const header = splitTableRow(line);
      const alignments = tableAlignments(lines[i + 1]);
      i += 2;
      const rows = [];
      while (i < lines.length && isTableRow(lines[i])) {
        rows.push(splitTableRow(lines[i]));
        i += 1;
      }
      const cell = (tag, value, index) => {
        const align = alignments[index] ? ` style="text-align:${alignments[index]}"` : '';
        return `<${tag}${align}>${inline(value || '', ctx)}</${tag}>`;
      };
      html += '<div class="wiki-table-wrap"><table><thead><tr>';
      html += header.map((value, index) => cell('th', value, index)).join('');
      html += '</tr></thead><tbody>';
      rows.forEach((row) => {
        html += '<tr>';
        for (let index = 0; index < header.length; index += 1) {
          html += cell('td', row[index] || '', index);
        }
        html += '</tr>';
      });
      html += '</tbody></table></div>';
      continue;
    }

    if (listMatch(line)) {
      const list = parseList(lines, i, ctx);
      html += list.html;
      i = list.next;
      continue;
    }

    const paragraph = [];
    while (i < lines.length && lines[i].trim() && !startsBlock(lines[i])) {
      paragraph.push(lines[i].trim());
      i += 1;
    }
    if (paragraph.length === 0) {
      i += 1;
      continue;
    }
    html += `<p>${inline(paragraph.join('\n'), ctx)}</p>`;
  }

  return html;
}

/**
 * Рендер Markdown в HTML.
 * @param {string} md
 * @param {{ pageTitles?: Set<string>, pageTitlesById?: Map<string,string> }} options
 */
export function renderMarkdown(md, options = {}) {
  const nextHeadingId = makeHeadingIdFactory();
  const ctx = {
    pageTitles: options.pageTitles instanceof Set
      ? new Set([...options.pageTitles].map((title) => String(title).toLowerCase()))
      : new Set(),
    pageTitlesById: options.pageTitlesById instanceof Map ? options.pageTitlesById : new Map(),
    nextHeadingId,
  };
  return parseBlocks(normalize(md).split('\n'), ctx);
}

/** Заголовки для оглавления. */
export function extractHeadings(md) {
  const lines = normalize(md).split('\n');
  const nextHeadingId = makeHeadingIdFactory();
  const headings = [];
  let inFence = false;
  let fenceMarker = '';

  lines.forEach((line) => {
    if (isFence(line)) {
      if (!inFence) {
        inFence = true;
        fenceMarker = fenceInfo(line).marker;
      } else if (line.trim().startsWith(fenceMarker)) {
        inFence = false;
      }
      return;
    }
    if (inFence) return;
    const match = line.match(/^(#{1,6})\s+(.*)$/);
    if (!match) return;
    const text = match[2].replace(/\s+#+\s*$/, '').trim();
    headings.push({ level: match[1].length, text, id: nextHeadingId(text) });
  });

  return headings;
}

/** Текст без разметки — для поиска, сниппетов и подписей. */
export function markdownToPlain(md) {
  let text = normalize(md);
  text = text.replace(/```[\s\S]*?```/g, ' ');
  text = text.replace(/~~~[\s\S]*?~~~/g, ' ');
  text = text.replace(/!\[[^\]]*\]\([^)]*\)/g, ' ');
  text = text.replace(/\[\[page:[0-9a-fA-F-]{36}(?:\|([^\]]+))?\]\]/gi, (match, label) => label || 'Страница');
  text = text.replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (match, title, label) => label || title);
  text = text.replace(/\[([^\]]+)\]\([^)]*\)/g, '$1');
  text = text.replace(/@\[([^\]]+)\]\(user:[^)]+\)/g, '@$1');
  text = text.replace(/<[^>]+>/g, ' ');
  text = text.replace(/^[ \t]*(#{1,6}|>|[-*+]|\d+[.)])\s+/gm, '');
  text = text.replace(/^[ \t]*\|.*\|[ \t]*$/gm, (row) => row.replace(/\|/g, ' '));
  text = text.replace(/[`*_~=[\]()|]/g, ' ');
  text = text.replace(/\s+/g, ' ').trim();
  return text;
}

export function makeExcerpt(md, length = 280) {
  const plain = markdownToPlain(md);
  if (plain.length <= length) return plain;
  const cut = plain.slice(0, length);
  const lastSpace = cut.lastIndexOf(' ');
  return `${(lastSpace > length * 0.6 ? cut.slice(0, lastSpace) : cut).trim()}…`;
}

/** Убирает первый H1, если он дублирует заголовок страницы. */
export function stripLeadingTitle(md, title) {
  const source = normalize(md);
  const match = source.match(/^\s*#\s+([^\n]+)\n?/);
  if (!match) return source;
  const heading = match[1].replace(/\s+#+\s*$/, '').trim();
  if (!title || heading.toLowerCase() !== String(title).trim().toLowerCase()) {
    return source;
  }
  return source.slice(match[0].length).replace(/^\n+/, '');
}

export function wordCount(md) {
  const plain = markdownToPlain(md);
  if (!plain) return 0;
  return plain.split(/\s+/).filter(Boolean).length;
}

export function readingMinutes(md) {
  const words = wordCount(md);
  return Math.max(1, Math.round(words / 180));
}

/**
 * Построчный diff (Myers). Возвращает массив { type, text, oldLine, newLine }.
 * type: 'same' | 'add' | 'del'.
 */
export function diffLines(oldText, newText) {
  const normalizeLines = (value) => {
    const text = normalize(value);
    return text === '' ? [] : text.split('\n');
  };
  const a = normalizeLines(oldText);
  const b = normalizeLines(newText);

  // Одинаковые края не участвуют в матрице.
  let prefix = 0;
  while (prefix < a.length && prefix < b.length && a[prefix] === b[prefix]) prefix += 1;
  let suffix = 0;
  while (
    suffix < a.length - prefix &&
    suffix < b.length - prefix &&
    a[a.length - 1 - suffix] === b[b.length - 1 - suffix]
  ) {
    suffix += 1;
  }

  const middleA = a.slice(prefix, a.length - suffix);
  const middleB = b.slice(prefix, b.length - suffix);

  const result = [];
  for (let index = 0; index < prefix; index += 1) {
    result.push({ type: 'same', text: a[index], oldLine: index + 1, newLine: index + 1 });
  }

  const middle = diffMiddle(middleA, middleB);
  let oldLine = prefix + 1;
  let newLine = prefix + 1;
  middle.forEach((entry) => {
    if (entry.type === 'same') {
      result.push({ type: 'same', text: entry.text, oldLine, newLine });
      oldLine += 1;
      newLine += 1;
    } else if (entry.type === 'del') {
      result.push({ type: 'del', text: entry.text, oldLine, newLine: null });
      oldLine += 1;
    } else {
      result.push({ type: 'add', text: entry.text, oldLine: null, newLine });
      newLine += 1;
    }
  });

  for (let index = 0; index < suffix; index += 1) {
    const oldIndex = a.length - suffix + index;
    const newIndex = b.length - suffix + index;
    result.push({ type: 'same', text: a[oldIndex], oldLine: oldIndex + 1, newLine: newIndex + 1 });
  }

  return result;
}

function diffMiddle(a, b) {
  if (a.length === 0) return b.map((text) => ({ type: 'add', text }));
  if (b.length === 0) return a.map((text) => ({ type: 'del', text }));

  if (a.length * b.length > 4_000_000) {
    return [
      ...a.map((text) => ({ type: 'del', text })),
      ...b.map((text) => ({ type: 'add', text })),
    ];
  }

  const n = a.length;
  const m = b.length;
  const max = n + m;
  const v = new Map();
  v.set(1, 0);
  const trace = [];

  for (let d = 0; d <= max; d += 1) {
    trace.push(new Map(v));
    for (let k = -d; k <= d; k += 2) {
      let x;
      if (k === -d || (k !== d && (v.get(k - 1) ?? -Infinity) < (v.get(k + 1) ?? -Infinity))) {
        x = v.get(k + 1) ?? 0;
      } else {
        x = (v.get(k - 1) ?? 0) + 1;
      }
      let y = x - k;
      while (x < n && y < m && a[x] === b[y]) {
        x += 1;
        y += 1;
      }
      v.set(k, x);
      if (x >= n && y >= m) {
        return backtrack(trace, a, b, d);
      }
    }
  }

  return [];
}

function backtrack(trace, a, b, depth) {
  const result = [];
  let x = a.length;
  let y = b.length;

  for (let d = depth; d > 0; d -= 1) {
    const v = trace[d];
    const k = x - y;
    let prevK;
    if (k === -d || (k !== d && (v.get(k - 1) ?? -Infinity) < (v.get(k + 1) ?? -Infinity))) {
      prevK = k + 1;
    } else {
      prevK = k - 1;
    }
    const prevX = v.get(prevK) ?? 0;
    const prevY = prevX - prevK;

    while (x > prevX && y > prevY) {
      result.push({ type: 'same', text: a[x - 1] });
      x -= 1;
      y -= 1;
    }

    if (x === prevX) {
      result.push({ type: 'add', text: b[y - 1] });
      y -= 1;
    } else {
      result.push({ type: 'del', text: a[x - 1] });
      x -= 1;
    }
  }

  while (x > 0 && y > 0) {
    result.push({ type: 'same', text: a[x - 1] });
    x -= 1;
    y -= 1;
  }
  while (x > 0) {
    result.push({ type: 'del', text: a[x - 1] });
    x -= 1;
  }
  while (y > 0) {
    result.push({ type: 'add', text: b[y - 1] });
    y -= 1;
  }

  return result.reverse();
}

/** Статистика diff для бейджей «+N / −M». */
export function diffStats(entries) {
  return entries.reduce(
    (acc, entry) => {
      if (entry.type === 'add') acc.added += 1;
      else if (entry.type === 'del') acc.removed += 1;
      return acc;
    },
    { added: 0, removed: 0 },
  );
}

/** Упрощённый HTML для печати / экспорта: оборачивает готовый рендер. */
export function printableHtml({ title, html, author, updatedAt }) {
  const meta = [author, updatedAt ? new Date(updatedAt).toLocaleString('ru-RU') : '']
    .filter(Boolean)
    .join(' · ');
  return `<!doctype html><html lang="ru"><head><meta charset="utf-8"><title>${escapeHtml(
    title,
  )}</title><style>
    body{font:16px/1.6 -apple-system,Segoe UI,Roboto,sans-serif;color:#1e293b;max-width:820px;margin:40px auto;padding:0 24px}
    h1,h2,h3{line-height:1.25} h1{font-size:2rem} h2{margin-top:2rem}
    pre{background:#f1f5f9;padding:14px;border-radius:10px;overflow:auto}
    code{background:#f1f5f9;padding:2px 5px;border-radius:5px}
    table{border-collapse:collapse;width:100%} th,td{border:1px solid #cbd5e1;padding:8px 10px;text-align:left}
    blockquote{border-left:4px solid #c7d2fe;margin:1rem 0;padding:.4rem 1rem;color:#475569}
    img{max-width:100%;border-radius:10px}
    .wiki-callout{border:1px solid #c7d2fe;background:#eef2ff;border-radius:12px;padding:12px 14px;margin:1rem 0}
    .wiki-callout-title{font-weight:700;margin-bottom:4px}
    .wiki-task{list-style:none} .wiki-task input{margin-right:6px}
    ul,ol{padding-left:1.4rem}
    @media print{body{margin:0}}
  </style></head><body><h1>${escapeHtml(title)}</h1>${
    meta ? `<p style="color:#64748b;font-size:13px">${escapeHtml(meta)}</p>` : ''
  }${html}</body></html>`;
}
