import type { KanbanState } from '../types/kanban';
import type { CommitOperation } from './kanbanSlice';
import {
  validateImportedState,
  type LanguageCode,
  type PersistedKanbanData,
} from './operations';

export interface SettingsSlice {
  language: LanguageCode;
  lastOpenedProject: string | null;
  setLanguage: (lang: LanguageCode) => void;
  setLastOpenedProject: (id: string | null) => void;
  exportState: () => string;
  importState: (stateJson: string) => boolean;
}

export const createSettingsSlice = (
  commit: CommitOperation,
  get: () => KanbanState,
  initialState: Pick<PersistedKanbanData, 'language' | 'lastOpenedProject'>,
  syncFromStorage?: () => void
): SettingsSlice => ({
  language: initialState.language,
  lastOpenedProject: initialState.lastOpenedProject,

  setLanguage: (lang) => {
    commit({
      type: 'SET_LANGUAGE',
      language: lang,
    });
  },

  setLastOpenedProject: (id) => {
    commit({
      type: 'SET_LAST_OPENED_PROJECT',
      projectId: id,
    });
  },

  exportState: () => {
    syncFromStorage?.();
    const { tasks, projects, tags, language, lastOpenedProject } = get();
    return JSON.stringify({ tasks, projects, tags, language, lastOpenedProject }, null, 2);
  },

  importState: (stateJson) => {
    const validated = validateImportedState(stateJson);
    if (!validated) return false;
    commit({
      type: 'IMPORT_STATE',
      state: validated,
      timestamp: Date.now(),
    });
    return true;
  },
});
