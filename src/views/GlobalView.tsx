import React, { useMemo, useState, useCallback, useDeferredValue } from 'react';
import { useNavigate } from 'react-router-dom';
import { Tag, X } from 'lucide-react';
import { useKanbanStore } from '../store/useKanbanStore';
import { useTagManagerStore } from '../store/useTagManagerStore';
import type { Task, TaskPriority } from '../types/kanban';
import { TaskModal } from '../components/Board/TaskModal';
import { GlobalFilterToolbar, type TagMatchMode } from '../components/Global/GlobalFilterToolbar';
import {
  GlobalTaskTable,
  type GlobalSortField,
  type SortDirection,
} from '../components/Global/GlobalTaskTable';
import { GlobalProjectColumns } from '../components/Global/GlobalProjectColumns';
import { getPriorityFromFlags } from '../utils/priority';
import {
  buildTagColorMap,
  getAllTagSummaries,
  getTagVisualStyle,
  normalizeTagName,
} from '../utils/tags';
import { useTranslation } from 'react-i18next';

interface SortState {
  field: GlobalSortField | null;
  direction: SortDirection;
}

const STORAGE_SORT_KEY = 'global_list_sort';

const PRIORITY_SORT_RANK: Record<TaskPriority, number> = {
  urgent_important: 1,
  not_urgent_important: 2,
  urgent_not_important: 3,
  not_urgent_not_important: 4,
  none: 5,
};

function getEffectivePriority(task: Task): TaskPriority {
  if (task.priority) return task.priority;
  return getPriorityFromFlags(task.isUrgent, task.isImportant);
}

function getStatusRank(task: Task): number {
  if (task.archived) return 4;
  if (task.status === 'TODO') return 1;
  if (task.status === 'IN_PROGRESS') return 2;
  if (task.status === 'DONE') return 3;
  return 5;
}

function loadInitialSort(): SortState {
  try {
    const raw = localStorage.getItem(STORAGE_SORT_KEY);
    if (!raw) return { field: null, direction: 'asc' };
    const parsed = JSON.parse(raw);
    const validField =
      parsed?.field === 'project' ||
      parsed?.field === 'priority' ||
      parsed?.field === 'deadline' ||
      parsed?.field === 'status'
        ? parsed.field
        : null;
    const validDirection: SortDirection = parsed?.direction === 'desc' ? 'desc' : 'asc';
    return { field: validField, direction: validField ? validDirection : 'asc' };
  } catch {
    return { field: null, direction: 'asc' };
  }
}

export const GlobalView: React.FC = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const tasks = useKanbanStore((s) => s.tasks);
  const projects = useKanbanStore((s) => s.projects);
  const managedTags = useKanbanStore((s) => s.tags);

  const [viewMode, setViewMode] = useState<'list' | 'projects'>(() => {
    const saved = localStorage.getItem('global_view_mode');
    return saved === 'projects' || saved === 'list' ? saved : 'list';
  });

  const handleSetViewMode = useCallback((mode: 'list' | 'projects') => {
    setViewMode(mode);
    localStorage.setItem('global_view_mode', mode);
  }, []);

  const [search, setSearch] = useState('');
  const deferredSearch = useDeferredValue(search);
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [projectFilter, setProjectFilter] = useState('ALL');
  const [priorityFilter, setPriorityFilter] = useState('ALL');
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [tagMatchMode, setTagMatchMode] = useState<TagMatchMode>('all');
  const [sortState, setSortState] = useState<SortState>(loadInitialSort);

  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
  const [isTaskModalOpen, setIsTaskModalOpen] = useState(false);

  const selectedTask = selectedTaskId ? tasks.find((t) => t.id === selectedTaskId) ?? null : null;

  const allTagSummaries = useMemo(
    () => getAllTagSummaries(tasks, managedTags),
    [tasks, managedTags]
  );

  const tagColorMap = useMemo(
    () => buildTagColorMap(managedTags),
    [managedTags]
  );

  // Derive active tag filters against existing tags so deleting a tag cleans up without useEffect setState
  const effectiveSelectedTags = useMemo(() => {
    if (selectedTags.length === 0) return [];
    const existingByLower = new Map(
      allTagSummaries.map((tag) => [tag.name.toLowerCase(), tag.name])
    );
    const result: string[] = [];
    const seen = new Set<string>();
    for (const tag of selectedTags) {
      const lower = tag.toLowerCase();
      const canonical = existingByLower.get(lower);
      if (canonical && !seen.has(lower)) {
        seen.add(lower);
        result.push(canonical);
      }
    }
    return result;
  }, [selectedTags, allTagSummaries]);

  const handleToggleTagFilter = useCallback((tagName: string) => {
    const clean = normalizeTagName(tagName);
    if (!clean) return;
    const targetLower = clean.toLowerCase();
    setSelectedTags((prev) => {
      const exists = prev.some((t) => t.toLowerCase() === targetLower);
      if (exists) {
        return prev.filter((t) => t.toLowerCase() !== targetLower);
      }
      return [...prev, clean];
    });
  }, []);

  const handleSortChange = useCallback((field: GlobalSortField) => {
    setSortState((prev) => {
      let next: SortState;
      if (prev.field !== field) {
        next = { field, direction: 'asc' };
      } else if (prev.direction === 'asc') {
        next = { field, direction: 'desc' };
      } else {
        next = { field: null, direction: 'asc' };
      }
      try {
        localStorage.setItem(STORAGE_SORT_KEY, JSON.stringify(next));
      } catch {
        // Ignore storage write errors
      }
      return next;
    });
  }, []);

  const projectNameById = useMemo(() => {
    const map = new Map<string, string>();
    projects.forEach((p) => map.set(p.id, p.name));
    return map;
  }, [projects]);

  const filteredTasks = useMemo(() => {
    const searchLower = deferredSearch.toLowerCase();
    const selectedLower = effectiveSelectedTags.map((t) => t.toLowerCase());

    return tasks.filter((task) => {
      const taskTags = task.tags ?? [];
      const matchesSearch =
        !searchLower ||
        task.title.toLowerCase().includes(searchLower) ||
        (task.description || '').toLowerCase().includes(searchLower) ||
        taskTags.some((tag) => tag.toLowerCase().includes(searchLower));

      const matchesStatus =
        statusFilter === 'ARCHIVED'
          ? task.archived === true
          : task.archived !== true && (statusFilter === 'ALL' || task.status === statusFilter);

      const matchesProject = projectFilter === 'ALL' || task.projectId === projectFilter;

      const matchesPriority =
        priorityFilter === 'ALL' || getEffectivePriority(task) === priorityFilter;

      let matchesTags = true;
      if (selectedLower.length > 0) {
        const taskTagSet = new Set(taskTags.map((tag) => normalizeTagName(tag).toLowerCase()));
        matchesTags =
          tagMatchMode === 'all'
            ? selectedLower.every((tag) => taskTagSet.has(tag))
            : selectedLower.some((tag) => taskTagSet.has(tag));
      }

      return matchesSearch && matchesStatus && matchesProject && matchesPriority && matchesTags;
    });
  }, [tasks, deferredSearch, statusFilter, projectFilter, priorityFilter, effectiveSelectedTags, tagMatchMode]);

  const sortedTasks = useMemo(() => {
    if (!sortState.field) return filteredTasks;

    const dir = sortState.direction === 'asc' ? 1 : -1;
    const compareProjectNames = (a: Task, b: Task): number => {
      const nameA = projectNameById.get(a.projectId) ?? '';
      const nameB = projectNameById.get(b.projectId) ?? '';
      if (!nameA && nameB) return 1;
      if (nameA && !nameB) return -1;
      return nameA.localeCompare(nameB, undefined, { sensitivity: 'base' });
    };

    return [...filteredTasks].sort((a, b) => {
      const projDiff = compareProjectNames(a, b);
      const prioDiff =
        PRIORITY_SORT_RANK[getEffectivePriority(a)] - PRIORITY_SORT_RANK[getEffectivePriority(b)];
      const statusDiff = getStatusRank(a) - getStatusRank(b);
      const titleDiff = a.title.localeCompare(b.title, undefined, { sensitivity: 'base' });

      if (sortState.field === 'deadline') {
        const hasA = Boolean(a.deadline?.trim());
        const hasB = Boolean(b.deadline?.trim());
        if (hasA && !hasB) return -1;
        if (!hasA && hasB) return 1;
        if (hasA && hasB) {
          const deadlineDiff = a.deadline!.localeCompare(b.deadline!);
          if (deadlineDiff !== 0) return deadlineDiff * dir;
        }
        if (prioDiff !== 0) return prioDiff;
        if (statusDiff !== 0) return statusDiff;
        if (projDiff !== 0) return projDiff;
        return titleDiff;
      }

      if (sortState.field === 'project') {
        if (projDiff !== 0) return projDiff * dir;
        if (prioDiff !== 0) return prioDiff;
        if (statusDiff !== 0) return statusDiff;
        return titleDiff;
      }

      if (sortState.field === 'priority') {
        if (prioDiff !== 0) return prioDiff * dir;
        if (statusDiff !== 0) return statusDiff;
        if (projDiff !== 0) return projDiff;
        return titleDiff;
      }

      if (statusDiff !== 0) return statusDiff * dir;
      if (prioDiff !== 0) return prioDiff;
      if (projDiff !== 0) return projDiff;
      return titleDiff;
    });
  }, [filteredTasks, sortState, projectNameById]);

  const handleTaskClick = useCallback((task: Task) => {
    setSelectedTaskId(task.id);
    setIsTaskModalOpen(true);
  }, []);

  const handleOpenInProject = useCallback(
    (projectId: string, taskId: string) => {
      navigate(`/project/${projectId}?task=${taskId}`);
    },
    [navigate]
  );

  const handleOpenProject = useCallback(
    (projId: string) => {
      navigate(`/project/${projId}`);
    },
    [navigate]
  );

  const scopedTotalCount = useMemo(() => {
    const wantArchived = statusFilter === 'ARCHIVED';
    let count = 0;
    for (const task of tasks) {
      if (Boolean(task.archived) === wantArchived) {
        count++;
      }
    }
    return count;
  }, [tasks, statusFilter]);

  const displayedProjects = useMemo(
    () => (projectFilter === 'ALL' ? projects : projects.filter((p) => p.id === projectFilter)),
    [projects, projectFilter]
  );

  const handleClearFilters = useCallback(() => {
    setSearch('');
    setProjectFilter('ALL');
    setPriorityFilter('ALL');
    setStatusFilter('ALL');
    setSelectedTags([]);
  }, []);

  const handleClearTags = useCallback(() => {
    setSelectedTags([]);
  }, []);

  const handleOpenTagManager = useCallback(() => {
    useTagManagerStore.getState().open();
  }, []);

  const handleCloseTaskModal = useCallback(() => {
    setIsTaskModalOpen(false);
    setSelectedTaskId(null);
  }, []);

  return (
    <div className="flex flex-col gap-5 h-full animate-fade-in text-left">
      {/* Compact Workspace Header with Docked View Switcher */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-50">
            {t('global_view')}
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            {t('global_view_desc')}
          </p>
        </div>

        {/* Header Actions: Manage Tags + View Mode Toggle */}
        <div className="flex items-center gap-2.5 self-start sm:self-center shrink-0">
          <button
            type="button"
            onClick={handleOpenTagManager}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold bg-white/90 dark:bg-slate-900/75 border border-slate-200/80 dark:border-white/10 shadow-xs text-slate-700 dark:text-slate-200 hover:text-slate-950 dark:hover:text-white hover:bg-white dark:hover:bg-slate-800/80 transition-colors cursor-pointer"
          >
            <Tag size={14} className="text-slate-500 dark:text-slate-400" />
            <span>{t('manage_tags', 'Manage Tags')}</span>
          </button>

          <div className="flex items-center bg-slate-200/70 dark:bg-slate-900/70 p-1 rounded-xl border border-slate-200/80 dark:border-white/8">
            <button
              type="button"
              onClick={() => handleSetViewMode('list')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-all duration-150 ${
                viewMode === 'list'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              {t('list_view')}
            </button>
            <button
              type="button"
              onClick={() => handleSetViewMode('projects')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-all duration-150 ${
                viewMode === 'projects'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              {t('projects_view')}
            </button>
          </div>
        </div>
      </div>

      {/* Filter Toolbar */}
      <GlobalFilterToolbar
        search={search}
        onSearchChange={setSearch}
        projectFilter={projectFilter}
        onProjectFilterChange={setProjectFilter}
        priorityFilter={priorityFilter}
        onPriorityFilterChange={setPriorityFilter}
        statusFilter={statusFilter}
        onStatusFilterChange={setStatusFilter}
        projects={projects}
        availableTags={allTagSummaries}
        selectedTags={effectiveSelectedTags}
        onToggleTag={handleToggleTagFilter}
        onClearTags={handleClearTags}
        tagMatchMode={tagMatchMode}
        onTagMatchModeChange={setTagMatchMode}
        onOpenTagManager={handleOpenTagManager}
        onClearFilters={handleClearFilters}
      />

      {/* Fixed-height Summary & Active Tag Filter Strip (prevents vertical layout shift) */}
      <div className="h-7 flex items-center justify-between gap-3 px-1">
        <span className="text-xs font-medium text-slate-500 dark:text-slate-400 tabular-nums shrink-0">
          {t('showing_tasks_count', {
            shown: filteredTasks.length,
            total: scopedTotalCount,
            defaultValue: `Showing ${filteredTasks.length} of ${scopedTotalCount}`,
          })}
        </span>

        {effectiveSelectedTags.length > 0 && (
          <div className="flex items-center gap-1.5 overflow-x-auto flex-nowrap min-w-0 py-0.5">
            {effectiveSelectedTags.map((tag) => {
              const visual = getTagVisualStyle(tagColorMap.get(tag.toLowerCase()));
              return (
                <span
                  key={tag}
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-2xs font-semibold border shrink-0 ${visual.badge}`}
                >
                  <span>#{tag}</span>
                  <button
                    type="button"
                    onClick={() => handleToggleTagFilter(tag)}
                    aria-label={`${t('remove', 'Remove')} ${tag}`}
                    className="hover:text-rose-500 rounded-full cursor-pointer inline-flex items-center justify-center"
                  >
                    <X size={10} />
                  </button>
                </span>
              );
            })}
            {effectiveSelectedTags.length >= 2 && (
              <button
                type="button"
                onClick={() => setTagMatchMode((prev) => (prev === 'all' ? 'any' : 'all'))}
                className="px-2 py-0.5 rounded-md text-3xs font-semibold bg-slate-200/70 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white cursor-pointer shrink-0"
                title={t('tag_match_mode_hint', 'Toggle between matching all or any selected tags')}
              >
                {tagMatchMode === 'all' ? t('match_all', 'All') : t('match_any', 'Any')}
              </button>
            )}
          </div>
        )}
      </div>

      {/* Results */}
      {viewMode === 'list' ? (
        <GlobalTaskTable
          tasks={sortedTasks}
          projects={projects}
          sortField={sortState.field}
          sortDirection={sortState.direction}
          onSortChange={handleSortChange}
          onTaskClick={handleTaskClick}
          onOpenInProject={handleOpenInProject}
          tagColorMap={tagColorMap}
          selectedTags={effectiveSelectedTags}
          onTagClick={handleToggleTagFilter}
        />
      ) : (
        <GlobalProjectColumns
          projects={displayedProjects}
          filteredTasks={filteredTasks}
          onTaskClick={handleTaskClick}
          onOpenProject={handleOpenProject}
          onOpenInProject={handleOpenInProject}
          tagColorMap={tagColorMap}
          selectedTags={effectiveSelectedTags}
          onTagClick={handleToggleTagFilter}
        />
      )}

      {/* Task Details Modal */}
      <TaskModal
        task={selectedTask}
        isOpen={isTaskModalOpen}
        onClose={handleCloseTaskModal}
      />
    </div>
  );
};
