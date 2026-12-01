import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Columns3,
  Loader2,
  Plus,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import {
  DEFAULT_PROJECT_PRESET,
  PROJECT_MODULE_OPTIONS,
  PROJECT_PRESETS,
  PROJECT_TASK_OPTIONS,
  presetByKey,
} from '../lib/projectPresets';
import { createProjectFull } from '../lib/projects';

const MAX_COLUMNS = 8;

export default function ProjectCreateWizard({ onClose, onCreated }) {
  const initial = presetByKey(DEFAULT_PROJECT_PRESET);
  const [step, setStep] = useState(1);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [presetKey, setPresetKey] = useState(DEFAULT_PROJECT_PRESET);
  const [columns, setColumns] = useState(initial.columns.map((title) => ({ title })));
  const [modules, setModules] = useState({ ...initial.modules });
  const [tasks, setTasks] = useState({ ...initial.tasks });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const selectedPreset = presetKey === 'custom' ? null : presetByKey(presetKey);
  const settings = useMemo(() => ({
    ...modules,
    ...tasks,
    story_points_enabled: Boolean(tasks.task_sprint_enabled),
  }), [modules, tasks]);

  useEffect(() => {
    const onKeyDown = (event) => {
      if (event.key === 'Escape' && !saving) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose, saving]);

  const applyPreset = (key) => {
    const preset = presetByKey(key);
    setPresetKey(key);
    setColumns(preset.columns.map((title) => ({ title })));
    setModules({ ...preset.modules });
    setTasks({ ...preset.tasks });
  };

  const updateColumn = (index, value) => {
    setPresetKey('custom');
    setColumns((prev) => prev.map((column, itemIndex) => (
      itemIndex === index ? { title: value } : column
    )));
  };

  const addColumn = () => {
    if (columns.length >= MAX_COLUMNS) return;
    setPresetKey('custom');
    setColumns((prev) => [...prev.slice(0, -1), { title: '' }, prev[prev.length - 1]]);
  };

  const removeColumn = (index) => {
    if (index === columns.length - 1 || columns.length <= 2) return;
    setPresetKey('custom');
    setColumns((prev) => prev.filter((_, itemIndex) => itemIndex !== index));
  };

  const create = async () => {
    const cleanName = name.trim();
    const cleanColumns = columns
      .map((column) => ({ ...column, title: column.title.trim() }))
      .filter((column) => column.title);
    if (!cleanName) {
      setError('Укажите название проекта.');
      setStep(1);
      return;
    }
    if (cleanColumns.length < 2) {
      setError('Оставьте хотя бы два блока доски.');
      setStep(2);
      return;
    }
    if (!cleanColumns.some((column) => /^(готово|done|выполнено)$/i.test(column.title))) {
      setError('Последний блок должен называться «Готово» — по нему работают завершение задач и аналитика.');
      setStep(2);
      return;
    }
    setSaving(true);
    setError('');
    const { projectId, error: createError } = await createProjectFull({
      name: cleanName,
      description: description.trim(),
      columns: cleanColumns,
      settings,
    });
    if (createError || !projectId) {
      setSaving(false);
      setError(createError?.message || 'Не удалось создать проект.');
      return;
    }
    onCreated?.(projectId);
  };

  return (
    <div className="fixed inset-0 z-[110] flex items-center justify-center bg-slate-950/35 p-3 backdrop-blur-sm">
      <div className="glass-panel scrollbar-slim max-h-[94vh] w-full max-w-3xl overflow-y-auto rounded-3xl p-5 shadow-2xl sm:p-6">
        <div className="flex items-start justify-between gap-3">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-indigo-500/10 px-2.5 py-1 text-[0.62rem] font-bold uppercase tracking-[0.14em] text-indigo-600 dark:text-indigo-300">
              <Sparkles size={12} /> Новый проект
            </span>
            <h2 className="mt-2 text-xl font-bold text-slate-900 dark:text-white">
              {step === 1 ? 'Создайте свою доску' : 'Настройте пространство'}
            </h2>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              {step === 1
                ? 'Название и готовый набор функций. Всё можно изменить позже.'
                : 'Участников можно добавить после создания — начните с себя.'}
            </p>
          </div>
          <button type="button" onClick={onClose} className="glass-btn !p-2" aria-label="Закрыть">
            <X size={16} />
          </button>
        </div>

        <div className="mt-4 flex items-center gap-2 text-[0.62rem] font-semibold">
          <span className={`rounded-full px-2 py-1 ${step === 1 ? 'bg-indigo-500 text-white' : 'bg-slate-500/10 text-slate-500 dark:text-slate-400'}`}>
            1. Основное
          </span>
          <span className="h-px flex-1 bg-slate-300/60 dark:bg-white/10" />
          <span className={`rounded-full px-2 py-1 ${step === 2 ? 'bg-indigo-500 text-white' : 'bg-slate-500/10 text-slate-500 dark:text-slate-400'}`}>
            2. Функции и блоки
          </span>
        </div>

        {error && (
          <p className="mt-3 rounded-xl border border-rose-300/60 bg-rose-500/10 px-3 py-2 text-xs text-rose-700 dark:border-rose-300/20 dark:text-rose-200">
            {error}
          </p>
        )}

        {step === 1 ? (
          <div className="mt-5 space-y-4">
            <label className="block">
              <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">Название проекта *</span>
              <input
                value={name}
                onChange={(event) => setName(event.target.value)}
                autoFocus
                className="glass-input mt-1"
                placeholder="Например: Запуск нового продукта"
                maxLength={120}
              />
            </label>
            <label className="block">
              <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">Коротко о проекте</span>
              <textarea
                value={description}
                onChange={(event) => setDescription(event.target.value)}
                className="glass-input mt-1 min-h-20 resize-y"
                placeholder="Что хотите сделать и зачем"
                maxLength={500}
              />
            </label>

            <div>
              <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">Стартовый набор</p>
              <div className="mt-2 grid gap-2 sm:grid-cols-3">
                {PROJECT_PRESETS.map((preset) => {
                  const active = presetKey === preset.key;
                  return (
                    <button
                      key={preset.key}
                      type="button"
                      onClick={() => applyPreset(preset.key)}
                      className={`rounded-2xl border p-3 text-left transition ${
                        active
                          ? 'border-indigo-400/80 bg-indigo-500/10 shadow-sm'
                          : 'border-slate-300/60 bg-white/45 hover:border-indigo-300/70 dark:border-white/10 dark:bg-white/5'
                      }`}
                    >
                      <span className="flex items-center justify-between gap-2">
                        <span className="text-[0.62rem] font-bold uppercase tracking-wide text-indigo-500 dark:text-indigo-300">
                          {preset.kicker}
                        </span>
                        {active && <Check size={14} className="text-indigo-500" />}
                      </span>
                      <span className="mt-1 block text-sm font-bold text-slate-900 dark:text-white">{preset.name}</span>
                      <span className="mt-1 block text-[0.68rem] leading-4 text-slate-500 dark:text-slate-400">
                        {preset.description}
                      </span>
                      <span className="mt-2 flex flex-wrap gap-1">
                        {preset.included.slice(0, 3).map((item) => (
                          <span key={item} className="rounded-md bg-slate-500/10 px-1.5 py-0.5 text-[0.58rem] text-slate-500 dark:text-slate-400">
                            {item}
                          </span>
                        ))}
                      </span>
                    </button>
                  );
                })}
              </div>
              <button
                type="button"
                onClick={() => setPresetKey('custom')}
                className={`mt-2 text-[0.68rem] font-semibold ${presetKey === 'custom' ? 'text-indigo-600 dark:text-indigo-300' : 'text-slate-500 hover:text-indigo-600 dark:text-slate-400 dark:hover:text-indigo-300'}`}
              >
                Хочу настроить функции вручную →
              </button>
            </div>
          </div>
        ) : (
          <div className="mt-5 space-y-5">
            <div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                    <Columns3 size={13} className="mr-1 inline" /> Блоки доски
                  </p>
                  <p className="mt-0.5 text-[0.65rem] text-slate-500 dark:text-slate-400">
                    Названия можно изменить позже. «Готово» остаётся финальным блоком.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={addColumn}
                  disabled={columns.length >= MAX_COLUMNS}
                  className="glass-btn !px-2.5 !py-1.5 !text-[0.68rem] disabled:opacity-40"
                >
                  <Plus size={13} /> Добавить блок
                </button>
              </div>
              <div className="mt-2 space-y-1.5">
                {columns.map((column, index) => {
                  const last = index === columns.length - 1;
                  return (
                    <div key={index} className="flex items-center gap-2">
                      <span className="w-5 text-center text-[0.62rem] text-slate-400">{index + 1}</span>
                      <input
                        value={column.title}
                        onChange={(event) => updateColumn(index, event.target.value)}
                        disabled={last}
                        className="glass-input !py-1.5 !text-xs disabled:opacity-75"
                        placeholder="Название блока"
                        maxLength={40}
                      />
                      <button
                        type="button"
                        onClick={() => removeColumn(index)}
                        disabled={last || columns.length <= 2}
                        className="rounded-lg p-1.5 text-slate-400 transition hover:bg-rose-500/10 hover:text-rose-500 disabled:pointer-events-none disabled:opacity-25"
                        title={last ? 'Финальный блок нельзя удалить' : 'Удалить блок'}
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>

            <div>
              <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">Модули проекта</p>
              <div className="mt-2 grid gap-1.5 sm:grid-cols-2">
                {PROJECT_MODULE_OPTIONS.map((item) => (
                  <label key={item.key} className="flex cursor-pointer items-start gap-2 rounded-xl border border-slate-300/50 bg-white/45 px-2.5 py-2 text-xs dark:border-white/10 dark:bg-white/5">
                    <input
                      type="checkbox"
                      checked={modules[item.key] === true}
                      onChange={(event) => {
                        setPresetKey('custom');
                        setModules((prev) => ({ ...prev, [item.key]: event.target.checked }));
                      }}
                      className="mt-0.5 h-3.5 w-3.5 accent-indigo-500"
                    />
                    <span>
                      <span className="block font-semibold text-slate-700 dark:text-slate-200">{item.label}</span>
                      <span className="block text-[0.62rem] text-slate-500 dark:text-slate-400">{item.hint}</span>
                    </span>
                  </label>
                ))}
              </div>
            </div>

            <div>
              <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">Функции задач</p>
              <div className="mt-2 grid gap-1.5 sm:grid-cols-2">
                {PROJECT_TASK_OPTIONS.map((item) => (
                  <label key={item.key} className="flex cursor-pointer items-start gap-2 rounded-xl border border-slate-300/50 bg-white/45 px-2.5 py-2 text-xs dark:border-white/10 dark:bg-white/5">
                    <input
                      type="checkbox"
                      checked={tasks[item.key] === true}
                      onChange={(event) => {
                        setPresetKey('custom');
                        setTasks((prev) => ({ ...prev, [item.key]: event.target.checked }));
                      }}
                      className="mt-0.5 h-3.5 w-3.5 accent-indigo-500"
                    />
                    <span>
                      <span className="block font-semibold text-slate-700 dark:text-slate-200">{item.label}</span>
                      <span className="block text-[0.62rem] text-slate-500 dark:text-slate-400">{item.hint}</span>
                    </span>
                  </label>
                ))}
              </div>
            </div>

            {selectedPreset && (
              <div className="rounded-xl bg-indigo-500/[0.07] px-3 py-2 text-[0.65rem] text-slate-600 dark:text-slate-300">
                <b>{selectedPreset.name}:</b> {selectedPreset.included.join(' · ')}
              </div>
            )}
            <p className="text-[0.65rem] text-slate-400 dark:text-slate-500">
              Участников и их роли можно добавить после создания в «Проекты → Участники».
            </p>
          </div>
        )}

        <div className="mt-6 flex items-center justify-between gap-2 border-t border-slate-300/50 pt-4 dark:border-white/10">
          <button
            type="button"
            onClick={() => (step === 1 ? onClose() : setStep(1))}
            className="glass-btn !px-3 !py-2 !text-xs"
            disabled={saving}
          >
            <ArrowLeft size={14} /> {step === 1 ? 'Отмена' : 'Назад'}
          </button>
          {step === 1 ? (
            <button
              type="button"
              onClick={() => {
                if (!name.trim()) {
                  setError('Укажите название проекта.');
                  return;
                }
                setError('');
                setStep(2);
              }}
              className="glass-btn glass-btn-primary !px-3 !py-2 !text-xs"
            >
              Далее <ArrowRight size={14} />
            </button>
          ) : (
            <button
              type="button"
              onClick={create}
              disabled={saving}
              className="glass-btn glass-btn-primary !px-4 !py-2 !text-xs"
            >
              {saving ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />}
              {saving ? 'Создаём…' : 'Создать и открыть доску'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
