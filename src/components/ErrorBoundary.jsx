import { Component } from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';

export default class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error, info) {
    console.error('UI error:', error, info?.componentStack);
  }

  render() {
    if (!this.state.error) return this.props.children;
    const offline = typeof navigator !== 'undefined' && navigator.onLine === false;
    return (
      <div className="flex min-h-[60vh] items-center justify-center px-4">
        <div className="glass-panel w-full max-w-lg rounded-3xl p-6 text-center">
          <AlertTriangle size={30} className="mx-auto text-amber-500" />
          <h2 className="mt-3 text-lg font-bold text-slate-900 dark:text-white">
            {offline ? 'Нет подключения к интернету' : 'Что-то пошло не так'}
          </h2>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            {offline
              ? 'Страница загружена из кэша, но её части не удалось получить с сервера. Проверьте сеть и повторите попытку.'
              : 'Раздел не загрузился. Данные не потеряны — обновите страницу или вернитесь на доску.'}
          </p>
          <p className="mt-2 rounded-lg bg-slate-500/10 px-2 py-1 text-[0.65rem] text-slate-500 dark:text-slate-400">
            {String(this.state.error?.message || this.state.error).slice(0, 220)}
          </p>
          <div className="mt-4 flex flex-wrap justify-center gap-2">
            <button type="button" onClick={() => window.location.reload()} className="glass-btn glass-btn-primary !px-3 !py-2 !text-xs">
              <RefreshCw size={14} /> Обновить
            </button>
            {this.props.onReset && (
              <button type="button" onClick={() => { this.setState({ error: null }); this.props.onReset?.(); }} className="glass-btn !px-3 !py-2 !text-xs">
                Вернуться на доску
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }
}
