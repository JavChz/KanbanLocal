import { create } from 'zustand';
import i18n from '../i18n';
import type { KanbanState } from '../types/kanban';
import { createKanbanSlice } from './kanbanSlice';
import type { KanbanOperation, PersistedKanbanData } from './operations';
import { createSettingsSlice } from './settingsSlice';
import { createStorageSyncEngine } from './storageSync';
import { toast } from './useToastStore';

let syncListenerCleanup: (() => void) | null = null;

export const kanbanSyncEngine = createStorageSyncEngine({
  onRemoteUpdate: (nextState) => {
    useKanbanStore.setState(nextState);
  },
  onPersistError: () => {
    if (typeof window !== 'undefined') {
      toast.error(
        i18n.t(
          'storage_quota_error',
          'Failed to save changes: browser storage is full.'
        )
      );
    }
  },
});

const initialState = kanbanSyncEngine.loadInitialState();

export const useKanbanStore = create<KanbanState>()((set, get) => {
  const commit = (op: KanbanOperation): PersistedKanbanData => {
    const result = kanbanSyncEngine.commit(op);
    if (result.changed || result.syncedFromStorage) {
      set(result.state);
    }
    return result.state;
  };

  return {
    ...createKanbanSlice(commit, initialState),
    ...createSettingsSlice(commit, get, initialState, () => {
      kanbanSyncEngine.syncFromStorage();
    }),
  };
});

if (typeof window !== 'undefined') {
  syncListenerCleanup = kanbanSyncEngine.attachListeners();
}

export function disposeKanbanSync(): void {
  syncListenerCleanup?.();
  syncListenerCleanup = null;
}
