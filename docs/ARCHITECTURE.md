# Architecture

## 1. Tech Stack & Build Configuration

- **Framework**: React 19, TypeScript (`~6.0.2`), Vite 8 (`base: '/KanbanLocal/'` in [vite.config.ts](../vite.config.ts))
- **Styling**: Tailwind CSS v4 (`@tailwindcss/vite`) + custom surface/motion utilities in [src/index.css](../src/index.css)
- **State**: Zustand 5 (`useKanbanStore`, `useDragStore`, `useToastStore`, `useThemeStore`)
- **Routing**: `HashRouter` in [src/App.tsx](../src/App.tsx)
- **DnD**: `@dnd-kit/core` + `@dnd-kit/sortable` + `@dnd-kit/utilities`
- **i18n**: `i18next` + `react-i18next` ([src/i18n.ts](../src/i18n.ts))
- **Testing**: Vitest (`unit` and `storybook` projects in [vite.config.ts](../vite.config.ts)) and Playwright ([playwright.config.ts](../playwright.config.ts))

---

## 2. Core Data Model (`src/types/kanban.ts`)

- `Task`: `{ id, title, projectId, status: 'TODO' | 'IN_PROGRESS' | 'DONE', description?, tags?, links?, deadline?, archived?, createdAt?, updatedAt?, archivedAt?, priority?, isUrgent?, isImportant? }`
- `Project`: `{ id, name, color, background?: { type: 'theme' | 'solid' | 'image' | 'custom', value }, customId?, description?, deadline?, updatedAt? }`
- `PersistedKanbanData` ([src/store/operations.ts](../src/store/operations.ts)): `{ tasks, projects, language: 'en' | 'fr' | 'ja' | 'es', lastOpenedProject: string | null }`

---

## 3. Multi-Tab Delta State Sync

Zustand's default `persist` middleware is **not** used. Instead, persistence uses an **atomic rebase-on-commit** engine so background, throttled, or suspended Chrome tabs never overwrite newer changes from other tabs.

### Files
- [src/store/operations.ts](../src/store/operations.ts): Pure `applyOperation(state, op)` reducer for all 15 `KanbanOperation` types + `validateImportedState`. Returns the exact `state` reference on no-ops (e.g., updating a deleted task, redundant `SET_LANGUAGE` / `SET_LAST_OPENED_PROJECT`, or `MOVE_ALL_TASKS` / `DELETE_PROJECT` targeting a deleted board).
- [src/store/storageSync.ts](../src/store/storageSync.ts): `createStorageSyncEngine` managing `PersistedEnvelope` (`{ state, version, meta: { revision, updatedAt, updatedBy, recentOpIds } }`).
- [src/store/useKanbanStore.ts](../src/store/useKanbanStore.ts): Creates `kanbanSyncEngine`, loads initial state, wires `createKanbanSlice` + `createSettingsSlice`, and attaches cross-tab listeners on startup.

### Commit Flow & Fast Path
1. `commit(op)` reads `raw = localStorage.getItem('kanban-local-storage')`.
2. **Fast path** (`hasLoaded && raw === lastRawSnapshot`): `localStorage` has not changed since this tab's last load/commit -> skips `JSON.parse` completely and applies `op` onto `lastKnownState` + `lastHeadMeta`.
3. **Rebase path** (`raw !== lastRawSnapshot`): parses the latest `HEAD` envelope from `localStorage`, prunes `unconfirmedOps`, and applies only the semantic `op` onto `HEAD.state`.
4. Writes updated `PersistedEnvelope`, updates `lastRawSnapshot` and `lastHeadMeta`, pushes to `unconfirmedOps` (up to `MAX_UNCONFIRMED_OPS = 32`), and broadcasts `STATE_UPDATED` over `BroadcastChannel('kanban-local-sync')`.

### Event Listeners & Race Recovery
- **Events (no polling)**: `BroadcastChannel('kanban-local-sync')`, `window` `storage`, `window` `focus`, `window` `pageshow`, and `document` `visibilitychange` (`visible`).
- **Fast skip**: `syncFromStorage()` returns `null` immediately when `raw === lastRawSnapshot`.
- **Same-revision race recovery**: If two tabs read the exact same revision concurrently and the second overwrites the first, the first tab detects its `opId` is missing from `head.meta.recentOpIds` (within `UNCONFIRMED_TTL_MS = 5000` and `MAX_REPLAY_RETRIES = 3`) and replays the op once onto `HEAD`.

---

## 4. `localStorage` Keys

| Key | Purpose | Owner |
| :--- | :--- | :--- |
| `kanban-local-storage` | Main tasks, projects, language, last opened board + sync `meta` | [src/store/storageSync.ts](../src/store/storageSync.ts) |
| `personal-kanban-theme` | Theme mode (`system` \| `light` \| `dark`), synced via `storage` event | [src/hooks/useTheme.ts](../src/hooks/useTheme.ts) |
| `sidebar_collapsed` | Desktop sidebar collapsed state | [src/components/Layout/Layout.tsx](../src/components/Layout/Layout.tsx) |
| `kanban_task_modal_expanded` | Task modal expanded/two-column layout preference | [src/components/Board/TaskModal.tsx](../src/components/Board/TaskModal.tsx) |
| `global_view_mode` | Global View mode (`list` \| `projects`) | [src/views/GlobalView.tsx](../src/views/GlobalView.tsx) |
| `global_list_sort` | Global View table sort field & direction | [src/views/GlobalView.tsx](../src/views/GlobalView.tsx) |
| `matrix_status_filter` | Eisenhower Matrix status filter | [src/views/MatrixView.tsx](../src/views/MatrixView.tsx) |

---

## 5. Routing & Navigation

Defined in [src/App.tsx](../src/App.tsx) using `HashRouter`:
- `/` -> `HomeView` (lazy-loaded; wrapped in `RedirectGuard`, which redirects once on startup to `/project/:lastOpenedProject` if valid)
- `/?action=new-project` -> opens `CreateProjectModal` in `HomeView`
- `/project/:id` -> `BoardView` (supports `?task=<taskId>` deep-linking to open `TaskModal`)
- `/global` -> `GlobalView`
- `/matrix` -> `MatrixView`

---

## 6. Drag-and-Drop Architecture

- **Board tasks** ([src/views/BoardView.tsx](../src/views/BoardView.tsx)): Single `DndContext` with `PointerSensor` (5px distance) & `KeyboardSensor`. Handles intra-column reordering, cross-column moves (`moveAndReorderTask`), and cross-project drops onto sidebar project items (`useDragStore` + `data-project-drop-id`).
- **Sidebar & Home project reordering**: Separate `DndContext` instances in [src/components/Layout/Sidebar.tsx](../src/components/Layout/Sidebar.tsx) and [src/views/HomeView.tsx](../src/views/HomeView.tsx) calling `reorderProjects`.
- **Eisenhower Matrix** ([src/views/MatrixView.tsx](../src/views/MatrixView.tsx)): `DndContext` dropping tasks onto priority quadrants or the unassigned inbox via `updateTask`.

---

## 7. Performance Architecture

- **Targeted selectors**: `Layout`, `MobileHeader`, `Sidebar`, `SortableSidebarProject`, `BoardHeader`, `TaskModal`, and views subscribe to primitive values or `useShallow` ID arrays rather than the full store, preventing task auto-saves from re-rendering unrelated UI.
- **Memoization boundaries**: `Sidebar`, `SortableSidebarProject`, `BoardHeader` (custom comparator ignoring `project.updatedAt`), `Column`, `TaskCard`, `TaskCardVisual`, `TaskModal`'s sub-editors (`TaskDescriptionEditor`, `TaskPrioritySelector`, `TaskTagsEditor`, `TaskLinksEditor`), and `MarkdownPreview` are wrapped in `React.memo`, with stable `useCallback` / `useMemo` props from `BoardView` and `TaskModal`.
- **Unmounted closed modals**: `TaskModal`, `EditProjectModal`, and `ProjectArchiveModal` unmount their inner content 160ms after closing so closed modals perform zero store subscriptions or list filtering.
- **Deferred editor metrics & GPU compositing**: `TaskDescriptionEditor` uses `useDeferredValue` with a single-pass loop (no `.split()` allocations) for word/line stats, and [src/components/ui/Modal.tsx](../src/components/ui/Modal.tsx) keeps `backdrop-blur-xs` only on the backdrop (not on the opaque modal box) to eliminate per-keystroke GPU re-blur.
