import { useState } from 'react';
import { RotateCcw, Trash2 } from 'lucide-react';
import { WikiModal } from './WikiDialogs';

export default function WikiTrashModal({ pages = [], loading = false, busyId = '', error = '', canEdit = true, onRestore, onPurge, onClose }) {
  const [confirmPurge, setConfirmPurge] = useState(null);

  return (
    <WikiModal
      title="Корзина вики"
      subtitle="Удалённые страницы можно восстановить. Окончательное удаление необратимо."
      onClose={onClose}
      wide
    >
      {error && <p className="wiki-error">{error}</p>}
      {loading ? (
        <p className="wiki-hint">Загружаем корзину…</p>
      ) : pages.length === 0 ? (
        <div className="wiki-empty-small">
          <Trash2 size={24} />
          <p>Корзина пуста</p>
        </div>
      ) : (
        <div className="wiki-trash-list">
          {pages.map((page) => (
            <div key={page.id} className="wiki-trash-row">
              <div className="min-w-0 flex-1">
                <p className="wiki-trash-title">{page.title || 'Без названия'}</p>
                <p className="wiki-trash-meta">
                  Удалена {new Date(page.deleted_at).toLocaleString('ru-RU')} · версия {page.version}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-1.5">
                {!canEdit && <span className="wiki-hint">Только чтение</span>}
                {canEdit && (
                  <button
                    type="button"
                    className="glass-btn !px-2 !py-1 !text-[0.7rem]"
                    onClick={() => onRestore?.(page)}
                    disabled={busyId === page.id}
                  >
                    <RotateCcw size={13} /> Восстановить
                  </button>
                )}
                {canEdit && (confirmPurge === page.id ? (
                  <button
                    type="button"
                    className="glass-btn glass-btn-danger !px-2 !py-1 !text-[0.7rem]"
                    onClick={() => {
                      setConfirmPurge(null);
                      onPurge?.(page);
                    }}
                    disabled={busyId === page.id}
                  >
                    Точно удалить
                  </button>
                ) : (
                  <button
                    type="button"
                    className="wiki-icon-btn wiki-icon-danger"
                    onClick={() => setConfirmPurge(page.id)}
                    title="Удалить навсегда"
                    aria-label="Удалить навсегда"
                    disabled={busyId === page.id}
                  >
                    <Trash2 size={14} />
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </WikiModal>
  );
}
