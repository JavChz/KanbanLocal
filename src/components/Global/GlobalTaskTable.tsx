import React, { memo, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowDown, ArrowUp, ArrowUpDown, Circle, Clock, ExternalLink } from 'lucide-react';
import type { Task, Project } from '../../types/kanban';
import { getColorStyles, resolveProjectColorVar } from '../../utils/colors';
import { getDeadlineState, stripMarkdown } from '../../utils/markdown';
import { getTagVisualStyle } from '../../utils/tags';
import { StatusBadge } from '../ui/StatusBadge';
import { PriorityBadge } from '../ui/PriorityBadge';

export type GlobalSortField = 'project' | 'priority' | 'deadline' | 'status';
export type SortDirection = 'asc' | 'desc';

interface SortableHeaderProps {
  field: GlobalSortField;
  label: string;
  activeField: GlobalSortField | null;
  direction: SortDirection;
  onSortChange: (field: GlobalSortField) => void;
  sortHint: string;
}

const SortableHeader: React.FC<SortableHeaderProps> = memo(({
  field,
  label,
  activeField,
  direction,
  onSortChange,
  sortHint,
}) => {
  const isActive = activeField === field;
  const ariaSort = isActive ? (direction === 'asc' ? 'ascending' : 'descending') : 'none';

  return (
    <th className="px-5 py-3 text-left" aria-sort={ariaSort}>
      <button
        type="button"
        onClick={() => onSortChange(field)}
        title={`${sortHint}: ${label}`}
        className={`group/sort inline-flex items-center gap-1.5 uppercase tracking-wider font-semibold cursor-pointer rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40 transition-colors ${
          isActive
            ? 'text-slate-900 dark:text-slate-100'
            : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-slate-100'
        }`}
      >
        <span>{label}</span>
        {isActive ? (
          direction === 'asc' ? (
            <ArrowUp size={12} className="text-blue-600 dark:text-blue-400 shrink-0" />
          ) : (
            <ArrowDown size={12} className="text-blue-600 dark:text-blue-400 shrink-0" />
          )
        ) : (
          <ArrowUpDown
            size={12}
            className="opacity-40 group-hover/sort:opacity-90 transition-opacity shrink-0"
          />
        )}
      </button>
    </th>
  );
});

interface GlobalTaskRowProps {
  task: Task;
  projectName?: string;
  projectColor?: string;
  tagColorMap?: ReadonlyMap<string, string>;
  selectedTagSet: ReadonlySet<string>;
  onTaskClick: (task: Task) => void;
  onOpenInProject: (projectId: string, taskId: string) => void;
  onTagClick?: (tagName: string) => void;
}

const GlobalTaskRow: React.FC<GlobalTaskRowProps> = memo(({
  task,
  projectName,
  projectColor,
  tagColorMap,
  selectedTagSet,
  onTaskClick,
  onOpenInProject,
  onTagClick,
}) => {
  const { t } = useTranslation();
  const colorStyles = projectColor
    ? getColorStyles(projectColor)
    : { text: 'text-slate-400', bg: 'bg-slate-400' };
  const projectColorVar = resolveProjectColorVar(projectColor);
  const cleanPreview = stripMarkdown(task.description);
  const tags = task.tags ?? [];
  const visibleTags = tags.slice(0, 3);
  const extraTags = Math.max(0, tags.length - 3);
  const hasCustomTagColors = Boolean(tagColorMap && tagColorMap.size > 0);
  const hasSelectedTags = selectedTagSet.size > 0;
  const deadlineState = getDeadlineState(
    task.deadline,
    task.status === 'DONE' || task.archived === true
  );
  const deadlineClasses =
    deadlineState === 'overdue'
      ? 'bg-rose-500/12 text-rose-700 dark:text-rose-300 border border-rose-500/25'
      : deadlineState === 'today'
      ? 'bg-amber-500/12 text-amber-700 dark:text-amber-300 border border-amber-500/25'
      : deadlineState === 'soon'
      ? 'bg-amber-500/8 text-amber-700 dark:text-amber-300'
      : 'bg-slate-100 dark:bg-slate-800/80 text-slate-600 dark:text-slate-300';

  return (
    <tr
      onClick={() => onTaskClick(task)}
      className="group hover:bg-slate-900/[0.025] dark:hover:bg-white/[0.03] cursor-pointer transition-colors duration-150"
      style={
        projectColorVar
          ? ({ '--project-color': projectColorVar } as React.CSSProperties)
          : undefined
      }
    >
      <td className="px-5 py-3.5 min-w-0">
        <div className="font-medium text-slate-900 dark:text-slate-100 text-sm truncate group-hover:text-[var(--project-color,var(--color-blue-600))] transition-colors">
          {task.title}
        </div>
        {cleanPreview && (
          <div className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
            {cleanPreview}
          </div>
        )}
        {visibleTags.length > 0 && (
          <div className="flex items-center gap-1 flex-wrap mt-1.5">
            {visibleTags.map((tag) => {
              const lowerTag = hasCustomTagColors || hasSelectedTags ? tag.toLowerCase() : '';
              const visual = getTagVisualStyle(
                hasCustomTagColors ? tagColorMap!.get(lowerTag) : undefined
              );
              const isActiveTag = hasSelectedTags && selectedTagSet.has(lowerTag);
              return (
                <button
                  key={tag}
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onTagClick?.(tag);
                  }}
                  className={`px-1.5 py-0.5 rounded-md text-3xs font-medium border truncate max-w-[120px] cursor-pointer transition-opacity ${
                    visual.badge
                  } ${
                    isActiveTag
                      ? 'ring-1 ring-blue-500/60'
                      : 'hover:opacity-85'
                  }`}
                  title={tag}
                >
                  #{tag}
                </button>
              );
            })}
            {extraTags > 0 && (
              <span className="px-1.5 py-0.5 rounded-md text-3xs font-mono font-medium bg-slate-100 dark:bg-slate-800/80 text-slate-500 dark:text-slate-400 tabular-nums">
                +{extraTags}
              </span>
            )}
          </div>
        )}
      </td>

      <td className="px-5 py-3.5 text-xs font-medium text-slate-600 dark:text-slate-300">
        {projectName ? (
          <div className="flex items-center gap-1.5">
            <Circle size={6} className={`fill-current ${colorStyles.text} shrink-0`} />
            <span className="truncate max-w-[140px]">{projectName}</span>
          </div>
        ) : (
          <span className="italic text-slate-400">{t('none')}</span>
        )}
      </td>

      <td className="px-5 py-3.5">
        {task.priority && task.priority !== 'none' ? (
          <PriorityBadge priority={task.priority} />
        ) : (
          <span className="text-2xs text-slate-400">—</span>
        )}
      </td>

      <td className="px-5 py-3.5">
        {task.deadline ? (
          <span
            className={`inline-flex items-center gap-1 text-2xs font-semibold font-mono tabular-nums whitespace-nowrap px-2 py-0.5 rounded-md ${deadlineClasses}`}
          >
            <Clock size={11} className="shrink-0 opacity-80" />
            <span>{task.deadline}</span>
          </span>
        ) : (
          <span className="text-2xs text-slate-400">—</span>
        )}
      </td>

      <td className="px-5 py-3.5">
        <StatusBadge status={task.status} archived={task.archived} />
      </td>

      <td className="px-5 py-3.5 text-right" onClick={(e) => e.stopPropagation()}>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onOpenInProject(task.projectId, task.id);
          }}
          className="opacity-0 group-hover:opacity-100 focus-visible:opacity-100 [@media(hover:none)]:opacity-75 text-slate-400 hover:text-[var(--project-color,var(--color-blue-600))] transition-opacity duration-150 p-1.5 rounded-lg hover:bg-slate-200/60 dark:hover:bg-slate-800/60 cursor-pointer inline-flex items-center justify-center"
          title={t('open_in_project')}
          aria-label={t('open_in_project')}
        >
          <ExternalLink size={13} />
        </button>
      </td>
    </tr>
  );
});

interface GlobalTaskTableProps {
  tasks: Task[];
  projects: Project[];
  sortField: GlobalSortField | null;
  sortDirection: SortDirection;
  onSortChange: (field: GlobalSortField) => void;
  onTaskClick: (task: Task) => void;
  onOpenInProject: (projectId: string, taskId: string) => void;
  tagColorMap?: ReadonlyMap<string, string>;
  selectedTags?: string[];
  onTagClick?: (tagName: string) => void;
}

const EMPTY_STRING_ARRAY: string[] = [];

export const GlobalTaskTable: React.FC<GlobalTaskTableProps> = memo(({
  tasks,
  projects,
  sortField,
  sortDirection,
  onSortChange,
  onTaskClick,
  onOpenInProject,
  tagColorMap,
  selectedTags = EMPTY_STRING_ARRAY,
  onTagClick,
}) => {
  const { t } = useTranslation();
  const sortHint = t('sort_by', 'Sort by');

  const projectById = useMemo(() => {
    const map = new Map<string, { name: string; color: string }>();
    for (const project of projects) {
      map.set(project.id, { name: project.name, color: project.color });
    }
    return map;
  }, [projects]);

  const selectedTagSet = useMemo(
    () => new Set(selectedTags.map((tag) => tag.toLowerCase())),
    [selectedTags]
  );

  return (
    <div className="glass-panel rounded-xl overflow-hidden">
      <div className="overflow-x-auto">
        <table className="table-fixed w-full min-w-[820px] border-collapse">
          <colgroup>
            <col className="w-auto" />
            <col className="w-[165px]" />
            <col className="w-[130px]" />
            <col className="w-[135px]" />
            <col className="w-[120px]" />
            <col className="w-12" />
          </colgroup>
          <thead>
            <tr className="bg-slate-100/70 dark:bg-slate-900/50 text-2xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-300 border-b border-slate-200/80 dark:border-white/8 select-none">
              <th className="px-5 py-3 text-left">{t('task_title')}</th>
              <SortableHeader
                field="project"
                label={t('project')}
                activeField={sortField}
                direction={sortDirection}
                onSortChange={onSortChange}
                sortHint={sortHint}
              />
              <SortableHeader
                field="priority"
                label={t('priority', 'Priority')}
                activeField={sortField}
                direction={sortDirection}
                onSortChange={onSortChange}
                sortHint={sortHint}
              />
              <SortableHeader
                field="deadline"
                label={t('deadline', 'Deadline')}
                activeField={sortField}
                direction={sortDirection}
                onSortChange={onSortChange}
                sortHint={sortHint}
              />
              <SortableHeader
                field="status"
                label={t('status')}
                activeField={sortField}
                direction={sortDirection}
                onSortChange={onSortChange}
                sortHint={sortHint}
              />
              <th className="px-5 py-3 text-right"></th>
            </tr>
          </thead>
          {tasks.length > 0 && (
            <tbody className="divide-y divide-slate-200/70 dark:divide-white/6">
              {tasks.map((task) => {
                const proj = projectById.get(task.projectId);
                return (
                  <GlobalTaskRow
                    key={task.id}
                    task={task}
                    projectName={proj?.name}
                    projectColor={proj?.color}
                    tagColorMap={tagColorMap}
                    selectedTagSet={selectedTagSet}
                    onTaskClick={onTaskClick}
                    onOpenInProject={onOpenInProject}
                    onTagClick={onTagClick}
                  />
                );
              })}
            </tbody>
          )}
        </table>
      </div>
      {tasks.length === 0 && (
        <div className="p-12 text-center text-sm text-slate-500 dark:text-slate-400">
          {t('no_tasks_search')}
        </div>
      )}
    </div>
  );
});
