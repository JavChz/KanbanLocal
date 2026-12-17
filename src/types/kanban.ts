export type TaskStatus = 'TODO' | 'IN_PROGRESS' | 'DONE';

export type TaskPriority =
  | 'urgent_important'
  | 'not_urgent_important'
  | 'urgent_not_important'
  | 'not_urgent_not_important'
  | 'none';

export interface Task {
  id: string;
  title: string;
  projectId: string;
  status: TaskStatus;
  description?: string;
  tags?: string[];
  links?: string[];
  deadline?: string;       // Deadline date (YYYY-MM-DD)
  archived?: boolean;      // Archiving status
  createdAt?: number;      // Timestamp of creation
  updatedAt?: number;      // Timestamp of last modification
  archivedAt?: number;     // Timestamp when task was archived
  priority?: TaskPriority; // Eisenhower Priority level
  isUrgent?: boolean;      // Direct urgency flag
  isImportant?: boolean;   // Direct importance flag
}

export interface ProjectBackground {
  type: 'theme' | 'solid' | 'image' | 'custom';
  value: string;
}

export interface Project {
  id: string;
  name: string;
  color: string; // Tailwind class identifier, e.g., 'blue-500'
  background?: ProjectBackground;
  customId?: string;       // Custom project board ID/key
  description?: string;    // Subtitle / description of focus
  deadline?: string;       // Deadline date (YYYY-MM-DD)
  updatedAt?: number;      // Timestamp of last modification
}

export interface TagDefinition {
  id: string;
  name: string;
  color?: string;
}

export interface PersistedKanbanData {
  tasks: Task[];
  projects: Project[];
  tags: TagDefinition[];
  language: 'en' | 'fr' | 'ja' | 'es';
  lastOpenedProject: string | null;
}

export interface KanbanState extends PersistedKanbanData {
  // Core Actions
  addTask: (task: Omit<Task, 'id'>, position?: 'top' | 'bottom') => void;
  updateTask: (id: string, updatedFields: Partial<Omit<Task, 'id'>>) => void;
  deleteTask: (id: string) => void;
  moveTask: (id: string, newStatus: TaskStatus) => void;
  reorderTasks: (projectId: string, tasks: Task[]) => void;
  moveAndReorderTask: (activeId: string, overId: string, projectId: string) => void;
  moveAllTasks: (sourceProjectId: string, targetProjectId: string) => void;
  prioritizeTasks: (projectId: string, columnStatus?: TaskStatus) => void;
  
  // Project Actions
  addProject: (name: string, color: string, customId?: string, description?: string, deadline?: string) => string;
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

  // Tag Actions
  upsertTag: (name: string, color?: string) => void;
  renameTag: (oldName: string, newName: string, color?: string, updateColor?: boolean) => void;
  deleteTag: (name: string) => void;
  
  // Settings / Globals
  setLanguage: (lang: 'en' | 'fr' | 'ja' | 'es') => void;
  setLastOpenedProject: (id: string | null) => void;
  importState: (stateJson: string) => boolean;
  exportState: () => string;
}
