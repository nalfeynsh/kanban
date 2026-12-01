import { useState } from 'react';
import { Check, KeyRound, Loader2, ShieldAlert } from 'lucide-react';
import { supabase } from '../supabaseClient';

export default function ResetPasswordPage() {
  const [password, setPassword] = useState('');
  const [repeat, setRepeat] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (busy) return;
    if (password.length < 8) {
      setError('Пароль должен содержать минимум 8 символов.');
      return;
    }
    if (password !== repeat) {
      setError('Пароли не совпадают.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const { data, error: sessionError } = await supabase.auth.getSession();
      if (sessionError || !data.session) {
        setError('Ссылка восстановления недействительна или уже истекла. Попросите администратора создать новую.');
        return;
      }
      const { error: updateError } = await supabase.auth.updateUser({ password });
      if (updateError) {
        setError(updateError.message || 'Не удалось изменить пароль.');
        return;
      }
      setDone(true);
      await supabase.auth.signOut().catch(() => {});
      window.history.replaceState({}, document.title, '/');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="app-bg flex min-h-screen items-center justify-center px-4 py-10">
      <div className="glass-panel w-full max-w-md rounded-3xl border border-white/40 p-6 dark:border-white/10">
        <div className="mb-5 text-center">
          <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-500/15 text-indigo-600 dark:text-indigo-300">
            {done ? <Check size={24} /> : <KeyRound size={24} />}
          </span>
          <h1 className="mt-3 text-xl font-bold text-slate-900 dark:text-white">
            {done ? 'Пароль изменён' : 'Новый пароль'}
          </h1>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {done
              ? 'Теперь можно войти с новым паролем.'
              : 'Придумайте пароль для входа в «Мой Канбан».'}
          </p>
        </div>

        {done ? (
          <button
            type="button"
            onClick={() => window.location.assign('/')}
            className="glass-btn glass-btn-primary w-full !justify-center !py-2.5 !text-sm"
          >
            Перейти ко входу
          </button>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-3">
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
              Новый пароль
              <input
                type="password"
                autoComplete="new-password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                className="glass-input mt-1"
                placeholder="Минимум 8 символов"
              />
            </label>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
              Повторите пароль
              <input
                type="password"
                autoComplete="new-password"
                value={repeat}
                onChange={(event) => setRepeat(event.target.value)}
                className="glass-input mt-1"
                placeholder="Ещё раз"
              />
            </label>
            {error && (
              <p className="flex items-start gap-1.5 rounded-xl border border-rose-400/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-700 dark:text-rose-300">
                <ShieldAlert size={14} className="mt-0.5 shrink-0" />
                {error}
              </p>
            )}
            <button
              type="submit"
              disabled={busy}
              className="glass-btn glass-btn-primary w-full !justify-center !py-2.5 !text-sm"
            >
              {busy ? <Loader2 size={15} className="animate-spin" /> : <KeyRound size={15} />}
              {busy ? 'Сохраняем…' : 'Сохранить новый пароль'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
