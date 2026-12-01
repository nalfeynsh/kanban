import { useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, Copy, ExternalLink, KeyRound, X } from 'lucide-react';

export default function AdminPasswordResetModal({ isOpen, onClose, reset }) {
  const [copied, setCopied] = useState(false);
  if (!isOpen || !reset?.link) return null;

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(reset.link);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      // Буфер может быть недоступен — ссылку можно выделить вручную.
    }
  };

  return createPortal(
    <div className="modal-overlay z-[130]">
      <div className="modal-panel max-w-lg">
        <div className="flex items-start justify-between gap-3 border-b border-slate-300/50 px-5 py-4 dark:border-white/10">
          <div className="flex items-center gap-2">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-500/12 text-indigo-600 dark:text-indigo-300">
              <KeyRound size={18} />
            </span>
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">Ссылка для сброса пароля</h2>
              <p className="text-[0.68rem] text-slate-500 dark:text-slate-400">
                {reset.name ? `${reset.name} · ` : ''}{reset.email}
              </p>
            </div>
          </div>
          <button type="button" onClick={onClose} className="text-slate-400 hover:text-slate-600" aria-label="Закрыть">
            <X size={16} />
          </button>
        </div>

        <div className="space-y-3 px-5 py-4">
          <p className="text-xs leading-5 text-slate-600 dark:text-slate-300">
            Передайте ссылку сотруднику. Он откроет её, придумает новый пароль и сразу сможет войти.
            Ссылка одноразовая и действует ограниченное время.
          </p>
          <div className="rounded-xl border border-slate-300/60 bg-slate-50/80 p-2 dark:border-white/10 dark:bg-white/5">
            <p className="max-h-28 overflow-y-auto break-all font-mono text-[0.62rem] leading-4 text-slate-600 dark:text-slate-300">
              {reset.link}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={copyLink} className="glass-btn glass-btn-primary flex-1 !justify-center !py-2 !text-xs">
              {copied ? <Check size={14} /> : <Copy size={14} />}
              {copied ? 'Скопировано' : 'Копировать ссылку'}
            </button>
            <a
              href={reset.link}
              target="_blank"
              rel="noopener noreferrer"
              className="glass-btn !py-2 !text-xs"
            >
              <ExternalLink size={14} /> Открыть
            </a>
          </div>
          <p className="text-[0.62rem] text-slate-400 dark:text-slate-500">
            Если сотрудник не получил письмо — ссылку можно отправить вручную любым удобным способом.
          </p>
        </div>

        <div className="flex justify-end border-t border-slate-300/50 px-5 py-3 dark:border-white/10">
          <button type="button" onClick={onClose} className="glass-btn !px-4 !py-1.5 !text-xs">Закрыть</button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
