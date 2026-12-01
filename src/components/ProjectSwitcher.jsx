import { ChevronDown, FolderKanban } from 'lucide-react';

export default function ProjectSwitcher({ project, onClick, variant = 'header' }) {
  const bar = variant === 'bar';
  return (
    <button
      type="button"
      onClick={onClick}
      className={`glass-btn min-w-0 shrink-0 !border-indigo-400/40 !bg-indigo-500/[0.08] shadow-sm ${
        bar
          ? 'h-[42px] w-auto max-w-[22rem] !justify-start !px-3.5 !py-2'
          : 'max-w-[15rem] !px-2.5 !py-1.5'
      }`}
      title="Проекты: выбрать или создать"
    >
      <FolderKanban size={15} className="shrink-0 text-indigo-500 dark:text-indigo-300" />
      <span className={`${bar ? '' : 'hidden sm:inline'} max-w-[7.5rem] truncate text-xs font-semibold`}>
        {bar ? 'Проект:' : 'Проекты'}
      </span>
      {project?.name && (
        <span className={`${bar ? 'max-w-[13rem]' : 'hidden max-w-[8rem] 2xl:inline'} truncate text-[0.68rem] text-slate-500 dark:text-slate-400`}>
          {bar ? project.name : `· ${project.name}`}
        </span>
      )}
      <ChevronDown size={12} className="shrink-0 text-slate-400" />
    </button>
  );
}
