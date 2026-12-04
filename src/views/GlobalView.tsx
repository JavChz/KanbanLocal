import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useKanbanStore } from '../store/useKanbanStore';
import type { Task, TaskPriority } from '../types/kanban';
import { TaskModal } from '../components/Board/TaskModal';
import { GlobalFilterToolbar } from '../components/Global/GlobalFilterToolbar';
import {
  GlobalTaskTable,
  type GlobalSortField,
  type SortDirection,
} from '../components/Global/GlobalTaskTable';
import { GlobalProjectColumns } from '../components/Global/GlobalProjectColumns';
import { getPriorityFromFlags } from '../utils/priority';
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
      parsed?.field === 'project' || parsed?.field === 'priority' || parsed?.field === 'status'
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

  const [viewMode, setViewMode] = useState<'list' | 'projects'>(() => {
    const saved = localStorage.getItem('global_view_mode');
    return saved === 'projects' || saved === 'list' ? saved : 'list';
  });

  const handleSetViewMode = (mode: 'list' | 'projects') => {
    setViewMode(mode);
    localStorage.setItem('global_view_mode', mode);
  };

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [projectFilter, setProjectFilter] = useState('ALL');
  const [priorityFilter, setPriorityFilter] = useState('ALL');
  const [sortState, setSortState] = useState<SortState>(loadInitialSort);

  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
  const [isTaskModalOpen, setIsTaskModalOpen] = useState(false);

  const selectedTask = selectedTaskId ? tasks.find((t) => t.id === selectedTaskId) ?? null : null;

  const handleSortChange = (field: GlobalSortField) => {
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
  };

  const projectNameById = useMemo(() => {
    const map = new Map<string, string>();
    projects.forEach((p) => map.set(p.id, p.name));
    return map;
  }, [projects]);

  const filteredTasks = useMemo(() => {
    const searchLower = search.toLowerCase();
    return tasks.filter((task) => {
      const matchesSearch =
        task.title.toLowerCase().includes(searchLower) ||
        (task.description || '').toLowerCase().includes(searchLower);

      const matchesStatus =
        statusFilter === 'ARCHIVED'
          ? task.archived === true
          : task.archived !== true && (statusFilter === 'ALL' || task.status === statusFilter);

      const matchesProject = projectFilter === 'ALL' || task.projectId === projectFilter;

      const matchesPriority =
        priorityFilter === 'ALL' || getEffectivePriority(task) === priorityFilter;

      return matchesSearch && matchesStatus && matchesProject && matchesPriority;
    });
  }, [tasks, search, statusFilter, projectFilter, priorityFilter]);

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

  const handleTaskClick = (task: Task) => {
    setSelectedTaskId(task.id);
    setIsTaskModalOpen(true);
  };

  const handleOpenInProject = (projectId: string, taskId: string) => {
    navigate(`/project/${projectId}?task=${taskId}`);
  };

  const displayedProjects =
    projectFilter === 'ALL' ? projects : projects.filter((p) => p.id === projectFilter);

  const handleClearFilters = () => {
    setSearch('');
    setProjectFilter('ALL');
    setPriorityFilter('ALL');
    setStatusFilter('ALL');
  };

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

        {/* View Mode Toggle */}
        <div className="flex items-center self-start sm:self-center bg-slate-200/70 dark:bg-slate-900/70 p-1 rounded-xl border border-slate-200/80 dark:border-white/8 shrink-0">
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
        onClearFilters={handleClearFilters}
      />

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
        />
      ) : (
        <GlobalProjectColumns
          projects={displayedProjects}
          filteredTasks={filteredTasks}
          onTaskClick={handleTaskClick}
          onOpenProject={(projId) => navigate(`/project/${projId}`)}
          onOpenInProject={handleOpenInProject}
        />
      )}

      {/* Task Details Modal */}
      <TaskModal
        task={selectedTask}
        isOpen={isTaskModalOpen}
        onClose={() => {
          setIsTaskModalOpen(false);
          setSelectedTaskId(null);
        }}
      />
    </div>
  );
};
