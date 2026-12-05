/**
 * Тесты чистых функций Вики: Markdown-рендер и diff.
 * Запуск: node tools/test-wiki.mjs
 */
import assert from 'node:assert/strict';
import {
  renderMarkdown,
  markdownToPlain,
  makeExcerpt,
  extractHeadings,
  diffLines,
  diffStats,
  wordCount,
  stripLeadingTitle,
} from '../src/features/wiki/markdown.js';
import {
  Y,
  createWikiDoc,
  applyLocalTextChange,
  replaceAllContent,
  contentOf,
  titleOf,
  encodeDoc,
} from '../src/features/wiki/yjs.js';
import {
  deriveImportTitle,
  ensureTitleHeading,
  normalizeImportedMarkdown,
  fileTitleFromName,
} from '../src/features/wiki/wikiImport.js';
import {
  attachmentToken,
  extractAttachmentIds,
  resolveAttachmentTokens,
} from '../src/features/wiki/wikiAttachments.js';
import {
  extractMarkdownTables,
  parseMarkdownBlocks,
} from '../src/features/wiki/wikiExport.js';

let passed = 0;
function test(name, fn) {
  try {
    fn();
    passed += 1;
    console.log(`ok ${name}`);
  } catch (error) {
    console.error(`FAIL ${name}`);
    throw error;
  }
}

test('экранирует HTML и script', () => {
  const html = renderMarkdown('<script>alert(1)</script>');
  assert.ok(!html.includes('<script>'));
  assert.ok(html.includes('&lt;script&gt;'));
});

test('не пропускает javascript: ссылки', () => {
  const html = renderMarkdown('[click](javascript:alert(1))');
  assert.ok(!html.includes('javascript:'));
  assert.ok(html.includes('click'));
});

test('заголовки и кириллические якоря', () => {
  const html = renderMarkdown('# Привет мир\n\n## Раздел 2\n\n## Раздел 2');
  assert.ok(html.includes('<h1 id="привет-мир">'));
  assert.ok(html.includes('<h2 id="раздел-2">'));
  assert.ok(html.includes('<h2 id="раздел-2-1">'));
  const headings = extractHeadings('# A\n\n```md\n# не заголовок\n```\n\n## B');
  assert.deepEqual(headings.map((item) => item.text), ['A', 'B']);
});

test('жирный, курсив, код, зачёркивание', () => {
  const html = renderMarkdown('**жирный** *курсив* `code` ~~старое~~ ==важное==');
  assert.ok(html.includes('<strong>жирный</strong>'));
  assert.ok(html.includes('<em>курсив</em>'));
  assert.ok(html.includes('<code>code</code>'));
  assert.ok(html.includes('<del>старое</del>'));
  assert.ok(html.includes('<mark>важное</mark>'));
});

test('внутренние ссылки', () => {
  const html = renderMarkdown('[[Проект|наш проект]] и [[page:123e4567-e89b-12d3-a456-426614174000]]', {
    pageTitles: new Set(['проект']),
    pageTitlesById: new Map([['123e4567-e89b-12d3-a456-426614174000', 'Техническое задание']]),
  });
  assert.ok(html.includes('data-wiki-title="Проект"'));
  assert.ok(html.includes('наш проект'));
  assert.ok(html.includes('data-wiki-page="123e4567-e89b-12d3-a456-426614174000"'));
  assert.ok(html.includes('Техническое задание'));
});

test('голые http-ссылки становятся кликабельными', () => {
  const html = renderMarkdown(
    'Полезные ссылки: СУТ ГИС ЦАП: https://cmp-on-atlas.layero.dev/registry/index.html#map.',
  );
  assert.ok(html.includes('href="https://cmp-on-atlas.layero.dev/registry/index.html#map"'));
  assert.ok(html.includes('target="_blank"'));
  assert.ok(html.includes('</a>.'));
});

test('таблицы и чек-листы', () => {
  const html = renderMarkdown(
    '| Роль | Ответ |\n| --- | --- |\n| Админ | Всё |\n\n- [x] готово\n- [ ] в работе',
  );
  assert.ok(html.includes('<table>'));
  assert.ok(html.includes('<th>Роль</th>'));
  assert.ok(html.includes('<td>Админ</td>'));
  assert.ok(html.includes('checked'));
  assert.ok(html.includes('wiki-task'));
});

test('callout и блок кода', () => {
  const html = renderMarkdown('> [!WARNING]\n> Не удаляйте базу\n\n```js\nconst a = 1;\n```');
  assert.ok(html.includes('wiki-callout-warning'));
  assert.ok(html.includes('Не удаляйте базу'));
  assert.ok(html.includes('language-js'));
  assert.ok(html.includes('const a = 1;'));
});

test('вложенные списки', () => {
  const html = renderMarkdown('- один\n  - вложенный\n- два');
  assert.ok(html.includes('<ul><li>один<ul><li>вложенный</li></ul></li><li>два</li></ul>'));
});

test('plain text и excerpt', () => {
  const plain = markdownToPlain('# Заголовок\n\n**Жирный** текст и [[Ссылка|подпись]].\n\n- пункт');
  assert.ok(plain.includes('Заголовок'));
  assert.ok(plain.includes('подпись'));
  assert.ok(!plain.includes('**'));
  assert.ok(!plain.includes('undefined'));
  const excerpt = makeExcerpt('слово '.repeat(100), 60);
  assert.ok(excerpt.length <= 61);
  assert.ok(excerpt.endsWith('…'));
  assert.equal(wordCount('одно два три'), 3);
});

test('diff: добавление, удаление, замена', () => {
  const entries = diffLines('a\nb\nc', 'a\nB\nc\nd');
  assert.deepEqual(diffStats(entries), { added: 2, removed: 1 });
  const text = entries.map((entry) => `${entry.type}:${entry.text}`).join('|');
  assert.ok(text.includes('same:a'));
  assert.ok(text.includes('del:b'));
  assert.ok(text.includes('add:B'));
  assert.ok(text.includes('add:d'));
});

test('diff: пустые строки и полная замена', () => {
  assert.deepEqual(diffLines('', '').map((entry) => entry.type), []);
  const entries = diffLines('a', '');
  assert.deepEqual(entries.map((entry) => entry.type), ['del']);
  assert.deepEqual(diffLines('', 'b').map((entry) => entry.type), ['add']);
});

// Сверяем Myers с эталонной LCS на случайных данных.
function lcsLength(a, b) {
  const dp = Array.from({ length: a.length + 1 }, () => new Uint16Array(b.length + 1));
  for (let i = 1; i <= a.length; i += 1) {
    for (let j = 1; j <= b.length; j += 1) {
      dp[i][j] = a[i - 1] === b[j - 1] ? dp[i - 1][j - 1] + 1 : Math.max(dp[i - 1][j], dp[i][j - 1]);
    }
  }
  return dp[a.length][b.length];
}

test('diff: случайные последовательности сходятся по LCS', () => {
  let seed = 42;
  const random = () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };
  for (let round = 0; round < 120; round += 1) {
    const lengthA = Math.floor(random() * 9);
    const lengthB = Math.floor(random() * 9);
    const a = Array.from({ length: lengthA }, () => 'abcd'[Math.floor(random() * 4)]);
    const b = Array.from({ length: lengthB }, () => 'abcd'[Math.floor(random() * 4)]);
    const entries = diffLines(a.join('\n'), b.join('\n'));
    const same = entries.filter((entry) => entry.type === 'same').length;
    assert.equal(same, lcsLength(a, b), `round ${round}: ${a.join('')} -> ${b.join('')}`);
    // Проверяем, что из diff восстанавливаются обе стороны.
    const restoredA = entries.filter((entry) => entry.type !== 'add').map((entry) => entry.text);
    const restoredB = entries.filter((entry) => entry.type !== 'del').map((entry) => entry.text);
    assert.deepEqual(restoredA, a);
    assert.deepEqual(restoredB, b);
  }
});

test('Yjs: одинаковый seed не дублирует текст', () => {
  const doc1 = createWikiDoc({ content: 'Привет, мир', title: 'Страница' });
  const doc2 = createWikiDoc({ content: 'Привет, мир', title: 'Страница' });
  const update1 = Y.encodeStateAsUpdate(doc1);
  const update2 = Y.encodeStateAsUpdate(doc2);
  Y.applyUpdate(doc1, update2);
  Y.applyUpdate(doc2, update1);
  assert.equal(contentOf(doc1), 'Привет, мир');
  assert.equal(contentOf(doc2), 'Привет, мир');
  assert.equal(titleOf(doc1), 'Страница');
});

test('Yjs: параллельные правки сходятся', () => {
  const doc1 = createWikiDoc({ content: 'start', title: 'T' });
  const doc2 = createWikiDoc({ content: 'start', title: 'T' });
  applyLocalTextChange(doc1, doc1.getText('content'), 'start', 'start + one');
  applyLocalTextChange(doc2, doc2.getText('content'), 'start', 'two + start');
  const update1 = Y.encodeStateAsUpdate(doc1);
  const update2 = Y.encodeStateAsUpdate(doc2);
  Y.applyUpdate(doc1, update2);
  Y.applyUpdate(doc2, update1);
  assert.equal(contentOf(doc1), contentOf(doc2));
  assert.ok(contentOf(doc1).includes('one'));
  assert.ok(contentOf(doc1).includes('two'));
});

test('Yjs: восстановление состояния из base64', () => {
  const doc1 = createWikiDoc({ content: 'версия 1', title: 'Заголовок' });
  applyLocalTextChange(doc1, doc1.getText('content'), 'версия 1', 'версия 1 и 2');
  const state = encodeDoc(doc1);
  const doc2 = createWikiDoc({ content: '', title: '', state });
  assert.equal(contentOf(doc2), 'версия 1 и 2');
  assert.equal(titleOf(doc2), 'Заголовок');
});

test('Yjs: полная замена сходится у двух участников', () => {
  const doc1 = createWikiDoc({ content: 'старое', title: 'T' });
  const doc2 = createWikiDoc({ content: 'старое', title: 'T' });
  replaceAllContent(doc1, 'восстановленное', 'T');
  Y.applyUpdate(doc2, Y.encodeStateAsUpdate(doc1));
  Y.applyUpdate(doc1, Y.encodeStateAsUpdate(doc2));
  assert.equal(contentOf(doc1), 'восстановленное');
  assert.equal(contentOf(doc2), 'восстановленное');
});

test('заголовок страницы не дублируется в контенте', () => {
  assert.equal(stripLeadingTitle('# Регламент\n\nТекст', 'Регламент'), 'Текст');
  assert.equal(stripLeadingTitle('## Раздел\n\nТекст', 'Регламент'), '## Раздел\n\nТекст');
  assert.equal(stripLeadingTitle('# Другой\n\nТекст', 'Регламент'), '# Другой\n\nТекст');
});

test('импорт: заголовок и Markdown', () => {
  assert.equal(fileTitleFromName('reglament_relizov.docx'), 'reglament relizov');
  assert.equal(deriveImportTitle('file.md', '# Регламент\n\nТекст'), 'Регламент');
  assert.equal(deriveImportTitle('ТЗ_на_вики.md', 'Просто текст'), 'ТЗ на вики');
  assert.equal(
    ensureTitleHeading('# Старое\n\nТекст', 'Новое'),
    '# Новое\n\nТекст',
  );
  assert.equal(
    ensureTitleHeading('Текст без заголовка', 'Новая страница'),
    '# Новая страница\n\nТекст без заголовка',
  );
  assert.equal(normalizeImportedMarkdown('\uFEFFa\r\n\r\n\r\nb  \n'), 'a\n\nb');
});

test('вложения: токены и signed URL', () => {
  const id = '123e4567-e89b-42d3-a456-426614174000';
  const markdown = `![Схема](${attachmentToken(id)}) и [файл](${attachmentToken(id)})`;
  assert.deepEqual([...extractAttachmentIds(markdown)], [id]);
  const resolved = resolveAttachmentTokens(
    markdown,
    new Map([[id, 'https://example.test/signed?token=1']]),
  );
  assert.ok(resolved.includes('https://example.test/signed?token=1'));
  assert.ok(!resolved.includes('attachment:'));
  assert.equal(
    resolveAttachmentTokens(markdown, new Map()),
    markdown,
    'без URL токен должен остаться стабильным',
  );
});

test('экспорт: блоки Markdown и таблицы', () => {
  const markdown = '# Заголовок\n\nАбзац с **жирным** и [ссылкой](https://example.com).\n\n- один\n- два\n\n| Роль | Ответственность |\n| --- | --- |\n| QA | Проверяет |\n| PM | Планирует |\n\n```js\nconsole.log(1);\n```';
  const blocks = parseMarkdownBlocks(markdown);
  assert.equal(blocks[0].type, 'heading');
  assert.equal(blocks[0].text, 'Заголовок');
  assert.equal(blocks.find((block) => block.type === 'list').items.length, 2);
  const table = extractMarkdownTables(markdown)[0];
  assert.deepEqual(table.headers, ['Роль', 'Ответственность']);
  assert.deepEqual(table.rows[0], ['QA', 'Проверяет']);
  assert.equal(blocks.find((block) => block.type === 'code').text, 'console.log(1);');
});

console.log(`\n${passed} tests passed`);