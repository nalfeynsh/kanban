import { useMemo } from 'react';
import { diffLines, diffStats } from './markdown';

function collapse(entries, context = 3) {
  const keep = new Set();
  entries.forEach((entry, index) => {
    if (entry.type === 'same') return;
    for (let offset = -context; offset <= context; offset += 1) {
      const target = index + offset;
      if (target >= 0 && target < entries.length) keep.add(target);
    }
  });

  const rows = [];
  let gap = 0;
  entries.forEach((entry, index) => {
    if (keep.has(index)) {
      if (gap > 0) {
        rows.push({ type: 'gap', count: gap });
        gap = 0;
      }
      rows.push(entry);
    } else {
      gap += 1;
    }
  });
  if (gap > 0) rows.push({ type: 'gap', count: gap });
  return rows;
}

export default function WikiDiff({
  oldText = '',
  newText = '',
  oldLabel = 'Версия',
  newLabel = 'Текущая',
  collapsed = true,
  emptyLabel = 'Версии совпадают',
}) {
  const entries = useMemo(() => diffLines(oldText, newText), [oldText, newText]);
  const stats = useMemo(() => diffStats(entries), [entries]);
  const rows = useMemo(
    () => (collapsed ? collapse(entries) : entries),
    [entries, collapsed],
  );

  const changed = stats.added + stats.removed > 0;

  return (
    <div className="wiki-diff">
      <div className="wiki-diff-head">
        <div className="wiki-diff-labels">
          <span className="wiki-diff-label is-old">{oldLabel}</span>
          <span className="wiki-diff-arrow">→</span>
          <span className="wiki-diff-label is-new">{newLabel}</span>
        </div>
        <div className="wiki-diff-stats">
          <span className="wiki-diff-added">+{stats.added}</span>
          <span className="wiki-diff-removed">−{stats.removed}</span>
        </div>
      </div>

      {!changed ? (
        <div className="wiki-diff-empty">{emptyLabel}</div>
      ) : (
        <div className="wiki-diff-body scrollbar-slim">
          {rows.map((row, index) => {
            if (row.type === 'gap') {
              return (
                <div key={`gap-${index}`} className="wiki-diff-gap">
                  … {row.count} {row.count === 1 ? 'строка' : 'строк'} без изменений
                </div>
              );
            }
            return (
              <div key={`${row.type}-${index}`} className={`wiki-diff-row is-${row.type}`}>
                <span className="wiki-diff-no">{row.oldLine ?? ''}</span>
                <span className="wiki-diff-no">{row.newLine ?? ''}</span>
                <span className="wiki-diff-sign">
                  {row.type === 'add' ? '+' : row.type === 'del' ? '−' : ' '}
                </span>
                <span className="wiki-diff-text">{row.text || ' '}</span>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
