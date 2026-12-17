import { describe, expect, it, vi } from 'vitest';
import type { Project, Task } from '../../types/kanban';
import {
  applyOperation,
  DEFAULT_PERSISTED_DATA,
  validateImportedState,
  type PersistedKanbanData,
} from '../operations';
import {
  createStorageSyncEngine,
  parsePersistedEnvelope,
  STORAGE_KEY,
  type StorageLike,
  type SyncChannelLike,
  type SyncChannelMessage,
} from '../storageSync';

function makeMemoryStorage(initial?: Record<string, string>): StorageLike & {
  data: Map<string, string>;
  setCalls: number;
} {
  const data = new Map<string, string>(Object.entries(initial ?? {}));
  return {
    data,
    setCalls: 0,
    getItem(key: string) {
      return data.get(key) ?? null;
    },
    setItem(key: string, value: string) {
      this.setCalls += 1;
      data.set(key, value);
    },
  };
}

function makeMockChannelHub() {
  const channels = new Set<{
    name: string;
    listeners: Set<(event: { data: unknown }) => void>;
    closed: boolean;
  }>();

  const createChannel = (name: string): SyncChannelLike => {
    const entry = {
      name,
      listeners: new Set<(event: { data: unknown }) => void>(),
      closed: false,
    };
    channels.add(entry);

    return {
      addEventListener(_type, listener) {
        entry.listeners.add(listener);
      },
      removeEventListener(_type, listener) {
        entry.listeners.delete(listener);
      },
      postMessage(message: SyncChannelMessage) {
        if (entry.closed) return;
        for (const peer of channels) {
          if (peer !== entry && !peer.closed && peer.name === entry.name) {
            for (const listener of peer.listeners) {
              listener({ data: message });
            }
          }
        }
      },
      close() {
        entry.closed = true;
        channels.delete(entry);
      },
    };
  };

  return { createChannel };
}

function makeProject(id: string, name = `Project ${id}`): Project {
  return {
    id,
    name,
    color: 'blue-500',
    updatedAt: 1000,
  };
}

function makeTask(id: string, projectId = 'proj-1', overrides: Partial<Task> = {}): Task {
  return {
    id,
    title: `Task ${id}`,
    projectId,
    status: 'TODO',
    tags: [],
    links: [],
    createdAt: 1000,
    ...overrides,
  };
}

function seedStorage(
  storage: StorageLike,
  state: Partial<PersistedKanbanData> = {}
) {
  const fullState: PersistedKanbanData = {
    ...DEFAULT_PERSISTED_DATA,
    ...state,
  };
  storage.setItem(
    STORAGE_KEY,
    JSON.stringify({
      state: fullState,
      version: 0,
    })
  );
}

describe('storageSync and delta operations', () => {
  it('preserves Tab B deletions and additions when stale Tab A commits a new task (exact bug scenario)', () => {
    const storage = makeMemoryStorage();
    seedStorage(storage, {
      projects: [makeProject('proj-1')],
      tasks: [makeTask('t1'), makeTask('t2'), makeTask('t3')],
      lastOpenedProject: 'proj-1',
    });

    // Notice: no channel or window listeners connected between Tab A and Tab B!
    const tabA = createStorageSyncEngine({ storage, tabId: 'tab-a', createChannel: () => null });
    const tabB = createStorageSyncEngine({ storage, tabId: 'tab-b', createChannel: () => null });

    tabA.loadInitialState();
    tabB.loadInitialState();

    // 1. Tab A makes a change first
    tabA.commit({
      type: 'UPDATE_TASK',
      id: 't1',
      patch: { title: 'T1 edited by A' },
      timestamp: 2000,
    });

    // 2. Tab B deletes t2 and t3, and adds t4
    tabB.commit({ type: 'DELETE_TASK', id: 't2', timestamp: 3000 });
    tabB.commit({ type: 'DELETE_TASK', id: 't3', timestamp: 3001 });
    tabB.commit({
      type: 'ADD_TASK',
      task: makeTask('t4', 'proj-1', { title: 'Added in Tab B' }),
      position: 'bottom',
      timestamp: 3002,
    });

    // 3. Stale Tab A (which never received any sync events) adds t5
    const resultA = tabA.commit({
      type: 'ADD_TASK',
      task: makeTask('t5', 'proj-1', { title: 'Added in Tab A' }),
      position: 'bottom',
      timestamp: 4000,
    });

    expect(resultA.changed).toBe(true);
    expect(resultA.syncedFromStorage).toBe(true);
    expect(resultA.state.tasks.map((t) => t.id)).toEqual(['t1', 't4', 't5']);
    expect(resultA.state.tasks.find((t) => t.id === 't1')?.title).toBe('T1 edited by A');

    // Persisted storage matches
    const parsed = parsePersistedEnvelope(storage.getItem(STORAGE_KEY));
    expect(parsed.valid).toBe(true);
    expect(parsed.envelope?.state.tasks.map((t) => t.id)).toEqual(['t1', 't4', 't5']);
  });

  it('merges concurrent updates to different fields of the same task across unsynced tabs', () => {
    const storage = makeMemoryStorage();
    seedStorage(storage, {
      projects: [makeProject('proj-1')],
      tasks: [makeTask('t1', 'proj-1', { title: 'Shared Task', description: '' })],
    });

    const tabA = createStorageSyncEngine({ storage, tabId: 'tab-a', createChannel: () => null });
    const tabB = createStorageSyncEngine({ storage, tabId: 'tab-b', createChannel: () => null });
    tabA.loadInitialState();
    tabB.loadInitialState();

    tabA.commit({
      type: 'UPDATE_TASK',
      id: 't1',
      patch: { tags: ['frontend'] },
      timestamp: 2000,
    });

    const resultB = tabB.commit({
      type: 'UPDATE_TASK',
      id: 't1',
      patch: { description: 'Written in Tab B' },
      timestamp: 2500,
    });

    expect(resultB.state.tasks[0]).toMatchObject({
      id: 't1',
      title: 'Shared Task',
      tags: ['frontend'],
      description: 'Written in Tab B',
    });
  });

  it('does not resurrect a task deleted in another tab when a stale tab updates it', () => {
    const storage = makeMemoryStorage();
    seedStorage(storage, {
      projects: [makeProject('proj-1')],
      tasks: [makeTask('t1'), makeTask('t2')],
    });

    const tabA = createStorageSyncEngine({ storage, tabId: 'tab-a', createChannel: () => null });
    const tabB = createStorageSyncEngine({ storage, tabId: 'tab-b', createChannel: () => null });
    tabA.loadInitialState();
    tabB.loadInitialState();

    tabB.commit({ type: 'DELETE_TASK', id: 't1', timestamp: 2000 });

    const resultA = tabA.commit({
      type: 'UPDATE_TASK',
      id: 't1',
      patch: { title: 'Should not resurrect' },
      timestamp: 3000,
    });

    expect(resultA.changed).toBe(false);
    expect(resultA.syncedFromStorage).toBe(true);
    expect(resultA.state.tasks.map((t) => t.id)).toEqual(['t2']);
  });

  it('preserves deletions and concurrent additions during stale REORDER_TASKS and MOVE_AND_REORDER_TASK', () => {
    const storage = makeMemoryStorage();
    seedStorage(storage, {
      projects: [makeProject('proj-1')],
      tasks: [makeTask('t1'), makeTask('t2'), makeTask('t3')],
    });

    const tabA = createStorageSyncEngine({ storage, tabId: 'tab-a', createChannel: () => null });
    const tabB = createStorageSyncEngine({ storage, tabId: 'tab-b', createChannel: () => null });
    tabA.loadInitialState();
    tabB.loadInitialState();

    // Tab B deletes t2 and adds t4
    tabB.commit({ type: 'DELETE_TASK', id: 't2', timestamp: 2000 });
    tabB.commit({
      type: 'ADD_TASK',
      task: makeTask('t4'),
      position: 'bottom',
      timestamp: 2001,
    });

    // Stale Tab A reorders using its old [t3, t2, t1] list
    const reorderResult = tabA.commit({
      type: 'REORDER_TASKS',
      projectId: 'proj-1',
      orderedTaskIds: ['t3', 't2', 't1'],
      timestamp: 3000,
    });

    expect(reorderResult.state.tasks.map((t) => t.id)).toEqual(['t3', 't1', 't4']);

    // Stale move-and-reorder onto a task deleted in Tab B becomes a safe no-op
    const staleMove = applyOperation(reorderResult.state, {
      type: 'MOVE_AND_REORDER_TASK',
      activeId: 't1',
      overId: 't2',
      projectId: 'proj-1',
      timestamp: 4000,
    });
    expect(staleMove).toBe(reorderResult.state);
  });

  it('prevents orphaning tasks when target project was deleted in another tab', () => {
    const storage = makeMemoryStorage();
    seedStorage(storage, {
      projects: [makeProject('proj-1'), makeProject('proj-2')],
      tasks: [makeTask('t1', 'proj-1')],
    });

    const tabA = createStorageSyncEngine({ storage, tabId: 'tab-a', createChannel: () => null });
    const tabB = createStorageSyncEngine({ storage, tabId: 'tab-b', createChannel: () => null });
    tabA.loadInitialState();
    tabB.loadInitialState();

    tabB.commit({ type: 'DELETE_PROJECT', id: 'proj-2', timestamp: 2000 });

    const moveAllResult = tabA.commit({
      type: 'MOVE_ALL_TASKS',
      sourceProjectId: 'proj-1',
      targetProjectId: 'proj-2',
      timestamp: 3000,
    });
    expect(moveAllResult.changed).toBe(false);
    expect(moveAllResult.state.tasks[0].projectId).toBe('proj-1');

    const updateTaskResult = tabA.commit({
      type: 'UPDATE_TASK',
      id: 't1',
      patch: { projectId: 'proj-2', title: 'Moved?' },
      timestamp: 3100,
    });
    expect(updateTaskResult.state.tasks[0].projectId).toBe('proj-1');
    expect(updateTaskResult.state.tasks[0].title).toBe('Moved?');

    const deleteWithMissingTransfer = tabA.commit({
      type: 'DELETE_PROJECT',
      id: 'proj-1',
      transferTasksToProjectId: 'proj-2',
      timestamp: 3200,
    });
    expect(deleteWithMissingTransfer.changed).toBe(false);
    expect(deleteWithMissingTransfer.state.projects.map((p) => p.id)).toEqual(['proj-1']);
    expect(deleteWithMissingTransfer.state.tasks).toHaveLength(1);
    expect(deleteWithMissingTransfer.state.tasks[0].projectId).toBe('proj-1');
  });

  it('syncs live between tabs over BroadcastChannel', () => {
    const storage = makeMemoryStorage();
    seedStorage(storage, {
      projects: [makeProject('proj-1')],
      tasks: [makeTask('t1')],
    });

    const hub = makeMockChannelHub();
    const onRemoteA = vi.fn();
    const onRemoteB = vi.fn();

    const tabA = createStorageSyncEngine({
      storage,
      tabId: 'tab-a',
      createChannel: hub.createChannel,
      onRemoteUpdate: onRemoteA,
    });
    const tabB = createStorageSyncEngine({
      storage,
      tabId: 'tab-b',
      createChannel: hub.createChannel,
      onRemoteUpdate: onRemoteB,
    });

    tabA.loadInitialState();
    tabB.loadInitialState();
    const detachA = tabA.attachListeners();
    const detachB = tabB.attachListeners();

    tabB.commit({
      type: 'ADD_TASK',
      task: makeTask('t2', 'proj-1', { title: 'Live synced' }),
      position: 'bottom',
      timestamp: 2000,
    });

    expect(onRemoteA).toHaveBeenCalledTimes(1);
    expect(onRemoteA.mock.calls[0][0].tasks.map((t: Task) => t.id)).toEqual(['t1', 't2']);
    expect(onRemoteB).not.toHaveBeenCalled();

    detachA();
    detachB();
  });

  it('recovers and replays an unconfirmed op overwritten by a same-millisecond write race', () => {
    const storage = makeMemoryStorage();
    seedStorage(storage, {
      projects: [makeProject('proj-1')],
      tasks: [makeTask('t1')],
    });

    const hub = makeMockChannelHub();
    const onRemoteA = vi.fn();
    const onRemoteB = vi.fn();

    const tabA = createStorageSyncEngine({
      storage,
      tabId: 'tab-a',
      createChannel: hub.createChannel,
      now: () => 5000,
      onRemoteUpdate: onRemoteA,
    });
    const tabB = createStorageSyncEngine({
      storage,
      tabId: 'tab-b',
      createChannel: hub.createChannel,
      now: () => 5000,
      onRemoteUpdate: onRemoteB,
    });

    tabA.loadInitialState();
    tabB.loadInitialState();
    const detachA = tabA.attachListeners();
    const detachB = tabB.attachListeners();

    // Tab A commits opA (revision 1)
    tabA.commit({
      type: 'ADD_TASK',
      task: makeTask('from-a', 'proj-1', { title: 'From A' }),
      position: 'bottom',
      timestamp: 5000,
    });
    expect(tabA.getUnconfirmedCount()).toBe(1);

    // Simulate another process overwriting storage at the exact same revision 1 without opA in recentOpIds
    storage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        state: {
          projects: [makeProject('proj-1')],
          tasks: [makeTask('t1'), makeTask('from-b', 'proj-1', { title: 'From B' })],
          language: 'en',
          lastOpenedProject: null,
        },
        version: 0,
        meta: {
          revision: 1,
          updatedAt: 5000,
          updatedBy: 'tab-b',
          recentOpIds: ['op-from-b'],
        },
      })
    );

    // Tab A receives sync notification -> detects 'from-a' opId is missing -> replays once onto HEAD!
    const synced = tabA.syncFromStorage();
    expect(synced?.tasks.map((t) => t.id)).toEqual(['t1', 'from-b', 'from-a']);

    // Tab B received Tab A's broadcast and converged cleanly without an infinite replay loop
    expect(onRemoteB).toHaveBeenCalledTimes(2);
    const finalParsed = parsePersistedEnvelope(storage.getItem(STORAGE_KEY));
    expect(finalParsed.envelope?.state.tasks.map((t) => t.id)).toEqual(['t1', 'from-b', 'from-a']);
    expect(finalParsed.envelope?.meta.revision).toBe(2);

    detachA();
    detachB();
  });

  it('hydrates legacy { state, version: 0 } format and tolerates corrupted JSON', () => {
    const storage = makeMemoryStorage({
      [STORAGE_KEY]: JSON.stringify({
        state: {
          projects: [makeProject('p1')],
          tasks: [makeTask('t1', 'p1')],
          language: 'es',
          lastOpenedProject: 'p1',
        },
        version: 0,
      }),
    });

    const engine = createStorageSyncEngine({ storage, tabId: 'tab-a', createChannel: () => null });
    const initial = engine.loadInitialState();
    expect(initial.language).toBe('es');
    expect(initial.tasks).toHaveLength(1);

    // Corrupt storage externally: syncFromStorage ignores it safely and does not crash or wipe
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    storage.setItem(STORAGE_KEY, '{corrupted json');
    expect(engine.syncFromStorage()).toBeNull();
    errorSpy.mockRestore();

    // Next commit rebases onto lastKnownState cleanly
    const result = engine.commit({
      type: 'ADD_TASK',
      task: makeTask('t2', 'p1'),
      position: 'bottom',
      timestamp: 2000,
    });
    expect(result.state.tasks.map((t) => t.id)).toEqual(['t1', 't2']);
  });

  it('skips storage writes on no-op settings updates and handles IMPORT_STATE cleanly', () => {
    const storage = makeMemoryStorage();
    seedStorage(storage, {
      projects: [makeProject('p1')],
      tasks: [makeTask('t1', 'p1')],
      language: 'en',
      lastOpenedProject: 'p1',
    });

    const engine = createStorageSyncEngine({ storage, tabId: 'tab-a', createChannel: () => null });
    engine.loadInitialState();
    const initialWrites = storage.setCalls;

    const noopLang = engine.commit({ type: 'SET_LANGUAGE', language: 'en' });
    const noopProj = engine.commit({ type: 'SET_LAST_OPENED_PROJECT', projectId: 'p1' });
    const missingProj = engine.commit({ type: 'SET_LAST_OPENED_PROJECT', projectId: 'missing' });

    expect(noopLang.changed).toBe(false);
    expect(noopProj.changed).toBe(false);
    expect(missingProj.changed).toBe(false);
    expect(storage.setCalls).toBe(initialWrites);

    const imported = validateImportedState(
      JSON.stringify({
        projects: [makeProject('p2', 'Imported')],
        tasks: [makeTask('t99', 'p2', { updatedAt: 9999 })],
        language: 'fr',
        lastOpenedProject: 'p2',
      })
    );
    expect(imported).not.toBeNull();

    const importResult = engine.commit({
      type: 'IMPORT_STATE',
      state: imported!,
      timestamp: 5000,
    });
    expect(importResult.changed).toBe(true);
    expect(importResult.state.language).toBe('fr');
    expect(importResult.state.projects.map((p) => p.id)).toEqual(['p2']);
    expect(importResult.state.tasks[0].updatedAt).toBe(9999);
  });

  it('skips JSON.parse on consecutive single-tab commits and rebases when another tab writes', () => {
    const storage = makeMemoryStorage();
    seedStorage(storage, {
      projects: [makeProject('p1')],
      tasks: [makeTask('t1', 'p1', { title: 'Initial' })],
    });

    const tabA = createStorageSyncEngine({ storage, tabId: 'tab-a', createChannel: () => null });
    const tabB = createStorageSyncEngine({ storage, tabId: 'tab-b', createChannel: () => null });
    tabA.loadInitialState();
    tabB.loadInitialState();

    const parseSpy = vi.spyOn(JSON, 'parse');

    tabA.commit({
      type: 'UPDATE_TASK',
      id: 't1',
      patch: { title: 'Edit 1' },
      timestamp: 2000,
    });
    tabA.commit({
      type: 'UPDATE_TASK',
      id: 't1',
      patch: { description: 'Edit 2' },
      timestamp: 2100,
    });

    expect(parseSpy).not.toHaveBeenCalled();

    // Another tab writes directly to storage -> next commit in Tab A parses and rebases
    tabB.commit({
      type: 'ADD_TASK',
      task: makeTask('t2', 'p1', { title: 'From Tab B' }),
      position: 'bottom',
      timestamp: 2200,
    });

    parseSpy.mockClear();
    const rebased = tabA.commit({
      type: 'UPDATE_TASK',
      id: 't1',
      patch: { tags: ['fast'] },
      timestamp: 2300,
    });

    expect(parseSpy).toHaveBeenCalledTimes(1);
    expect(rebased.syncedFromStorage).toBe(true);
    expect(rebased.state.tasks.map((t) => t.id)).toEqual(['t1', 't2']);
    expect(rebased.state.tasks[0]).toMatchObject({
      title: 'Edit 1',
      description: 'Edit 2',
      tags: ['fast'],
    });
  });

  it('supports UPSERT_TAG, RENAME_TAG cascade/merge, DELETE_TAG, and legacy IMPORT_STATE', () => {
    const storage = makeMemoryStorage();
    seedStorage(storage, {
      projects: [makeProject('p1')],
      tasks: [
        makeTask('t1', 'p1', { tags: ['api', 'urgent'] }),
        makeTask('t2', 'p1', { tags: ['API', 'backend'] }),
      ],
      tags: [{ id: 'tag-1', name: 'api', color: 'blue' }],
    });

    const tabA = createStorageSyncEngine({ storage, tabId: 'tab-a', createChannel: () => null });
    const tabB = createStorageSyncEngine({ storage, tabId: 'tab-b', createChannel: () => null });
    tabA.loadInitialState();
    tabB.loadInitialState();

    // Upsert new colored tag in Tab A
    const upsertRes = tabA.commit({
      type: 'UPSERT_TAG',
      tag: { id: 'tag-2', name: '#Frontend', color: 'emerald' },
      timestamp: 2000,
    });
    expect(upsertRes.state.tags).toEqual([
      { id: 'tag-1', name: 'api', color: 'blue' },
      { id: 'tag-2', name: 'Frontend', color: 'emerald' },
    ]);

    // Rename 'api' -> 'backend' in Tab B (merges & deduplicates on t2, promotes target)
    const renameRes = tabB.commit({
      type: 'RENAME_TAG',
      oldName: 'api',
      newName: 'backend',
      color: 'indigo',
      updateColor: true,
      timestamp: 3000,
    });
    expect(renameRes.syncedFromStorage).toBe(true);
    expect(renameRes.state.tags).toEqual([
      { id: 'tag-1', name: 'backend', color: 'indigo' },
      { id: 'tag-2', name: 'Frontend', color: 'emerald' },
    ]);
    expect(renameRes.state.tasks.find((t) => t.id === 't1')?.tags).toEqual(['backend', 'urgent']);
    expect(renameRes.state.tasks.find((t) => t.id === 't2')?.tags).toEqual(['backend']);

    // Delete 'backend' cascades across tasks and managed tags
    const deleteRes = tabA.commit({
      type: 'DELETE_TAG',
      name: 'backend',
      timestamp: 4000,
    });
    expect(deleteRes.state.tags).toEqual([{ id: 'tag-2', name: 'Frontend', color: 'emerald' }]);
    expect(deleteRes.state.tasks.find((t) => t.id === 't1')?.tags).toEqual(['urgent']);
    expect(deleteRes.state.tasks.find((t) => t.id === 't2')?.tags).toEqual([]);

    // Legacy backup JSON without `tags` validates cleanly with tags: []
    const legacyImported = validateImportedState(
      JSON.stringify({
        projects: [makeProject('p1')],
        tasks: [makeTask('t1', 'p1', { tags: ['legacy'] })],
        language: 'en',
        lastOpenedProject: 'p1',
      })
    );
    expect(legacyImported?.tags).toEqual([]);
  });
});
