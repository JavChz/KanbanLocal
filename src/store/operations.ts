import { arrayMove } from '@dnd-kit/sortable';
import type {
  Project,
  ProjectBackground,
  TagDefinition,
  Task,
  TaskPriority,
  TaskStatus,
} from '../types/kanban';
import {
  getFlagsFromPriority,
  getPriorityFromFlags,
  prioritizeTasksByEisenhower,
} from '../utils/priority';
import { isTagColor, normalizeTagName } from '../utils/tags';

export type LanguageCode = 'en' | 'fr' | 'ja' | 'es';

export interface PersistedKanbanData {
  tasks: Task[];
  projects: Project[];
  tags: TagDefinition[];
  language: LanguageCode;
  lastOpenedProject: string | null;
}

export const DEFAULT_PERSISTED_DATA: PersistedKanbanData = {
  tasks: [],
  projects: [],
  tags: [],
  language: 'en',
  lastOpenedProject: null,
};

export function createEntityId(): string {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return globalThis.crypto.randomUUID();
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 11)}`;
}

export type KanbanOperation =
  | {
      type: 'ADD_TASK';
      task: Task;
      position: 'top' | 'bottom';
      timestamp: number;
    }
  | {
      type: 'UPDATE_TASK';
      id: string;
      patch: Partial<Omit<Task, 'id'>>;
      timestamp: number;
    }
  | {
      type: 'DELETE_TASK';
      id: string;
      timestamp: number;
    }
  | {
      type: 'MOVE_TASK';
      id: string;
      newStatus: TaskStatus;
      timestamp: number;
    }
  | {
      type: 'REORDER_TASKS';
      projectId: string;
      orderedTaskIds: string[];
      statusById?: Record<string, TaskStatus>;
      timestamp: number;
    }
  | {
      type: 'MOVE_AND_REORDER_TASK';
      activeId: string;
      overId: string;
      projectId: string;
      timestamp: number;
    }
  | {
      type: 'MOVE_ALL_TASKS';
      sourceProjectId: string;
      targetProjectId: string;
      timestamp: number;
    }
  | {
      type: 'PRIORITIZE_TASKS';
      projectId: string;
      columnStatus?: TaskStatus;
      timestamp: number;
    }
  | {
      type: 'ADD_PROJECT';
      project: Project;
      timestamp: number;
    }
  | {
      type: 'UPDATE_PROJECT';
      id: string;
      patch: Partial<Omit<Project, 'id'>>;
      timestamp: number;
    }
  | {
      type: 'DELETE_PROJECT';
      id: string;
      transferTasksToProjectId?: string;
      timestamp: number;
    }
  | {
      type: 'REORDER_PROJECTS';
      activeId: string;
      overId: string;
    }
  | {
      type: 'SET_LANGUAGE';
      language: LanguageCode;
    }
  | {
      type: 'SET_LAST_OPENED_PROJECT';
      projectId: string | null;
    }
  | {
      type: 'IMPORT_STATE';
      state: PersistedKanbanData;
      timestamp: number;
    }
  | {
      type: 'UPSERT_TAG';
      tag: TagDefinition;
      timestamp: number;
    }
  | {
      type: 'RENAME_TAG';
      oldName: string;
      newName: string;
      color?: string;
      updateColor?: boolean;
      timestamp: number;
    }
  | {
      type: 'DELETE_TAG';
      name: string;
      timestamp: number;
    };

function bumpProjectsUpdatedAt(
  projects: Project[],
  projectIds: ReadonlyArray<string | undefined>,
  timestamp: number
): Project[] {
  const idSet = new Set(projectIds.filter((id): id is string => Boolean(id)));
  if (idSet.size === 0) return projects;

  let changed = false;
  const next = projects.map((p) => {
    if (!idSet.has(p.id)) return p;
    const nextUpdatedAt = Math.max(p.updatedAt ?? 0, timestamp);
    if (p.updatedAt === nextUpdatedAt) return p;
    changed = true;
    return { ...p, updatedAt: nextUpdatedAt };
  });

  return changed ? next : projects;
}

function areArraysShallowEqual<T>(a: readonly T[] | undefined, b: readonly T[] | undefined): boolean {
  if (a === b) return true;
  if (!a || !b || a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

function computeArchivedAt(
  existingTask: Task,
  patch: Partial<Omit<Task, 'id'>>,
  timestamp: number
): number | undefined {
  if (patch.archived !== undefined) {
    if (patch.archived) {
      return patch.archivedAt ?? existingTask.archivedAt ?? timestamp;
    }
    return undefined;
  }
  if (patch.archivedAt !== undefined) {
    return patch.archivedAt;
  }
  return existingTask.archivedAt;
}

function hasTaskPatchChanges(existing: Task, next: Task): boolean {
  const keys = Object.keys(next) as Array<keyof Task>;
  for (const key of keys) {
    if (key === 'tags' || key === 'links') {
      if (!areArraysShallowEqual(existing[key], next[key])) {
        return true;
      }
    } else if (existing[key] !== next[key]) {
      return true;
    }
  }
  return false;
}

/**
 * Pure domain reducer that applies a single atomic KanbanOperation onto the
 * latest state. Returns the exact same `state` reference when an operation is a no-op.
 */
export function applyOperation(
  state: PersistedKanbanData,
  op: KanbanOperation
): PersistedKanbanData {
  switch (op.type) {
    case 'ADD_TASK': {
      if (state.tasks.some((t) => t.id === op.task.id)) {
        return state;
      }
      const updatedProjects = bumpProjectsUpdatedAt(
        state.projects,
        [op.task.projectId],
        op.timestamp
      );

      let nextTasks: Task[];
      if (op.position === 'top') {
        const firstMatchingIndex = state.tasks.findIndex(
          (t) => t.projectId === op.task.projectId && t.status === op.task.status
        );
        if (firstMatchingIndex !== -1) {
          nextTasks = [...state.tasks];
          nextTasks.splice(firstMatchingIndex, 0, op.task);
        } else {
          nextTasks = [op.task, ...state.tasks];
        }
      } else {
        nextTasks = [...state.tasks, op.task];
      }

      return {
        ...state,
        tasks: nextTasks,
        projects: updatedProjects,
      };
    }

    case 'UPDATE_TASK': {
      const existingIndex = state.tasks.findIndex((t) => t.id === op.id);
      if (existingIndex === -1) {
        return state;
      }

      const existing = state.tasks[existingIndex];
      const patch = { ...op.patch };
      if (
        patch.projectId !== undefined &&
        state.projects.length > 0 &&
        !state.projects.some((p) => p.id === patch.projectId)
      ) {
        delete patch.projectId;
      }

      const nextTask: Task = {
        ...existing,
        ...patch,
        archivedAt: computeArchivedAt(existing, patch, op.timestamp),
      };

      if (!hasTaskPatchChanges(existing, nextTask)) {
        return state;
      }

      const nextTasks = [...state.tasks];
      nextTasks[existingIndex] = nextTask;

      const updatedProjects = bumpProjectsUpdatedAt(
        state.projects,
        [existing.projectId, patch.projectId],
        op.timestamp
      );

      return {
        ...state,
        tasks: nextTasks,
        projects: updatedProjects,
      };
    }

    case 'DELETE_TASK': {
      const existing = state.tasks.find((t) => t.id === op.id);
      if (!existing) {
        return state;
      }

      return {
        ...state,
        tasks: state.tasks.filter((t) => t.id !== op.id),
        projects: bumpProjectsUpdatedAt(state.projects, [existing.projectId], op.timestamp),
      };
    }

    case 'MOVE_TASK': {
      const existingIndex = state.tasks.findIndex((t) => t.id === op.id);
      if (existingIndex === -1) {
        return state;
      }

      const existing = state.tasks[existingIndex];
      if (existing.status === op.newStatus) {
        return state;
      }

      const nextTasks = [...state.tasks];
      nextTasks[existingIndex] = { ...existing, status: op.newStatus };

      return {
        ...state,
        tasks: nextTasks,
        projects: bumpProjectsUpdatedAt(state.projects, [existing.projectId], op.timestamp),
      };
    }

    case 'REORDER_TASKS': {
      const projectTasks = state.tasks.filter((t) => t.projectId === op.projectId);
      if (projectTasks.length === 0) {
        return state;
      }

      const taskMap = new Map(projectTasks.map((t) => [t.id, t]));
      const seen = new Set<string>();
      const reordered: Task[] = [];

      for (const id of op.orderedTaskIds) {
        const task = taskMap.get(id);
        if (!task || seen.has(id)) continue;
        seen.add(id);
        const nextStatus = op.statusById?.[id];
        reordered.push(
          nextStatus && nextStatus !== task.status ? { ...task, status: nextStatus } : task
        );
      }

      // Preserve any tasks concurrently added by another tab for this project
      for (const task of projectTasks) {
        if (!seen.has(task.id)) {
          reordered.push(task);
        }
      }

      const unchanged =
        reordered.length === projectTasks.length &&
        reordered.every((task, index) => task === projectTasks[index]);
      if (unchanged) {
        return state;
      }

      const otherTasks = state.tasks.filter((t) => t.projectId !== op.projectId);
      return {
        ...state,
        tasks: [...otherTasks, ...reordered],
        projects: bumpProjectsUpdatedAt(state.projects, [op.projectId], op.timestamp),
      };
    }

    case 'MOVE_AND_REORDER_TASK': {
      const activeTask = state.tasks.find((t) => t.id === op.activeId);
      if (!activeTask) {
        return state;
      }

      const isOverColumn =
        op.overId === 'TODO' || op.overId === 'IN_PROGRESS' || op.overId === 'DONE';

      if (isOverColumn) {
        const newStatus = op.overId as TaskStatus;
        if (activeTask.status === newStatus) {
          return state;
        }
        return {
          ...state,
          tasks: state.tasks.map((t) =>
            t.id === op.activeId ? { ...t, status: newStatus } : t
          ),
          projects: bumpProjectsUpdatedAt(state.projects, [op.projectId], op.timestamp),
        };
      }

      if (op.activeId === op.overId) {
        return state;
      }

      const overTask = state.tasks.find((t) => t.id === op.overId);
      if (!overTask) {
        return state;
      }

      const overStatus = overTask.status;
      const statusChanged = activeTask.status !== overStatus;
      const modifiedTasks = statusChanged
        ? state.tasks.map((t) =>
            t.id === op.activeId ? { ...t, status: overStatus } : t
          )
        : state.tasks;

      const projectTasks = modifiedTasks.filter((t) => t.projectId === op.projectId);
      const activeIndex = projectTasks.findIndex((t) => t.id === op.activeId);
      const overIndex = projectTasks.findIndex((t) => t.id === op.overId);

      if (activeIndex !== -1 && overIndex !== -1) {
        if (!statusChanged && activeIndex === overIndex) {
          return state;
        }
        const newOrdered = [...projectTasks];
        const [removed] = newOrdered.splice(activeIndex, 1);
        newOrdered.splice(overIndex, 0, removed);

        const otherTasks = modifiedTasks.filter((t) => t.projectId !== op.projectId);
        return {
          ...state,
          tasks: [...otherTasks, ...newOrdered],
          projects: bumpProjectsUpdatedAt(state.projects, [op.projectId], op.timestamp),
        };
      }

      if (!statusChanged) {
        return state;
      }

      return {
        ...state,
        tasks: modifiedTasks,
        projects: bumpProjectsUpdatedAt(state.projects, [op.projectId], op.timestamp),
      };
    }

    case 'MOVE_ALL_TASKS': {
      if (op.sourceProjectId === op.targetProjectId) {
        return state;
      }
      const targetExists = state.projects.some((p) => p.id === op.targetProjectId);
      if (!targetExists) {
        return state;
      }
      const hasSourceTasks = state.tasks.some((t) => t.projectId === op.sourceProjectId);
      if (!hasSourceTasks) {
        return state;
      }

      return {
        ...state,
        tasks: state.tasks.map((t) =>
          t.projectId === op.sourceProjectId
            ? { ...t, projectId: op.targetProjectId }
            : t
        ),
        projects: bumpProjectsUpdatedAt(
          state.projects,
          [op.sourceProjectId, op.targetProjectId],
          op.timestamp
        ),
      };
    }

    case 'PRIORITIZE_TASKS': {
      const projectTasks = state.tasks.filter((t) => t.projectId === op.projectId);
      if (projectTasks.length === 0) {
        return state;
      }

      let prioritizedProjectTasks: Task[];
      if (op.columnStatus) {
        const columnTasks = projectTasks.filter((t) => t.status === op.columnStatus);
        const nonColumnTasks = projectTasks.filter((t) => t.status !== op.columnStatus);
        const prioritizedCol = prioritizeTasksByEisenhower(columnTasks);
        prioritizedProjectTasks = [...nonColumnTasks, ...prioritizedCol];
      } else {
        const statuses: TaskStatus[] = ['TODO', 'IN_PROGRESS', 'DONE'];
        const otherStatusTasks = projectTasks.filter(
          (t) => !statuses.includes(t.status as TaskStatus)
        );
        const prioritizedColumns = statuses.flatMap((status) => {
          const colTasks = projectTasks.filter((t) => t.status === status);
          return prioritizeTasksByEisenhower(colTasks);
        });
        prioritizedProjectTasks = [...otherStatusTasks, ...prioritizedColumns];
      }

      const unchanged =
        prioritizedProjectTasks.length === projectTasks.length &&
        prioritizedProjectTasks.every((t, i) => t.id === projectTasks[i].id);
      if (unchanged) {
        return state;
      }

      const otherTasks = state.tasks.filter((t) => t.projectId !== op.projectId);
      return {
        ...state,
        tasks: [...otherTasks, ...prioritizedProjectTasks],
        projects: bumpProjectsUpdatedAt(state.projects, [op.projectId], op.timestamp),
      };
    }

    case 'ADD_PROJECT': {
      if (state.projects.some((p) => p.id === op.project.id)) {
        return state;
      }
      return {
        ...state,
        projects: [...state.projects, op.project],
        lastOpenedProject: op.project.id,
      };
    }

    case 'UPDATE_PROJECT': {
      const existingIndex = state.projects.findIndex((p) => p.id === op.id);
      if (existingIndex === -1) {
        return state;
      }

      const existing = state.projects[existingIndex];
      const nextUpdatedAt = Math.max(existing.updatedAt ?? 0, op.timestamp);
      const nextProject: Project = {
        ...existing,
        ...op.patch,
        updatedAt: nextUpdatedAt,
      };

      const nextProjects = [...state.projects];
      nextProjects[existingIndex] = nextProject;

      return {
        ...state,
        projects: nextProjects,
      };
    }

    case 'DELETE_PROJECT': {
      if (!state.projects.some((p) => p.id === op.id)) {
        return state;
      }

      const validTransferId =
        op.transferTasksToProjectId &&
        op.transferTasksToProjectId !== op.id &&
        state.projects.some((p) => p.id === op.transferTasksToProjectId)
          ? op.transferTasksToProjectId
          : undefined;

      if (op.transferTasksToProjectId && !validTransferId) {
        return state;
      }

      const updatedTasks = validTransferId
        ? state.tasks.map((t) =>
            t.projectId === op.id ? { ...t, projectId: validTransferId } : t
          )
        : state.tasks.filter((t) => t.projectId !== op.id);

      const remainingProjects = state.projects.filter((p) => p.id !== op.id);
      const updatedProjects = validTransferId
        ? bumpProjectsUpdatedAt(remainingProjects, [validTransferId], op.timestamp)
        : remainingProjects;

      return {
        ...state,
        projects: updatedProjects,
        tasks: updatedTasks,
        lastOpenedProject:
          state.lastOpenedProject === op.id ? null : state.lastOpenedProject,
      };
    }

    case 'REORDER_PROJECTS': {
      const oldIndex = state.projects.findIndex((p) => p.id === op.activeId);
      const newIndex = state.projects.findIndex((p) => p.id === op.overId);
      if (oldIndex === -1 || newIndex === -1 || oldIndex === newIndex) {
        return state;
      }
      return {
        ...state,
        projects: arrayMove(state.projects, oldIndex, newIndex),
      };
    }

    case 'SET_LANGUAGE': {
      if (state.language === op.language) {
        return state;
      }
      return {
        ...state,
        language: op.language,
      };
    }

    case 'SET_LAST_OPENED_PROJECT': {
      if (state.lastOpenedProject === op.projectId) {
        return state;
      }
      if (
        op.projectId !== null &&
        !state.projects.some((p) => p.id === op.projectId)
      ) {
        return state;
      }
      return {
        ...state,
        lastOpenedProject: op.projectId,
      };
    }

    case 'IMPORT_STATE': {
      return {
        tasks: op.state.tasks,
        projects: op.state.projects,
        tags: op.state.tags ?? [],
        language: op.state.language,
        lastOpenedProject: op.state.lastOpenedProject,
      };
    }

    case 'UPSERT_TAG': {
      const cleanName = normalizeTagName(op.tag.name);
      if (!cleanName) {
        return state;
      }
      const currentTags = state.tags ?? [];
      const cleanColor = isTagColor(op.tag.color) ? op.tag.color : undefined;
      const lowerName = cleanName.toLowerCase();
      const existingIndex = currentTags.findIndex(
        (t) => t.id === op.tag.id || t.name.toLowerCase() === lowerName
      );

      if (existingIndex !== -1) {
        const existing = currentTags[existingIndex];
        const nextColor = cleanColor ?? existing.color;
        if (existing.name === cleanName && existing.color === nextColor) {
          return state;
        }
        const nextTags = [...currentTags];
        nextTags[existingIndex] = {
          ...existing,
          name: cleanName,
          color: nextColor,
        };
        return {
          ...state,
          tags: nextTags,
        };
      }

      return {
        ...state,
        tags: [
          ...currentTags,
          {
            id: op.tag.id || createEntityId(),
            name: cleanName,
            color: cleanColor,
          },
        ],
      };
    }

    case 'RENAME_TAG': {
      const oldClean = normalizeTagName(op.oldName);
      const newClean = normalizeTagName(op.newName);
      if (!oldClean || !newClean) {
        return state;
      }

      const oldLower = oldClean.toLowerCase();
      const newLower = newClean.toLowerCase();
      const currentTags = state.tags ?? [];
      const nextColorVal = isTagColor(op.color) ? op.color : undefined;

      // Update managed tags
      let tagsChanged = false;
      const oldIdx = currentTags.findIndex((t) => t.name.toLowerCase() === oldLower);
      const targetIdx = currentTags.findIndex((t) => t.name.toLowerCase() === newLower);

      let nextTags = [...currentTags];
      if (oldLower === newLower) {
        // Case-only rename and/or color update
        if (oldIdx !== -1) {
          const existing = currentTags[oldIdx];
          const resolvedColor = op.updateColor ? nextColorVal : existing.color;
          if (existing.name !== newClean || existing.color !== resolvedColor) {
            nextTags[oldIdx] = {
              ...existing,
              name: newClean,
              color: resolvedColor,
            };
            tagsChanged = true;
          }
        } else {
          // Promote unmanaged task-only tag into managedTags if renaming/coloring
          const existsInTasks = state.tasks.some((task) =>
            task.tags?.some((tag) => normalizeTagName(tag).toLowerCase() === oldLower)
          );
          if (existsInTasks || op.updateColor) {
            nextTags.push({
              id: createEntityId(),
              name: newClean,
              color: op.updateColor ? nextColorVal : undefined,
            });
            tagsChanged = true;
          }
        }
      } else {
        // Renaming to a different tag name (possibly merging with existing target)
        const oldDef = oldIdx !== -1 ? currentTags[oldIdx] : undefined;
        const targetDef = targetIdx !== -1 ? currentTags[targetIdx] : undefined;

        if (targetDef) {
          const resolvedColor = op.updateColor
            ? nextColorVal
            : targetDef.color ?? oldDef?.color;
          nextTags = currentTags
            .filter((_, idx) => idx !== oldIdx)
            .map((t) =>
              t.id === targetDef.id
                ? { ...t, name: newClean, color: resolvedColor }
                : t
            );
          tagsChanged = true;
        } else if (oldDef) {
          const resolvedColor = op.updateColor ? nextColorVal : oldDef.color;
          nextTags[oldIdx] = {
            ...oldDef,
            name: newClean,
            color: resolvedColor,
          };
          tagsChanged = true;
        } else {
          // Promoting unmanaged tag on rename
          const existsInTasks = state.tasks.some((task) =>
            task.tags?.some((tag) => normalizeTagName(tag).toLowerCase() === oldLower)
          );
          if (existsInTasks) {
            nextTags.push({
              id: createEntityId(),
              name: newClean,
              color: op.updateColor ? nextColorVal : undefined,
            });
            tagsChanged = true;
          }
        }
      }

      // Cascade rename across tasks
      let tasksChanged = false;
      const affectedProjectIds: string[] = [];
      const nextTasks = state.tasks.map((task) => {
        if (!task.tags || task.tags.length === 0) return task;
        let taskModified = false;
        const seenLower = new Set<string>();
        const updatedTags: string[] = [];

        for (const rawTag of task.tags) {
          const clean = normalizeTagName(rawTag);
          if (!clean) {
            taskModified = true;
            continue;
          }
          const lower = clean.toLowerCase();
          const mapped = lower === oldLower ? newClean : clean;
          const mappedLower = mapped.toLowerCase();

          if (lower === oldLower && mapped !== rawTag) {
            taskModified = true;
          }

          if (seenLower.has(mappedLower)) {
            taskModified = true;
            continue;
          }
          seenLower.add(mappedLower);
          updatedTags.push(mapped);
        }

        if (!taskModified && areArraysShallowEqual(task.tags, updatedTags)) {
          return task;
        }

        tasksChanged = true;
        affectedProjectIds.push(task.projectId);
        return {
          ...task,
          tags: updatedTags,
          updatedAt: op.timestamp,
        };
      });

      if (!tagsChanged && !tasksChanged) {
        return state;
      }

      return {
        ...state,
        tags: tagsChanged ? nextTags : currentTags,
        tasks: tasksChanged ? nextTasks : state.tasks,
        projects: tasksChanged
          ? bumpProjectsUpdatedAt(state.projects, affectedProjectIds, op.timestamp)
          : state.projects,
      };
    }

    case 'DELETE_TAG': {
      const cleanName = normalizeTagName(op.name);
      if (!cleanName) {
        return state;
      }
      const targetLower = cleanName.toLowerCase();
      const currentTags = state.tags ?? [];

      const nextTags = currentTags.filter((t) => t.name.toLowerCase() !== targetLower);
      const tagsChanged = nextTags.length !== currentTags.length;

      let tasksChanged = false;
      const affectedProjectIds: string[] = [];
      const nextTasks = state.tasks.map((task) => {
        if (!task.tags || task.tags.length === 0) return task;
        const filtered = task.tags.filter(
          (tag) => normalizeTagName(tag).toLowerCase() !== targetLower
        );
        if (filtered.length === task.tags.length) {
          return task;
        }
        tasksChanged = true;
        affectedProjectIds.push(task.projectId);
        return {
          ...task,
          tags: filtered,
          updatedAt: op.timestamp,
        };
      });

      if (!tagsChanged && !tasksChanged) {
        return state;
      }

      return {
        ...state,
        tags: tagsChanged ? nextTags : currentTags,
        tasks: tasksChanged ? nextTasks : state.tasks,
        projects: tasksChanged
          ? bumpProjectsUpdatedAt(state.projects, affectedProjectIds, op.timestamp)
          : state.projects,
      };
    }
  }
}

export function validateImportedState(stateJson: string): PersistedKanbanData | null {
  try {
    const parsed: unknown = JSON.parse(stateJson);
    if (!parsed || typeof parsed !== 'object') {
      return null;
    }

    const record = parsed as Record<string, unknown>;

    // Validate tasks array
    if (record.tasks !== undefined && !Array.isArray(record.tasks)) return null;
    const validatedTasks: Task[] = [];
    if (Array.isArray(record.tasks)) {
      for (const rawTask of record.tasks) {
        if (!rawTask || typeof rawTask !== 'object') return null;
        const t = rawTask as Record<string, unknown>;
        if (
          typeof t.id !== 'string' ||
          typeof t.title !== 'string' ||
          typeof t.projectId !== 'string' ||
          (t.status !== 'TODO' && t.status !== 'IN_PROGRESS' && t.status !== 'DONE')
        ) {
          return null;
        }

        let priority: TaskPriority | undefined = undefined;
        if (
          t.priority === 'urgent_important' ||
          t.priority === 'not_urgent_important' ||
          t.priority === 'urgent_not_important' ||
          t.priority === 'not_urgent_not_important' ||
          t.priority === 'none'
        ) {
          priority = t.priority;
        }

        let isUrgent = typeof t.isUrgent === 'boolean' ? t.isUrgent : undefined;
        let isImportant = typeof t.isImportant === 'boolean' ? t.isImportant : undefined;

        // Bidirectional sync: if priority is set but flags aren't, or vice-versa
        if (priority && (isUrgent === undefined || isImportant === undefined)) {
          const flags = getFlagsFromPriority(priority);
          isUrgent = isUrgent ?? flags.isUrgent;
          isImportant = isImportant ?? flags.isImportant;
        } else if (!priority && (isUrgent !== undefined || isImportant !== undefined)) {
          priority = getPriorityFromFlags(isUrgent, isImportant);
        }

        validatedTasks.push({
          id: t.id,
          title: t.title,
          projectId: t.projectId,
          status: t.status as TaskStatus,
          description: typeof t.description === 'string' ? t.description : undefined,
          tags:
            Array.isArray(t.tags) && t.tags.every((tag): tag is string => typeof tag === 'string')
              ? t.tags
              : [],
          links:
            Array.isArray(t.links) && t.links.every((l): l is string => typeof l === 'string')
              ? t.links
              : [],
          deadline: typeof t.deadline === 'string' ? t.deadline : undefined,
          archived: typeof t.archived === 'boolean' ? t.archived : undefined,
          createdAt: typeof t.createdAt === 'number' ? t.createdAt : undefined,
          updatedAt: typeof t.updatedAt === 'number' ? t.updatedAt : undefined,
          archivedAt: typeof t.archivedAt === 'number' ? t.archivedAt : undefined,
          priority,
          isUrgent,
          isImportant,
        });
      }
    }

    // Validate projects array
    if (record.projects !== undefined && !Array.isArray(record.projects)) return null;
    const validatedProjects: Project[] = [];
    if (Array.isArray(record.projects)) {
      for (const rawProject of record.projects) {
        if (!rawProject || typeof rawProject !== 'object') return null;
        const p = rawProject as Record<string, unknown>;
        if (typeof p.id !== 'string' || typeof p.name !== 'string' || typeof p.color !== 'string') {
          return null;
        }

        const rawBg = p.background;
        let background: ProjectBackground | undefined = undefined;
        if (rawBg && typeof rawBg === 'object') {
          const bg = rawBg as Record<string, unknown>;
          if (
            (bg.type === 'theme' ||
              bg.type === 'solid' ||
              bg.type === 'image' ||
              bg.type === 'custom') &&
            typeof bg.value === 'string'
          ) {
            background = {
              type: bg.type,
              value: bg.value,
            };
          }
        }

        validatedProjects.push({
          id: p.id,
          name: p.name,
          color: p.color,
          background,
          customId: typeof p.customId === 'string' ? p.customId : undefined,
          description: typeof p.description === 'string' ? p.description : undefined,
          deadline: typeof p.deadline === 'string' ? p.deadline : undefined,
          updatedAt: typeof p.updatedAt === 'number' ? p.updatedAt : undefined,
        });
      }
    }

    // Validate tags array (optional for backward compatibility with legacy backups)
    if (record.tags !== undefined && !Array.isArray(record.tags)) return null;
    const validatedTags: TagDefinition[] = [];
    const seenTagNames = new Set<string>();
    if (Array.isArray(record.tags)) {
      for (const rawTag of record.tags) {
        if (!rawTag || typeof rawTag !== 'object') return null;
        const tagObj = rawTag as Record<string, unknown>;
        if (typeof tagObj.name !== 'string') return null;
        const cleanName = normalizeTagName(tagObj.name);
        if (!cleanName) continue;
        const lower = cleanName.toLowerCase();
        if (seenTagNames.has(lower)) continue;
        seenTagNames.add(lower);

        validatedTags.push({
          id: typeof tagObj.id === 'string' && tagObj.id ? tagObj.id : createEntityId(),
          name: cleanName,
          color: isTagColor(tagObj.color) ? tagObj.color : undefined,
        });
      }
    }

    // Validate language
    let validatedLang: LanguageCode = 'en';
    if (
      record.language === 'en' ||
      record.language === 'fr' ||
      record.language === 'ja' ||
      record.language === 'es'
    ) {
      validatedLang = record.language;
    }

    // Validate lastOpenedProject
    const validatedLastOpened =
      typeof record.lastOpenedProject === 'string' ? record.lastOpenedProject : null;

    return {
      tasks: validatedTasks,
      projects: validatedProjects,
      tags: validatedTags,
      language: validatedLang,
      lastOpenedProject: validatedLastOpened,
    };
  } catch {
    return null;
  }
}
