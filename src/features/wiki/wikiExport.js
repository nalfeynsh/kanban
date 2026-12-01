/**
 * wikiExport.js — экспорт статьи Вики в Word (.docx) и Excel (.xlsx).
 *
 * Библиотеки docx/xlsx загружаются динамически только в момент экспорта.
 */

import { stripLeadingTitle } from './markdown.js';

const INLINE_TOKEN =
  /(\*\*[^*]+\*\*|__[^_]+__|\*[^*]+\*|_[^_]+_|`[^`]+`|!\[[^\]]*\]\([^)]*\)|\[[^\]]+\]\([^)]*\))/g;

function cleanInline(value = '') {
  return String(value)
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/\[\[page:[a-z0-9-]+\|([^\]]+)\]\]/gi, '$1')
    .replace(/\[\[([^\]]+)\]\]/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/__([^_]+)__/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/_([^_]+)_/g, '$1')
    .replace(/~~([^~]+)~~/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/<[^>]+>/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function parseInline(value = '') {
  const tokens = [];
  const source = String(value);
  let last = 0;
  source.replace(INLINE_TOKEN, (match, _token, offset) => {
    if (offset > last) tokens.push({ text: source.slice(last, offset) });
    if (match.startsWith('![')) {
      const alt = match.match(/^!\[([^\]]*)\]/)?.[1] || '';
      if (alt) tokens.push({ text: alt });
    } else if (match.startsWith('[')) {
      const label = match.match(/^\[([^\]]+)\]/)?.[1] || '';
      if (label) tokens.push({ text: cleanInline(label) });
    } else if (match.startsWith('**') || match.startsWith('__')) {
      tokens.push({ text: cleanInline(match.slice(2, -2)), bold: true });
    } else if (match.startsWith('`')) {
      tokens.push({ text: match.slice(1, -1), code: true });
    } else if (match.startsWith('*') || match.startsWith('_')) {
      tokens.push({ text: cleanInline(match.slice(1, -1)), italics: true });
    } else {
      tokens.push({ text: cleanInline(match) });
    }
    last = offset + match.length;
    return match;
  });
  if (last < source.length) tokens.push({ text: source.slice(last) });
  return tokens
    .map((token) => ({ ...token, text: token.text.replace(/\s+/g, ' ') }))
    .filter((token) => token.text);
}

function splitTableRow(line = '') {
  let value = String(line).trim();
  if (value.startsWith('|')) value = value.slice(1);
  if (value.endsWith('|')) value = value.slice(0, -1);
  return value.split('|').map((cell) => cell.trim());
}

function isTableSeparator(line = '') {
  const cells = splitTableRow(line);
  return cells.length > 0 && cells.every((cell) => /^:?-{3,}:?$/.test(cell));
}

function isBlockStart(line = '') {
  return (
    /^\s*(```|~~~)/.test(line) ||
    /^#{1,6}\s+/.test(line) ||
    /^\s*>/.test(line) ||
    /^\s*([-*+]|\d{1,9}[.)])\s+/.test(line) ||
    /^\s*---+\s*$/.test(line) ||
    (line.includes('|') && isTableSeparator(line))
  );
}

export function parseMarkdownBlocks(markdown = '') {
  const lines = String(markdown).replace(/\r\n?/g, '\n').split('\n');
  const blocks = [];
  let index = 0;

  while (index < lines.length) {
    const line = lines[index];
    if (!line.trim()) {
      index += 1;
      continue;
    }

    const fence = line.match(/^\s*(```|~~~)\s*([\w-]*)\s*$/);
    if (fence) {
      const code = [];
      index += 1;
      while (index < lines.length && !new RegExp(`^\\s*${fence[1]}`).test(lines[index])) {
        code.push(lines[index]);
        index += 1;
      }
      index += 1;
      blocks.push({ type: 'code', text: code.join('\n'), language: fence[2] || '' });
      continue;
    }

    const heading = line.match(/^(#{1,6})\s+(.*)$/);
    if (heading) {
      blocks.push({
        type: 'heading',
        level: heading[1].length,
        text: cleanInline(heading[2].replace(/\s+#+\s*$/, '')),
      });
      index += 1;
      continue;
    }

    if (/^\s*---+\s*$/.test(line)) {
      blocks.push({ type: 'hr' });
      index += 1;
      continue;
    }

    if (line.includes('|') && index + 1 < lines.length && isTableSeparator(lines[index + 1])) {
      const header = splitTableRow(line).map(cleanInline);
      const rows = [];
      index += 2;
      while (index < lines.length && lines[index].includes('|') && lines[index].trim()) {
        rows.push(splitTableRow(lines[index]).map(cleanInline));
        index += 1;
      }
      blocks.push({ type: 'table', headers: header, rows });
      continue;
    }

    if (/^\s*>/.test(line)) {
      const quote = [];
      while (index < lines.length && /^\s*>/.test(lines[index])) {
        quote.push(lines[index].replace(/^\s*>\s?/, ''));
        index += 1;
      }
      const first = quote[0]?.match(/^\[!(\w+)\]\s*(.*)$/);
      if (first) {
        const rest = [first[2], ...quote.slice(1)].filter((item, itemIndex) => item || itemIndex > 0);
        blocks.push({ type: 'quote', text: cleanInline(rest.join(' ')), callout: first[1].toLowerCase() });
      } else {
        blocks.push({ type: 'quote', text: cleanInline(quote.join(' ')) });
      }
      continue;
    }

    const listMatch = line.match(/^(\s*)([-*+]|\d{1,9}[.)])\s+(.*)$/);
    if (listMatch) {
      const ordered = /^\d/.test(listMatch[2]);
      const items = [];
      while (index < lines.length) {
        const match = lines[index].match(/^(\s*)([-*+]|\d{1,9}[.)])\s+(.*)$/);
        if (!match) break;
        const level = Math.min(4, Math.floor(match[1].length / 2));
        let text = match[3];
        const task = text.match(/^\[([ xX])\]\s+(.*)$/);
        if (task) text = `${task[1].toLowerCase() === 'x' ? '✓' : '☐'} ${task[2]}`;
        items.push({ text: cleanInline(text), level, ordered: /^\d/.test(match[2]) });
        index += 1;
      }
      blocks.push({ type: 'list', ordered, items });
      continue;
    }

    const paragraph = [line];
    index += 1;
    while (index < lines.length && lines[index].trim() && !isBlockStart(lines[index])) {
      paragraph.push(lines[index]);
      index += 1;
    }
    blocks.push({ type: 'paragraph', text: cleanInline(paragraph.join(' ')) });
  }

  return blocks;
}

export function extractMarkdownTables(markdown = '') {
  return parseMarkdownBlocks(markdown).filter((block) => block.type === 'table');
}

function docxRuns(paragraph) {
  return parseInline(paragraph).map((token) =>
    token.code
      ? { text: token.text, code: true }
      : {
          text: token.text,
          ...(token.bold ? { bold: true } : {}),
          ...(token.italics ? { italics: true } : {}),
        },
  );
}

export async function buildWikiDocx({
  title = 'Без названия',
  content = '',
  author = '',
  updatedAt = '',
  projectName = '',
}) {
  const {
    Document,
    Packer,
    Paragraph,
    TextRun,
    HeadingLevel,
    Table,
    TableRow,
    TableCell,
    WidthType,
    BorderStyle,
  } = await import('docx');

  const blocks = parseMarkdownBlocks(stripLeadingTitle(content, title));
  const children = [
    new Paragraph({
      text: title || 'Без названия',
      heading: HeadingLevel.TITLE,
    }),
  ];

  const meta = [
    author ? `Автор: ${author}` : '',
    updatedAt ? `Обновлено: ${updatedAt}` : '',
    projectName ? `Проект: ${projectName}` : '',
  ]
    .filter(Boolean)
    .join(' · ');
  if (meta) {
    children.push(
      new Paragraph({
        children: [new TextRun({ text: meta, size: 18, color: '666666' })],
        spacing: { after: 220 },
      }),
    );
  }

  const tableBorders = {
    top: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
    bottom: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
    left: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
    right: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
    insideHorizontal: { style: BorderStyle.SINGLE, size: 2, color: 'E2E8F0' },
    insideVertical: { style: BorderStyle.SINGLE, size: 2, color: 'E2E8F0' },
  };

  for (const block of blocks) {
    if (block.type === 'heading') {
      const levels = [
        HeadingLevel.HEADING_1,
        HeadingLevel.HEADING_2,
        HeadingLevel.HEADING_3,
        HeadingLevel.HEADING_4,
        HeadingLevel.HEADING_5,
        HeadingLevel.HEADING_6,
      ];
      children.push(
        new Paragraph({
          text: block.text,
          heading: levels[Math.min(5, Math.max(0, block.level - 1))],
        }),
      );
    } else if (block.type === 'paragraph') {
      children.push(
        new Paragraph({
          children: docxRuns(block.text).map(
            (run) =>
              new TextRun({
                text: run.text,
                bold: run.bold,
                italics: run.italics,
                font: run.code ? 'Courier New' : undefined,
              }),
          ),
          spacing: { after: 140 },
        }),
      );
    } else if (block.type === 'list') {
      block.items.forEach((item, itemIndex) => {
        const runs = docxRuns(item.text).map(
          (run) =>
            new TextRun({
              text: run.text,
              bold: run.bold,
              italics: run.italics,
              font: run.code ? 'Courier New' : undefined,
            }),
        );
        children.push(
          new Paragraph({
            children: block.ordered
              ? [new TextRun({ text: `${itemIndex + 1}. ` }), ...runs]
              : runs,
            ...(block.ordered
              ? { indent: { left: 360 + item.level * 360 } }
              : { bullet: { level: item.level } }),
          }),
        );
      });
    } else if (block.type === 'quote') {
      children.push(
        new Paragraph({
          children: [new TextRun({ text: block.text, italics: true, color: '475569' })],
          indent: { left: 360 },
          spacing: { before: 100, after: 160 },
        }),
      );
    } else if (block.type === 'code') {
      children.push(
        new Paragraph({
          children: [new TextRun({ text: block.text || ' ', font: 'Courier New', size: 20 })],
          shading: { fill: 'F1F5F9' },
          spacing: { before: 100, after: 180 },
        }),
      );
    } else if (block.type === 'hr') {
      children.push(
        new Paragraph({
          border: { bottom: { style: BorderStyle.SINGLE, size: 6, color: 'CBD5E1' } },
          spacing: { after: 180 },
        }),
      );
    } else if (block.type === 'table') {
      const rows = [
        new TableRow({
          tableHeader: true,
          children: block.headers.map(
            (cell) =>
              new TableCell({
                shading: { fill: 'EEF2FF' },
                children: [
                  new Paragraph({
                    children: [new TextRun({ text: cell, bold: true })],
                  }),
                ],
              }),
          ),
        }),
        ...block.rows.map(
          (row) =>
            new TableRow({
              children: block.headers.map(
                (_header, cellIndex) =>
                  new TableCell({
                    children: [new Paragraph({ text: row[cellIndex] || '' })],
                  }),
              ),
            }),
        ),
      ];
      children.push(
        new Table({
          rows,
          width: { size: 100, type: WidthType.PERCENTAGE },
          borders: tableBorders,
        }),
      );
      children.push(new Paragraph({ text: '', spacing: { after: 120 } }));
    }
  }

  if (children.length === 1) {
    children.push(new Paragraph({ text: 'Страница пуста.' }));
  }

  const document = new Document({
    creator: 'Мой Канбан',
    title,
    description: `Вики: ${title}`,
    sections: [
      {
        properties: {
          page: { margin: { top: 1000, right: 1000, bottom: 1000, left: 1000 } },
        },
        children,
      },
    ],
  });

  return Packer.toBlob(document);
}

function safeSheetName(value, used) {
  const base = String(value || 'Лист')
    .replace(/[\\/?*[\]:]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 31) || 'Лист';
  let name = base;
  let counter = 2;
  while (used.has(name)) {
    const suffix = ` (${counter})`;
    name = `${base.slice(0, 31 - suffix.length)}${suffix}`;
    counter += 1;
  }
  used.add(name);
  return name;
}

export async function buildWikiXlsx({
  title = 'Без названия',
  content = '',
  author = '',
  updatedAt = '',
  projectName = '',
}) {
  const module = await import('xlsx');
  const XLSX = module.default || module;
  const blocks = parseMarkdownBlocks(stripLeadingTitle(content, title));
  const workbook = XLSX.utils.book_new();
  const used = new Set();

  const pageRows = [
    ['Название', title || 'Без названия'],
    ['Автор', author || ''],
    ['Обновлено', updatedAt || ''],
    ['Проект', projectName || ''],
    [],
    ['Раздел', 'Текст'],
  ];
  blocks.forEach((block) => {
    if (block.type === 'heading') pageRows.push([`H${block.level}`, block.text]);
    else if (block.type === 'paragraph') pageRows.push(['Абзац', block.text]);
    else if (block.type === 'quote') pageRows.push([block.callout ? `Заметка: ${block.callout}` : 'Цитата', block.text]);
    else if (block.type === 'code') pageRows.push(['Код', block.text]);
    else if (block.type === 'list') {
      block.items.forEach((item) => pageRows.push([block.ordered ? 'Нумерованный список' : 'Список', item.text]));
    } else if (block.type === 'table') {
      pageRows.push(['Таблица', `Строк: ${block.rows.length}, колонок: ${block.headers.length}`]);
    }
  });
  const pageSheet = XLSX.utils.aoa_to_sheet(pageRows);
  pageSheet['!cols'] = [{ wch: 24 }, { wch: 90 }];
  XLSX.utils.book_append_sheet(workbook, pageSheet, safeSheetName('Страница', used));

  blocks
    .filter((block) => block.type === 'table')
    .forEach((table, tableIndex) => {
      const rows = [table.headers, ...table.rows];
      const sheet = XLSX.utils.aoa_to_sheet(rows);
      sheet['!cols'] = table.headers.map((header, columnIndex) => {
        const longest = rows.reduce(
          (max, row) => Math.max(max, String(row[columnIndex] || '').length),
          String(header).length,
        );
        return { wch: Math.min(42, Math.max(10, longest + 2)) };
      });
      const name = tableIndex === 0 ? 'Таблица' : `Таблица ${tableIndex + 1}`;
      XLSX.utils.book_append_sheet(workbook, sheet, safeSheetName(name, used));
    });

  const buffer = XLSX.write(workbook, { bookType: 'xlsx', type: 'array' });
  return new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
}
