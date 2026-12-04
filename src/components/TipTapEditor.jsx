import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useEditor, EditorContent } from '@tiptap/react';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
import StarterKit from '@tiptap/starter-kit';
import Underline from '@tiptap/extension-underline';
import Link from '@tiptap/extension-link';
import Placeholder from '@tiptap/extension-placeholder';
import {
  Bold,
  Italic,
  Underline as UnderlineIcon,
  Strikethrough,
  List,
  ListOrdered,
  Heading1,
  Heading2,
  Undo,
  Redo,
  Link as LinkIcon,
  SpellCheck2,
  X,
  Plus,
} from 'lucide-react';
import {
  checkSpelling,
  normalizeSpellWord,
  readSpellDictionary,
  writeSpellDictionary,
} from '../lib/spellcheck';

const SPELLCHECK_KEY = new PluginKey('spellcheck-decorations');

function buildPlainText(doc) {
  const chars = [];
  let needsSeparator = false;
  doc.descendants((node, pos) => {
    if (node.isText) {
      if (needsSeparator && chars.length > 0) {
        chars.push({ char: '\n', pos: null });
        needsSeparator = false;
      }
      for (let i = 0; i < node.text.length; i += 1) {
        chars.push({ char: node.text[i], pos: pos + i });
      }
    } else if (node.isBlock) {
      needsSeparator = true;
    }
  });
  return { text: chars.map((item) => item.char).join(''), chars };
}

function buildDecorations(doc, matches, chars) {
  return matches
    .map((match) => {
      const start = chars[match.offset];
      const end = chars[match.offset + Math.max(0, match.length - 1)];
      if (!start?.pos || !end?.pos) return null;
      return Decoration.inline(start.pos, end.pos + 1, {
        class: 'spellcheck-issue',
        title: match.message,
      });
    })
    .filter(Boolean);
}


function safeEditorView(editor) {
  try {
    return editor?.view || null;
  } catch {
    return null;
  }
}

const AUTOCAP_KEY = new PluginKey('auto-capitalize');

function buildAutocapPlugin() {
  const sentencePunctuation = /[.!?…]/;
  const letterPattern = /[A-Za-zА-Яа-яЁё]/;
  const openingPunctuation = /[«"„'([{]/;

  return new Plugin({
    key: AUTOCAP_KEY,
    appendTransaction(transactions, _oldState, newState) {
      if (!transactions.some((transaction) => transaction.docChanged)) return null;

      const replacements = [];
      newState.doc.descendants((node, pos) => {
        if (!node.isTextblock) return;
        let sentenceStart = true;
        let afterSentencePunctuation = false;

        node.descendants((child, childPos) => {
          if (child.type.name === 'hardBreak') {
            sentenceStart = true;
            afterSentencePunctuation = false;
            return;
          }
          if (!child.isText) return;
          const start = pos + 1 + childPos;
          const text = child.text || '';

          for (let index = 0; index < text.length; index += 1) {
            const char = text[index];

            if (sentenceStart) {
              if (letterPattern.test(char)) {
                const upper = char.toLocaleUpperCase('ru-RU');
                if (upper !== char) {
                  replacements.push({ from: start + index, marks: child.marks });
                }
                sentenceStart = false;
                afterSentencePunctuation = false;
                continue;
              }
              if (/\s/.test(char) || openingPunctuation.test(char)) continue;
              sentenceStart = false;
              continue;
            }

            if (afterSentencePunctuation) {
              if (/\s/.test(char)) {
                sentenceStart = true;
                afterSentencePunctuation = false;
                continue;
              }
              afterSentencePunctuation = false;
            }

            if (sentencePunctuation.test(char)) afterSentencePunctuation = true;
          }
        });
      });

      if (replacements.length === 0) return null;
      let tr = newState.tr;
      for (const replacement of replacements) {
        tr = tr.replaceWith(
          replacement.from,
          replacement.from + 1,
          newState.schema.text(
            newState.doc.textBetween(replacement.from, replacement.from + 1).toLocaleUpperCase('ru-RU'),
            replacement.marks,
          ),
        );
      }
      return tr;
    },
  });
}
export default forwardRef(function TipTapEditor({ content, onChange, userId }, ref) {
  const [issues, setIssues] = useState([]);
  const [checking, setChecking] = useState(false);
  const [menu, setMenu] = useState(null);
  const [dictionaryWords, setDictionaryWords] = useState(() => readSpellDictionary(userId));
  const [dictionaryOpen, setDictionaryOpen] = useState(false);
  const [dictionaryDraft, setDictionaryDraft] = useState('');
  const issuesRef = useRef([]);
  const checkTimerRef = useRef(null);
  const mountedRef = useRef(true);

  const editor = useEditor({
    extensions: [
      StarterKit.configure({ link: false, underline: false }),
      Underline,
      Link.configure({ openOnClick: false, autolink: true }),
      Placeholder.configure({ placeholder: 'Добавьте детали к задаче…' }),
    ],
    content: content || '',
    onUpdate: ({ editor: instance }) => {
      onChange(instance.getHTML());
    },
    editorProps: {
      attributes: {
        class: 'ProseMirror focus:outline-none',
        spellcheck: 'false',
        lang: 'ru',
      },
    },
  });

  const runCheck = useCallback(async () => {
    if (!editor || editor.isDestroyed) return;
    const initialView = safeEditorView(editor);
    if (!initialView) return;
    const { text, chars } = buildPlainText(editor.state.doc);
    if (text.trim().length < 3) {
      issuesRef.current = [];
      setIssues([]);
      initialView.dispatch(editor.state.tr.setMeta(SPELLCHECK_KEY, { decorations: [] }));
      return;
    }
    setChecking(true);
    try {
      const dictionary = new Set(readSpellDictionary(userId));
      const matches = (await checkSpelling(text)).filter((match) => {
        const word = normalizeSpellWord(text.slice(match.offset, match.offset + match.length));
        return !word || !dictionary.has(word);
      });
      if (!mountedRef.current || editor.isDestroyed) return;
      const view = safeEditorView(editor);
      if (!view) return;
      const current = buildPlainText(editor.state.doc).text;
      if (current !== text) return;
      const normalized = matches.map((match) => {
        const start = chars[match.offset];
        const end = chars[match.offset + Math.max(0, match.length - 1)];
        return {
          ...match,
          word: normalizeSpellWord(text.slice(match.offset, match.offset + match.length)),
          from: start?.pos ?? null,
          to: end?.pos != null ? end.pos + 1 : null,
        };
      }).filter((match) => match.from != null && match.to != null && match.to > match.from);
      issuesRef.current = normalized;
      setIssues(normalized);
      const decorations = buildDecorations(editor.state.doc, matches, chars);
      view.dispatch(editor.state.tr.setMeta(SPELLCHECK_KEY, { decorations }));
    } catch {
      // Проверка не должна мешать редактированию.
    } finally {
      if (mountedRef.current) setChecking(false);
    }
  }, [editor, userId]);

  useEffect(() => {
    if (!editor) return undefined;
    const plugin = new Plugin({
      key: SPELLCHECK_KEY,
      state: {
        init: () => DecorationSet.empty,
        apply(tr, previous) {
          const meta = tr.getMeta(SPELLCHECK_KEY);
          if (meta) return DecorationSet.create(tr.doc, meta.decorations || []);
          if (tr.docChanged) return previous.map(tr.mapping, tr.doc);
          return previous;
        },
      },
      props: {
        decorations(state) {
          return SPELLCHECK_KEY.getState(state) || DecorationSet.empty;
        },
      },
    });
    editor.registerPlugin(plugin);
    editor.registerPlugin(buildAutocapPlugin());
    const onUpdate = ({ transaction }) => {
      if (transaction?.getMeta(SPELLCHECK_KEY)) return;
      setMenu(null);
      clearTimeout(checkTimerRef.current);
      checkTimerRef.current = setTimeout(runCheck, 1000);
    };
    editor.on('update', onUpdate);
    const timer = setTimeout(runCheck, 600);
    return () => {
      clearTimeout(timer);
      clearTimeout(checkTimerRef.current);
      editor.off('update', onUpdate);
      editor.unregisterPlugin(SPELLCHECK_KEY);
      editor.unregisterPlugin(AUTOCAP_KEY);
    };
  }, [editor, runCheck]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    if (!editor) return undefined;
    const view = safeEditorView(editor);
    if (!view) return undefined;
    const dom = view.dom;
    const handleContextMenu = (event) => {
      const info = view.posAtCoords({ left: event.clientX, top: event.clientY });
      if (!info) return;
      const issue = issuesRef.current.find((item) => info.pos >= item.from && info.pos <= item.to);
      if (!issue) {
        setMenu(null);
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      setMenu({ x: event.clientX, y: event.clientY, issue });
    };
    const close = () => setMenu(null);
    const handleIssueClick = (event) => {
      const info = view.posAtCoords({ left: event.clientX, top: event.clientY });
      if (!info) return;
      const issue = issuesRef.current.find((item) => info.pos >= item.from && info.pos <= item.to);
      if (!issue) return;
      event.stopPropagation();
      setMenu({ x: event.clientX, y: event.clientY, issue });
    };
    dom.addEventListener('contextmenu', handleContextMenu);
    dom.addEventListener('click', handleIssueClick);
    window.addEventListener('click', close);
    window.addEventListener('scroll', close, true);
    return () => {
      dom.removeEventListener('contextmenu', handleContextMenu);
      dom.removeEventListener('click', handleIssueClick);
      window.removeEventListener('click', close);
      window.removeEventListener('scroll', close, true);
    };
  }, [editor]);

  const applyReplacement = (value) => {
    if (!editor || !menu?.issue) return;
    editor.chain().focus().insertContentAt({ from: menu.issue.from, to: menu.issue.to }, value).run();
    setMenu(null);
    setIssues([]);
  };

  const insertPunctuation = (value) => {
    if (!editor || !menu?.issue) return;
    editor.chain().focus().insertContentAt(menu.issue.to, value).run();
    setMenu(null);
    setIssues([]);
  };

  const addToDictionary = (word) => {
    const normalized = normalizeSpellWord(word);
    if (!normalized || /\s/.test(normalized)) return;
    const next = writeSpellDictionary(userId, [...dictionaryWords, normalized]);
    setDictionaryWords(next);
    setDictionaryDraft('');
    setMenu(null);
    setIssues([]);
    void runCheck();
  };

  const removeFromDictionary = (word) => {
    const next = writeSpellDictionary(
      userId,
      dictionaryWords.filter((item) => item !== word),
    );
    setDictionaryWords(next);
    void runCheck();
  };

  useEffect(() => {
    if (editor && content !== editor.getHTML()) {
      editor.commands.setContent(content || '', false);
    }
  }, [content, editor]);

  useImperativeHandle(
    ref,
    () => ({
      focus: () => {
        if (!editor) return;
        // editor.commands.focus() в некоторых сборках не ставит фокус на DOM —
        // фокусируем contenteditable напрямую и ставим курсор в конец.
        const view = safeEditorView(editor);
        if (!view) return;
        view.dom.focus();
        const end = editor.state.doc.content.size;
        editor.commands.setTextSelection(end);
      },
    }),
    [editor],
  );

  if (!editor) return null;

  const menuReplacements = (menu?.issue?.replacements || [])
    .map((value) => String(value || '').trim())
    .filter(Boolean);
  const menuWide = menuReplacements.length > 8;
  const menuHeightEstimate = 210 + Math.ceil(menuReplacements.length / (menuWide ? 2 : 1)) * 32;
  const menuPlaceAbove = Boolean(menu) && menu.y + menuHeightEstimate > window.innerHeight - 8;

  const btnClass = (isActive) =>
    `rounded-lg p-1.5 transition-colors ${
      isActive
        ? 'bg-indigo-500/20 text-indigo-700 dark:text-indigo-300'
        : 'text-slate-600 hover:bg-white/70 dark:text-slate-300 dark:hover:bg-white/10'
    }`;

  const divider = <span className="mx-0.5 h-5 w-px self-center bg-white/50 dark:bg-white/15" />;

  return (
    <div className="flex flex-col">
      <div className="tiptap-toolbar flex flex-wrap items-center gap-0.5 border-b border-slate-300/60 bg-white/70 px-2 py-1.5 backdrop-blur dark:border-white/10 dark:bg-white/5">
        <button type="button" onClick={() => editor.chain().focus().toggleBold().run()} className={btnClass(editor.isActive('bold'))} title="Жирный">
          <Bold size={15} />
        </button>
        <button type="button" onClick={() => editor.chain().focus().toggleItalic().run()} className={btnClass(editor.isActive('italic'))} title="Курсив">
          <Italic size={15} />
        </button>
        <button type="button" onClick={() => editor.chain().focus().toggleUnderline().run()} className={btnClass(editor.isActive('underline'))} title="Подчёркнутый">
          <UnderlineIcon size={15} />
        </button>
        <button type="button" onClick={() => editor.chain().focus().toggleStrike().run()} className={btnClass(editor.isActive('strike'))} title="Зачёркнутый">
          <Strikethrough size={15} />
        </button>

        {divider}

        <button type="button" onClick={() => editor.chain().focus().toggleHeading({ level: 1 }).run()} className={btnClass(editor.isActive('heading', { level: 1 }))} title="Заголовок 1">
          <Heading1 size={15} />
        </button>
        <button type="button" onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()} className={btnClass(editor.isActive('heading', { level: 2 }))} title="Заголовок 2">
          <Heading2 size={15} />
        </button>

        {divider}

        <button type="button" onClick={() => editor.chain().focus().toggleBulletList().run()} className={btnClass(editor.isActive('bulletList'))} title="Список">
          <List size={15} />
        </button>
        <button type="button" onClick={() => editor.chain().focus().toggleOrderedList().run()} className={btnClass(editor.isActive('orderedList'))} title="Нумерованный список">
          <ListOrdered size={15} />
        </button>

        {divider}

        <button
          type="button"
          onClick={() => {
            const url = window.prompt('Введите URL ссылки:', 'https://');
            if (url) editor.chain().focus().extendMarkRange('link').setLink({ href: url }).run();
          }}
          className={btnClass(editor.isActive('link'))}
          title="Вставить ссылку"
        >
          <LinkIcon size={15} />
        </button>

        <div className="flex-1" />

        <button type="button" onClick={() => editor.chain().focus().undo().run()} className={btnClass(false)} disabled={!editor.can().undo()} title="Отменить">
          <Undo size={15} />
        </button>
        <button type="button" onClick={() => editor.chain().focus().redo().run()} className={btnClass(false)} disabled={!editor.can().redo()} title="Повторить">
          <Redo size={15} />
        </button>
      </div>

      <EditorContent editor={editor} />

      <div className="flex min-h-4 items-center gap-1 px-1 pt-1 text-[0.58rem] text-slate-400 dark:text-slate-500">
        {checking ? (
          <>
            <SpellCheck2 size={10} className="animate-pulse" /> Проверка текста…
          </>
        ) : issues.length > 0 ? (
          <>
            <SpellCheck2 size={10} /> Найдено замечаний: {issues.length}. Кликните по подчёркнутому слову для замены.
          </>
        ) : (
          <>
            <SpellCheck2 size={10} /> Орфография проверяется автоматически
          </>
        )}
        <button
          type="button"
          onClick={() => setDictionaryOpen((value) => !value)}
          className="ml-auto rounded-md px-1.5 py-0.5 text-[0.58rem] font-semibold text-slate-500 transition hover:bg-white/70 hover:text-indigo-600 dark:text-slate-400 dark:hover:bg-white/10 dark:hover:text-indigo-300"
          title="Словарь слов, которые проверка не считает ошибками"
        >
          Словарь ({dictionaryWords.length})
        </button>
      </div>

      {dictionaryOpen && (
        <div className="mt-1 rounded-xl border border-slate-300/60 bg-white/75 p-2 shadow-sm dark:border-white/10 dark:bg-white/5">
          <div className="mb-1.5 flex items-center justify-between">
            <p className="text-[0.6rem] font-semibold tracking-[0.08em] text-slate-500 uppercase dark:text-slate-400">
              Мой словарь
            </p>
            {dictionaryWords.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  const next = writeSpellDictionary(userId, []);
                  setDictionaryWords(next);
                  void runCheck();
                }}
                className="text-[0.58rem] text-slate-400 hover:text-rose-500"
              >
                Очистить
              </button>
            )}
          </div>
          <form
            className="mb-2 flex items-center gap-1"
            onSubmit={(event) => {
              event.preventDefault();
              addToDictionary(dictionaryDraft);
            }}
          >
            <input
              value={dictionaryDraft}
              onChange={(event) => setDictionaryDraft(event.target.value)}
              placeholder="Добавить слово вручную"
              aria-label="Добавить слово в словарь"
              className="glass-input min-w-0 flex-1 !px-2 !py-1 !text-[0.68rem]"
            />
            <button
              type="submit"
              disabled={!dictionaryDraft.trim()}
              className="rounded-lg bg-indigo-500/10 p-1.5 text-indigo-700 transition hover:bg-indigo-500/20 disabled:opacity-40 dark:text-indigo-200"
              title="Добавить слово"
            >
              <Plus size={13} />
            </button>
          </form>
          <p className="mb-1.5 text-[0.58rem] leading-snug text-slate-400 dark:text-slate-500">
            Если у слова нет кнопки в проверке, добавьте его здесь — оно сохранится только у вас.
          </p>
          {dictionaryWords.length === 0 ? (
            <p className="text-[0.62rem] text-slate-500 dark:text-slate-400">
              Добавляйте слова из карточки проверки или вручную.
            </p>
          ) : (
            <div className="flex max-h-28 flex-wrap gap-1 overflow-y-auto">
              {dictionaryWords.map((word) => (
                <button
                  key={word}
                  type="button"
                  onClick={() => removeFromDictionary(word)}
                  className="inline-flex items-center gap-1 rounded-full border border-slate-300/70 bg-white/60 px-2 py-0.5 text-[0.62rem] text-slate-700 hover:border-rose-300 hover:text-rose-600 dark:border-white/10 dark:bg-white/5 dark:text-slate-200"
                  title="Убрать из словаря"
                >
                  {word} <X size={9} />
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {menu && createPortal(
        <div
          className="glass-panel fixed z-[100] rounded-2xl p-1.5 shadow-2xl"
          style={{
            left: Math.max(8, Math.min(menu.x, window.innerWidth - (menuWide ? 544 : 352))),
            width: menuWide ? 'min(34rem, calc(100vw - 1rem))' : 'min(22rem, calc(100vw - 1rem))',
            ...(menuPlaceAbove
              ? { bottom: Math.max(8, window.innerHeight - menu.y + 8) }
              : { top: Math.max(8, menu.y) }),
          }}
          onMouseDown={(event) => event.stopPropagation()}
          onClick={(event) => event.stopPropagation()}
        >
          <div className="flex items-start gap-2 px-2 py-1.5">
            <SpellCheck2 size={14} className="mt-0.5 shrink-0 text-rose-500" />
            <div className="min-w-0 flex-1">
              <p className="text-[0.68rem] font-semibold text-slate-800 dark:text-slate-100">
                {menu.issue.shortMessage || 'Возможная ошибка'}
              </p>
              <p className="mt-0.5 text-[0.6rem] leading-snug text-slate-500 dark:text-slate-400">
                {menu.issue.message}
              </p>
            </div>
            <button type="button" onClick={() => setMenu(null)} className="text-slate-400 hover:text-slate-600">
              <X size={13} />
            </button>
          </div>
          <div className="border-t border-slate-300/50 pt-1.5 dark:border-white/10">
            <div className="flex items-center justify-between px-2 pb-1">
              <span className="text-[0.58rem] font-semibold tracking-[0.08em] text-slate-400 uppercase">
                Варианты замены
              </span>
              {menuReplacements.length > 0 && (
                <span className="text-[0.58rem] text-slate-400">{menuReplacements.length}</span>
              )}
            </div>
            {menuReplacements.length > 0 ? (
              <div className={menuWide ? 'grid grid-cols-2 gap-1' : ''}>
                {menuReplacements.map((value) => (
                  <button
                    key={value}
                    type="button"
                    onClick={() => applyReplacement(value)}
                    className="flex min-w-0 w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-[0.72rem] font-medium text-slate-700 transition hover:bg-white/70 dark:text-slate-100 dark:hover:bg-white/10"
                  >
                    <span className="text-emerald-500">→</span>
                    <span className="min-w-0 break-words">{value}</span>
                  </button>
                ))}
              </div>
            ) : (
              <p className="px-2.5 py-1.5 text-[0.62rem] text-slate-500 dark:text-slate-400">
                Готовых вариантов нет — можно вставить знак ниже или исправить вручную.
              </p>
            )}
          </div>
          {menu.issue.word && !/\s/.test(menu.issue.word) && !dictionaryWords.includes(menu.issue.word) && (
            <div className="border-t border-slate-300/50 px-1.5 py-1.5 dark:border-white/10">
              <button
                type="button"
                onClick={() => addToDictionary(menu.issue.word)}
                className="w-full rounded-lg bg-indigo-500/10 px-2.5 py-2 text-left text-[0.68rem] font-semibold text-indigo-700 transition hover:bg-indigo-500/20 dark:text-indigo-200"
              >
                ＋ Добавить «{menu.issue.word}» в словарь
              </button>
            </div>
          )}
          <div className="border-t border-slate-300/50 px-2 py-1.5 dark:border-white/10">
            <p className="mb-1 text-[0.58rem] font-semibold tracking-[0.08em] text-slate-400 uppercase">
              Вставить знак
            </p>
            <div className="flex flex-wrap gap-1">
              {[', ', '; ', ': ', ' — '].map((value) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => insertPunctuation(value)}
                  className="rounded-md border border-slate-300/70 px-2 py-1 font-mono text-[0.68rem] text-slate-700 transition hover:bg-white/70 dark:border-white/15 dark:text-slate-200 dark:hover:bg-white/10"
                  title={`Вставить «${value.trim()}»`}
                >
                  {value.trim()}
                </button>
              ))}
            </div>
          </div>
        </div>,
        document.body,
      )}
    </div>
  );
});