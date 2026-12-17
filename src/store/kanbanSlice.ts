import type { Project, ProjectBackground, TagDefinition, Task, TaskStatus } from '../types/kanban';
import {
  createEntityId,
  type KanbanOperation,
  type PersistedKanbanData,
} from './operations';
import { normalizeTagName } from '../utils/tags';

export type CommitOperation = (op: KanbanOperation) => PersistedKanbanData;

export interface KanbanSlice {
  tasks: Task[];
  projects: Project[];
  tags: TagDefinition[];
  addTask: (task: Omit<Task, 'id'>, position?: 'top' | 'bottom') => void;
  updateTask: (id: string, updatedFields: Partial<Omit<Task, 'id'>>) => void;
  deleteTask: (id: string) => void;
  moveTask: (id: string, newStatus: TaskStatus) => void;
  reorderTasks: (projectId: string, tasks: Task[]) => void;
  moveAndReorderTask: (activeId: string, overId: string, projectId: string) => void;
  moveAllTasks: (sourceProjectId: string, targetProjectId: string) => void;
  prioritizeTasks: (projectId: string, columnStatus?: TaskStatus) => void;
  addProject: (
    name: string,
    color: string,
    customId?: string,
    description?: string,
    deadline?: string
  ) => string;
  updateProject: (
    id: string,
    name: string,
    color: string,
    background?: ProjectBackground,
    customId?: string,
    description?: string,
    deadline?: string
  ) => void;
  deleteProject: (id: string, transferTasksToProjectId?: string) => void;
  reorderProjects: (activeId: string, overId: string) => void;
  upsertTag: (name: string, color?: string) => void;
  renameTag: (oldName: string, newName: string, color?: string, updateColor?: boolean) => void;
  deleteTag: (name: string) => void;
}

export const createKanbanSlice = (
  commit: CommitOperation,
  initialState: Pick<PersistedKanbanData, 'tasks' | 'projects' | 'tags'>
): KanbanSlice => ({
  tasks: initialState.tasks,
  projects: initialState.projects,
  tags: initialState.tags ?? [],

  addTask: (taskData, position = 'bottom') => {
    const now = Date.now();
    const newTask: Task = {
      ...taskData,
      id: createEntityId(),
      createdAt: taskData.createdAt ?? now,
      updatedAt: now,
      archivedAt: taskData.archived ? (taskData.archivedAt ?? now) : undefined,
    };
    commit({
      type: 'ADD_TASK',
      task: newTask,
      position,
      timestamp: now,
    });
  },

  updateTask: (id, updatedFields) => {
    const now = Date.now();
    commit({
      type: 'UPDATE_TASK',
      id,
      patch: {
        ...updatedFields,
        updatedAt: now,
      },
      timestamp: now,
    });
  },

  deleteTask: (id) => {
    commit({
      type: 'DELETE_TASK',
      id,
      timestamp: Date.now(),
    });
  },

  moveTask: (id, newStatus) => {
    commit({
      type: 'MOVE_TASK',
      id,
      newStatus,
      timestamp: Date.now(),
    });
  },

  reorderTasks: (projectId, reorderedTasks) => {
    const statusById: Record<string, TaskStatus> = {};
    for (const task of reorderedTasks) {
      statusById[task.id] = task.status;
    }
    commit({
      type: 'REORDER_TASKS',
      projectId,
      orderedTaskIds: reorderedTasks.map((t) => t.id),
      statusById,
      timestamp: Date.now(),
    });
  },

  moveAndReorderTask: (activeId, overId, projectId) => {
    commit({
      type: 'MOVE_AND_REORDER_TASK',
      activeId,
      overId,
      projectId,
      timestamp: Date.now(),
    });
  },

  addProject: (name, color, customId, description, deadline) => {
    const id = createEntityId();
    const now = Date.now();
    const newProject: Project = {
      id,
      name,
      color,
      customId,
      description,
      deadline,
      updatedAt: now,
    };
    commit({
      type: 'ADD_PROJECT',
      project: newProject,
      timestamp: now,
    });
    return id;
  },

  updateProject: (id, name, color, background, customId, description, deadline) => {
    commit({
      type: 'UPDATE_PROJECT',
      id,
      patch: {
        name,
        color,
        background,
        customId,
        description,
        deadline,
      },
      timestamp: Date.now(),
    });
  },

  moveAllTasks: (sourceProjectId, targetProjectId) => {
    commit({
      type: 'MOVE_ALL_TASKS',
      sourceProjectId,
      targetProjectId,
      timestamp: Date.now(),
    });
  },

  prioritizeTasks: (projectId, columnStatus) => {
    commit({
      type: 'PRIORITIZE_TASKS',
      projectId,
      columnStatus,
      timestamp: Date.now(),
    });
  },

  deleteProject: (id, transferTasksToProjectId) => {
    commit({
      type: 'DELETE_PROJECT',
      id,
      transferTasksToProjectId,
      timestamp: Date.now(),
    });
  },

  reorderProjects: (activeId, overId) => {
    commit({
      type: 'REORDER_PROJECTS',
      activeId,
      overId,
    });
  },

  upsertTag: (name, color) => {
    const cleanName = normalizeTagName(name);
    if (!cleanName) return;
    commit({
      type: 'UPSERT_TAG',
      tag: {
        id: createEntityId(),
        name: cleanName,
        color,
      },
      timestamp: Date.now(),
    });
  },

  renameTag: (oldName, newName, color, updateColor) => {
    commit({
      type: 'RENAME_TAG',
      oldName,
      newName,
      color,
      updateColor,
      timestamp: Date.now(),
    });
  },

  deleteTag: (name) => {
    commit({
      type: 'DELETE_TAG',
      name,
      timestamp: Date.now(),
    });
  },
});
