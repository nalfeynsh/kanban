import { useMemo } from 'react';
import { renderMarkdown, stripLeadingTitle } from './markdown';

export default function WikiPreview({
  content = '',
  title = '',
  pages = [],
  onOpenPage,
  onCreateLinked,
  onSelection,
  previewRef,
  className = '',
}) {
  const html = useMemo(() => {
    const pageTitles = new Set(
      pages
        .filter((page) => page.status !== 'archived')
        .map((page) => String(page.title || '').toLowerCase()),
    );
    const pageTitlesById = new Map(pages.map((page) => [page.id, page.title]));
    return renderMarkdown(stripLeadingTitle(content, title), { pageTitles, pageTitlesById });
  }, [content, title, pages]);

  const handleClick = (event) => {
    const anchor = event.target.closest?.('a');
    if (!anchor) return;
    const pageId = anchor.dataset?.wikiPage;
    const title = anchor.dataset?.wikiTitle;
    if (pageId) {
      event.preventDefault();
      onOpenPage?.(pageId);
      return;
    }
    if (title) {
      event.preventDefault();
      const target = pages.find(
        (page) => String(page.title || '').toLowerCase() === String(title).toLowerCase(),
      );
      if (target) onOpenPage?.(target.id);
      else onCreateLinked?.(title);
      return;
    }
    const href = anchor.getAttribute('href');
    if (href?.startsWith('#') && href.length > 1) {
      const id = decodeURIComponent(href.slice(1));
      const target = previewRef?.current?.querySelector(
        `#${window.CSS?.escape ? window.CSS.escape(id) : id}`,
      );
      if (target) {
        event.preventDefault();
        target.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    }
  };

  const handleMouseUp = () => {
    if (!onSelection) return;
    const selection = window.getSelection();
    const text = selection?.toString().trim() || '';
    if (!text || text.length < 3 || !selection.rangeCount) {
      onSelection(null);
      return;
    }
    const range = selection.getRangeAt(0);
    const root = previewRef?.current;
    if (!root || !root.contains(range.startContainer)) {
      onSelection(null);
      return;
    }
    const quote = text.slice(0, 600);
    let before;
    let after;
    try {
      const beforeRange = document.createRange();
      beforeRange.selectNodeContents(root);
      beforeRange.setEnd(range.startContainer, range.startOffset);
      before = beforeRange.toString();
      const afterRange = document.createRange();
      afterRange.setStart(range.endContainer, range.endOffset);
      afterRange.selectNodeContents(root);
      after = afterRange.toString();
    } catch {
      before = '';
      after = '';
    }
    const occurrence = before.split(quote).length;
    onSelection({
      text: quote,
      prefix: before.slice(-40),
      suffix: after.slice(0, 40),
      occurrence,
    });
  };

  return (
    <div
      ref={previewRef}
      className={`wiki-preview ${className}`}
      onClick={handleClick}
      onMouseUp={handleMouseUp}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}
