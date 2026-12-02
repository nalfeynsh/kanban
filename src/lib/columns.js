/**
 * Перестановка блоков доски: чистый helper, без побочных эффектов.
 * Возвращает новый массив с нормализованными position (1..N).
 */
export function moveColumn(columns, sourceId, targetId) {
  if (!Array.isArray(columns) || columns.length < 2 || sourceId === targetId) {
    return columns;
  }
  const sourceIndex = columns.findIndex((column) => column.id === sourceId);
  const targetIndex = columns.findIndex((column) => column.id === targetId);
  if (sourceIndex < 0 || targetIndex < 0) return columns;
  const next = [...columns];
  const [moved] = next.splice(sourceIndex, 1);
  next.splice(targetIndex, 0, moved);
  return next.map((column, index) => ({ ...column, position: index + 1 }));
}
