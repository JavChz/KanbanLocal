import {
  applyOperation,
  createEntityId,
  DEFAULT_PERSISTED_DATA,
  type KanbanOperation,
  type LanguageCode,
  type PersistedKanbanData,
} from './operations';
import type { TagDefinition } from '../types/kanban';
import { isTagColor, normalizeTagName } from '../utils/tags';

export const STORAGE_KEY = 'kanban-local-storage';
export const SYNC_CHANNEL_NAME = 'kanban-local-sync';
export const MAX_RECENT_OP_IDS = 64;
export const UNCONFIRMED_TTL_MS = 5000;
export const MAX_REPLAY_RETRIES = 3;
const MAX_UNCONFIRMED_OPS = 32;

export interface SyncMeta {
  revision: number;
  updatedAt: number;
  updatedBy: string;
  recentOpIds: string[];
}

export interface PersistedEnvelope {
  state: PersistedKanbanData;
  version: number;
  meta: SyncMeta;
}

export interface ParseEnvelopeResult {
  valid: boolean;
  envelope: PersistedEnvelope | null;
}

export interface SyncChannelMessage {
  type: 'STATE_UPDATED';
  revision: number;
  tabId: string;
}

export interface SyncChannelLike {
  addEventListener: (
    type: 'message',
    listener: (event: { data: unknown }) => void
  ) => void;
  removeEventListener: (
    type: 'message',
    listener: (event: { data: unknown }) => void
  ) => void;
  postMessage: (message: SyncChannelMessage) => void;
  close: () => void;
}

export interface StorageLike {
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
}

export interface CommitResult {
  state: PersistedKanbanData;
  changed: boolean;
  syncedFromStorage: boolean;
}

export interface StorageSyncOptions {
  storageKey?: string;
  channelName?: string;
  storage?: StorageLike | null;
  createChannel?: (name: string) => SyncChannelLike | null;
  tabId?: string;
  now?: () => number;
  onRemoteUpdate?: (state: PersistedKanbanData, meta: SyncMeta) => void;
  onPersistError?: (error: unknown) => void;
}

export interface StorageSyncEngine {
  readonly tabId: string;
  loadInitialState: () => PersistedKanbanData;
  commit: (op: KanbanOperation) => CommitResult;
  syncFromStorage: () => PersistedKanbanData | null;
  attachListeners: () => () => void;
  getRevision: () => number;
  getUnconfirmedCount: () => number;
}

interface UnconfirmedOpEntry {
  opId: string;
  op: KanbanOperation;
  revision: number;
  committedAt: number;
  retries: number;
}

function isValidLanguage(value: unknown): value is LanguageCode {
  return value === 'en' || value === 'fr' || value === 'ja' || value === 'es';
}

function createDefaultEnvelope(): PersistedEnvelope {
  return {
    state: {
      tasks: [],
      projects: [],
      tags: [],
      language: DEFAULT_PERSISTED_DATA.language,
      lastOpenedProject: DEFAULT_PERSISTED_DATA.lastOpenedProject,
    },
    version: 0,
    meta: {
      revision: 0,
      updatedAt: 0,
      updatedBy: 'init',
      recentOpIds: [],
    },
  };
}

export function parsePersistedEnvelope(raw: string | null): ParseEnvelopeResult {
  if (raw === null) {
    return { valid: true, envelope: createDefaultEnvelope() };
  }

  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') {
      return { valid: false, envelope: null };
    }

    const root = parsed as Record<string, unknown>;
    if (!root.state || typeof root.state !== 'object') {
      return { valid: false, envelope: null };
    }

    const rawState = root.state as Record<string, unknown>;
    if (rawState.tasks !== undefined && !Array.isArray(rawState.tasks)) {
      return { valid: false, envelope: null };
    }
    if (rawState.projects !== undefined && !Array.isArray(rawState.projects)) {
      return { valid: false, envelope: null };
    }
    if (rawState.tags !== undefined && !Array.isArray(rawState.tags)) {
      return { valid: false, envelope: null };
    }

    const parsedTags: TagDefinition[] = [];
    if (Array.isArray(rawState.tags)) {
      for (const item of rawState.tags) {
        if (!item || typeof item !== 'object') continue;
        const record = item as Record<string, unknown>;
        if (typeof record.name !== 'string') continue;
        const cleanName = normalizeTagName(record.name);
        if (!cleanName) continue;
        parsedTags.push({
          id: typeof record.id === 'string' && record.id ? record.id : createEntityId(),
          name: cleanName,
          color: isTagColor(record.color) ? record.color : undefined,
        });
      }
    }

    const state: PersistedKanbanData = {
      tasks: Array.isArray(rawState.tasks) ? rawState.tasks : [],
      projects: Array.isArray(rawState.projects) ? rawState.projects : [],
      tags: parsedTags,
      language: isValidLanguage(rawState.language) ? rawState.language : 'en',
      lastOpenedProject:
        typeof rawState.lastOpenedProject === 'string'
          ? rawState.lastOpenedProject
          : null,
    };

    const version =
      typeof root.version === 'number' && Number.isFinite(root.version)
        ? root.version
        : 0;

    let meta: SyncMeta = {
      revision: 0,
      updatedAt: 0,
      updatedBy: 'legacy',
      recentOpIds: [],
    };

    if (root.meta && typeof root.meta === 'object') {
      const rawMeta = root.meta as Record<string, unknown>;
      meta = {
        revision:
          typeof rawMeta.revision === 'number' && Number.isFinite(rawMeta.revision)
            ? rawMeta.revision
            : 0,
        updatedAt:
          typeof rawMeta.updatedAt === 'number' && Number.isFinite(rawMeta.updatedAt)
            ? rawMeta.updatedAt
            : 0,
        updatedBy:
          typeof rawMeta.updatedBy === 'string' ? rawMeta.updatedBy : 'legacy',
        recentOpIds: Array.isArray(rawMeta.recentOpIds)
          ? rawMeta.recentOpIds
              .filter((id): id is string => typeof id === 'string')
              .slice(-MAX_RECENT_OP_IDS)
          : [],
      };
    }

    return {
      valid: true,
      envelope: { state, version, meta },
    };
  } catch (error) {
    console.error('Failed to parse persisted kanban state:', error);
    return { valid: false, envelope: null };
  }
}

function getDefaultStorage(): StorageLike | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
  } catch {
    // Ignore storage access errors
  }
  return null;
}

function defaultCreateChannel(name: string): SyncChannelLike | null {
  try {
    if (typeof BroadcastChannel === 'function') {
      return new BroadcastChannel(name);
    }
  } catch {
    // Ignore environments where BroadcastChannel is unavailable
  }
  return null;
}

function isReplayableOp(op: KanbanOperation): boolean {
  return op.type !== 'IMPORT_STATE' && op.type !== 'SET_LAST_OPENED_PROJECT';
}

export function createStorageSyncEngine(
  options: StorageSyncOptions = {}
): StorageSyncEngine {
  const storageKey = options.storageKey ?? STORAGE_KEY;
  const channelName = options.channelName ?? SYNC_CHANNEL_NAME;
  const storage = options.storage !== undefined ? options.storage : getDefaultStorage();
  const createChannel = options.createChannel ?? defaultCreateChannel;
  const tabId = options.tabId ?? createEntityId();
  const now = options.now ?? (() => Date.now());
  const onRemoteUpdate = options.onRemoteUpdate;
  const onPersistError = options.onPersistError;

  let lastRawSnapshot: string | null = null;
  let localRevision = 0;
  let lastVersion = 0;
  let lastKnownState: PersistedKanbanData = { ...DEFAULT_PERSISTED_DATA };
  let lastHeadMeta: SyncMeta = {
    revision: 0,
    updatedAt: 0,
    updatedBy: 'init',
    recentOpIds: [],
  };
  let hasLoaded = false;
  let unconfirmedOps: UnconfirmedOpEntry[] = [];
  let channel: SyncChannelLike | null = null;

  const pruneUnconfirmedOps = (meta: SyncMeta, currentTime: number) => {
    const recentSet = new Set(meta.recentOpIds);
    unconfirmedOps = unconfirmedOps.filter((entry) => {
      if (currentTime - entry.committedAt > UNCONFIRMED_TTL_MS) {
        return false;
      }
      if (recentSet.has(entry.opId)) {
        return false;
      }
      if (meta.updatedBy === tabId && entry.revision <= meta.revision) {
        return false;
      }
      if (meta.revision > entry.revision + MAX_RECENT_OP_IDS - 1) {
        return false;
      }
      return true;
    });
  };

  const broadcastUpdate = (revision: number) => {
    if (!channel) return;
    try {
      channel.postMessage({
        type: 'STATE_UPDATED',
        revision,
        tabId,
      });
    } catch {
      // Ignore broadcast errors (e.g. closed channel)
    }
  };

  const writeEnvelope = (envelope: PersistedEnvelope): string | null => {
    if (!storage) return null;
    try {
      const serialized = JSON.stringify(envelope);
      storage.setItem(storageKey, serialized);
      return serialized;
    } catch (error) {
      onPersistError?.(error);
      return null;
    }
  };

  const loadInitialState = (): PersistedKanbanData => {
    if (!storage) {
      return lastKnownState;
    }

    let raw: string | null;
    try {
      raw = storage.getItem(storageKey);
    } catch (error) {
      console.error('Failed to read kanban storage:', error);
      return lastKnownState;
    }

    const parsed = parsePersistedEnvelope(raw);
    if (!parsed.valid || !parsed.envelope) {
      return lastKnownState;
    }

    lastRawSnapshot = raw;
    localRevision = parsed.envelope.meta.revision;
    lastVersion = parsed.envelope.version;
    lastKnownState = parsed.envelope.state;
    lastHeadMeta = parsed.envelope.meta;
    hasLoaded = true;
    return lastKnownState;
  };

  const commit = (op: KanbanOperation): CommitResult => {
    let raw: string | null = null;
    let storageReadable = Boolean(storage);
    if (storage) {
      try {
        raw = storage.getItem(storageKey);
      } catch (error) {
        storageReadable = false;
        onPersistError?.(error);
      }
    }

    const syncedFromStorage = storageReadable && (!hasLoaded || raw !== lastRawSnapshot);
    const parsed =
      storageReadable && syncedFromStorage
        ? parsePersistedEnvelope(raw)
        : { valid: false, envelope: null };

    const headEnvelope: PersistedEnvelope = syncedFromStorage
      ? parsed.valid && parsed.envelope
        ? parsed.envelope
        : {
            state: lastKnownState,
            version: lastVersion,
            meta: {
              revision: localRevision,
              updatedAt: 0,
              updatedBy: tabId,
              recentOpIds: [],
            },
          }
      : {
          state: lastKnownState,
          version: lastVersion,
          meta: lastHeadMeta,
        };

    const currentTime = now();
    if (!syncedFromStorage || (parsed.valid && parsed.envelope)) {
      pruneUnconfirmedOps(headEnvelope.meta, currentTime);
    }

    const nextState = applyOperation(headEnvelope.state, op);

    if (nextState === headEnvelope.state) {
      if (syncedFromStorage && parsed.valid && parsed.envelope) {
        lastRawSnapshot = raw;
        localRevision = headEnvelope.meta.revision;
        lastVersion = headEnvelope.version;
        lastKnownState = headEnvelope.state;
        lastHeadMeta = headEnvelope.meta;
        hasLoaded = true;
      }
      return {
        state: headEnvelope.state,
        changed: false,
        syncedFromStorage,
      };
    }

    const opId = createEntityId();
    const nextRevision = headEnvelope.meta.revision + 1;
    const nextRecentOpIds = [...headEnvelope.meta.recentOpIds, opId].slice(
      -MAX_RECENT_OP_IDS
    );

    const nextEnvelope: PersistedEnvelope = {
      state: nextState,
      version: headEnvelope.version,
      meta: {
        revision: nextRevision,
        updatedAt: currentTime,
        updatedBy: tabId,
        recentOpIds: nextRecentOpIds,
      },
    };

    if (storage && storageReadable) {
      const serialized = writeEnvelope(nextEnvelope);
      if (serialized === null) {
        if (syncedFromStorage && parsed.valid && parsed.envelope) {
          lastRawSnapshot = raw;
          localRevision = headEnvelope.meta.revision;
          lastVersion = headEnvelope.version;
          lastKnownState = headEnvelope.state;
          lastHeadMeta = headEnvelope.meta;
          hasLoaded = true;
        }
        return {
          state: headEnvelope.state,
          changed: false,
          syncedFromStorage,
        };
      }
      lastRawSnapshot = serialized;
    }

    localRevision = nextRevision;
    lastVersion = nextEnvelope.version;
    lastKnownState = nextState;
    lastHeadMeta = nextEnvelope.meta;
    hasLoaded = true;

    unconfirmedOps.push({
      opId,
      op,
      revision: nextRevision,
      committedAt: currentTime,
      retries: 0,
    });
    if (unconfirmedOps.length > MAX_UNCONFIRMED_OPS) {
      unconfirmedOps = unconfirmedOps.slice(-MAX_UNCONFIRMED_OPS);
    }

    broadcastUpdate(nextRevision);

    return {
      state: nextState,
      changed: true,
      syncedFromStorage,
    };
  };

  const syncFromStorage = (): PersistedKanbanData | null => {
    if (!storage) return null;

    let raw: string | null;
    try {
      raw = storage.getItem(storageKey);
    } catch (error) {
      console.error('Failed to read kanban storage during sync:', error);
      return null;
    }

    if (raw === lastRawSnapshot) {
      return null;
    }

    const parsed = parsePersistedEnvelope(raw);
    if (!parsed.valid || !parsed.envelope) {
      return null;
    }

    const head = parsed.envelope;
    const currentTime = now();

    if (raw === null) {
      unconfirmedOps = [];
    } else {
      pruneUnconfirmedOps(head.meta, currentTime);
    }

    if (raw !== null && head.meta.updatedBy !== tabId && unconfirmedOps.length > 0) {
      const droppedOps = unconfirmedOps.filter(
        (entry) => entry.retries < MAX_REPLAY_RETRIES && isReplayableOp(entry.op)
      );

      if (droppedOps.length > 0) {
        let mergedState = head.state;
        const appliedEntries: UnconfirmedOpEntry[] = [];

        for (const entry of droppedOps) {
          const next = applyOperation(mergedState, entry.op);
          if (next !== mergedState) {
            mergedState = next;
            appliedEntries.push(entry);
          }
        }

        if (mergedState !== head.state && appliedEntries.length > 0) {
          const nextRevision = head.meta.revision + 1;
          const nextRecentOpIds = [
            ...head.meta.recentOpIds,
            ...appliedEntries.map((entry) => entry.opId),
          ].slice(-MAX_RECENT_OP_IDS);

          const nextEnvelope: PersistedEnvelope = {
            state: mergedState,
            version: head.version,
            meta: {
              revision: nextRevision,
              updatedAt: currentTime,
              updatedBy: tabId,
              recentOpIds: nextRecentOpIds,
            },
          };

          const serialized = writeEnvelope(nextEnvelope);
          if (serialized !== null) {
            const appliedIds = new Set(appliedEntries.map((e) => e.opId));
            unconfirmedOps = unconfirmedOps
              .filter((entry) => appliedIds.has(entry.opId))
              .map((entry) => ({
                ...entry,
                revision: nextRevision,
                retries: entry.retries + 1,
              }));

            lastRawSnapshot = serialized;
            localRevision = nextRevision;
            lastVersion = nextEnvelope.version;
            lastKnownState = mergedState;
            lastHeadMeta = nextEnvelope.meta;
            hasLoaded = true;

            broadcastUpdate(nextRevision);
            onRemoteUpdate?.(mergedState, nextEnvelope.meta);
            return mergedState;
          }
        } else {
          // Dropped ops were already absorbed or became no-ops (e.g. target deleted)
          const droppedIds = new Set(droppedOps.map((e) => e.opId));
          unconfirmedOps = unconfirmedOps.filter((entry) => !droppedIds.has(entry.opId));
        }
      }
    }

    lastRawSnapshot = raw;
    localRevision = head.meta.revision;
    lastVersion = head.version;
    lastKnownState = head.state;
    lastHeadMeta = head.meta;
    hasLoaded = true;

    onRemoteUpdate?.(head.state, head.meta);
    return head.state;
  };

  const attachListeners = (): (() => void) => {
    const cleanups: Array<() => void> = [];

    const bc = createChannel(channelName);
    if (bc) {
      channel = bc;
      const handleMessage = (event: { data: unknown }) => {
        const data = event?.data as Partial<SyncChannelMessage> | undefined;
        if (data?.type === 'STATE_UPDATED' && data.tabId !== tabId) {
          syncFromStorage();
        }
      };
      bc.addEventListener('message', handleMessage);
      cleanups.push(() => {
        bc.removeEventListener('message', handleMessage);
        bc.close();
        if (channel === bc) {
          channel = null;
        }
      });
    }

    if (typeof window !== 'undefined') {
      const handleStorage = (event: StorageEvent) => {
        if (event.key === storageKey || event.key === null) {
          syncFromStorage();
        }
      };
      const handleFocus = () => {
        syncFromStorage();
      };
      const handlePageShow = () => {
        syncFromStorage();
      };

      window.addEventListener('storage', handleStorage);
      window.addEventListener('focus', handleFocus);
      window.addEventListener('pageshow', handlePageShow);

      cleanups.push(() => {
        window.removeEventListener('storage', handleStorage);
        window.removeEventListener('focus', handleFocus);
        window.removeEventListener('pageshow', handlePageShow);
      });
    }

    if (typeof document !== 'undefined') {
      const handleVisibilityChange = () => {
        if (document.visibilityState === 'visible') {
          syncFromStorage();
        }
      };
      document.addEventListener('visibilitychange', handleVisibilityChange);
      cleanups.push(() => {
        document.removeEventListener('visibilitychange', handleVisibilityChange);
      });
    }

    return () => {
      for (const cleanup of cleanups) {
        cleanup();
      }
    };
  };

  return {
    tabId,
    loadInitialState,
    commit,
    syncFromStorage,
    attachListeners,
    getRevision: () => localRevision,
    getUnconfirmedCount: () => unconfirmedOps.length,
  };
}
