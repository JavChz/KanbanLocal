# Codebase Map

Quick index of every source and test file in `src/` and `tests/`.

## Entry & Config
- [index.html](../index.html) — HTML entry with pre-hydration theme/booting class script
- [src/main.tsx](../src/main.tsx) — React root mount + clears `.booting` class after first frames
- [src/App.tsx](../src/App.tsx) — `HashRouter`, lazy view routes, `ShortcutManager`, `RedirectGuard`, `useThemeSync`
- [src/i18n.ts](../src/i18n.ts) — `i18next` configuration and translations (`en`, `fr`, `ja`, `es`)
- [src/index.css](../src/index.css) — Tailwind CSS v4 tokens, `.glass-panel`/`.glass-card`/`.glass-input`, background image layers, animations
- [src/types/kanban.ts](../src/types/kanban.ts) — Core `Task`, `Project`, `ProjectBackground`, `TaskStatus`, `TaskPriority`, and `KanbanState` types

## State (`src/store/`)
- [src/store/operations.ts](../src/store/operations.ts) — `KanbanOperation` union, pure `applyOperation` delta reducer, `validateImportedState`
- [src/store/storageSync.ts](../src/store/storageSync.ts) — `createStorageSyncEngine`, fast-path + rebase `commit`, `BroadcastChannel` & window event sync, race recovery
- [src/store/kanbanSlice.ts](../src/store/kanbanSlice.ts) — Task & project actions dispatching `KanbanOperation`s
- [src/store/settingsSlice.ts](../src/store/settingsSlice.ts) — `setLanguage`, `setLastOpenedProject`, `exportState`, `importState`
- [src/store/useKanbanStore.ts](../src/store/useKanbanStore.ts) — Bound Zustand store `useKanbanStore`, `kanbanSyncEngine`, `disposeKanbanSync`
- [src/store/useDragStore.ts](../src/store/useDragStore.ts) — Ephemeral drag state for cross-project sidebar drops
- [src/store/useToastStore.ts](../src/store/useToastStore.ts) — Global toast queue (`toast.info/success/warning/error`) with pause/resume timers

## Views (`src/views/`)
- [src/views/HomeView.tsx](../src/views/HomeView.tsx) — Project cards grid, `HomeStats`, `CreateProjectModal`, project drag-reorder
- [src/views/BoardView.tsx](../src/views/BoardView.tsx) — Single-board 3-column Kanban, `@dnd-kit` drag-and-drop, modals (`TaskModal`, `EditProjectModal`, `ProjectArchiveModal`)
- [src/views/GlobalView.tsx](../src/views/GlobalView.tsx) — Cross-project task table/column view with search, filters, and persisted sorting
- [src/views/MatrixView.tsx](../src/views/MatrixView.tsx) — Interactive 4-quadrant Eisenhower Matrix with DnD prioritization and quick-add

## Components (`src/components/`)

### Board (`src/components/Board/`)
- `BoardHeader.tsx` — Project title/code/description banner, Sort by Priority, Archive badge, Edit button (`memo`)
- `Column.tsx` — Droppable status column (`TODO`/`IN_PROGRESS`/`DONE`), `SortableContext`, top/bottom `ColumnTaskComposer` (`memo`)
- `ColumnHeader.tsx` — Column title/count, quick add, column prioritize, archive-all-done trigger
- `ColumnTaskComposer.tsx` — Inline new-task title input
- `AddTaskButton.tsx` — Bottom column add-task button
- `TaskCard.tsx` — `TaskCardVisual` + `useSortable` `TaskCard` wrapper (`memo`)
- `TaskModal.tsx` — Auto-saving task detail modal (400ms debounced title/desc, immediate metadata, expanded mode, unmount-on-close)
- `TaskDescriptionEditor.tsx` — Write/Preview Markdown editor, toolbar, `applyLinePrefixToSelection`, deferred single-pass stats (`memo`)
- `TaskPrioritySelector.tsx` — 4-quadrant Eisenhower priority picker (`memo`)
- `TaskTagsEditor.tsx` — Tag pills add/remove editor (`memo`)
- `TaskLinksEditor.tsx` — URL links add/remove editor (`memo`)
- `EditProjectModal.tsx` — Edit project metadata, background, bulk task transfer, and delete-with-transfer (unmount-on-close)
- `ProjectBackgroundSelector.tsx` — Theme / Solid / Bundled Image / Custom URL selector
- `ProjectArchiveModal.tsx` — Searchable/sortable archived tasks browser with restore & delete (unmount-on-close)

### Layout (`src/components/Layout/`)
- `Layout.tsx` — App shell, primitive background selectors, collapsible sidebar, `SettingsModal`, `ToastContainer`
- `Sidebar.tsx` — Navigation links, sortable project list (`SortableSidebarProject`), cross-project drag targets (`memo`)
- `MobileHeader.tsx` — Responsive mobile top bar with project-colored `AppLogo`
- `RedirectGuard.tsx` — Startup redirect from `/` to last opened project
- `SettingsModal.tsx` — Tabbed settings shell (`preferences`, `export`, `import`, `usage`, `about`)
- `SettingsModal/PreferencesTab.tsx` — Theme & language controls
- `SettingsModal/LanguageSelector.tsx` — Language dropdown (`en`, `fr`, `ja`, `es`)
- `SettingsModal/ExportTab.tsx` — Selective board JSON backup download
- `SettingsModal/ImportTab.tsx` — JSON upload dropzone & paste import
- `SettingsModal/ShortcutsTab.tsx` — Keyboard shortcuts reference
- `SettingsModal/AboutTab.tsx` — App info & license tab
- `SettingsModal/SettingsFeedbackBanner.tsx` — Success/error banner for import/export

### Home, Global & UI
- `src/components/Home/HomeStats.tsx` — Total/completed/progress/project summary cards
- `src/components/Home/ProjectCard.tsx` — `ProjectCardContent` + `SortableProjectCard`
- `src/components/Home/CreateProjectModal.tsx` — New project creation modal
- `src/components/Global/GlobalFilterToolbar.tsx` — Search, status/project/priority filters, view toggle
- `src/components/Global/GlobalTaskTable.tsx` — Sortable cross-project task table
- `src/components/Global/GlobalProjectColumns.tsx` — Cross-project grouped columns view
- `src/components/ui/` — Reusable primitives (`AppLogo`, `Button`, `ColorPicker`, `ConfirmModal`, `Input`, `MarkdownPreview`, `Modal`, `PriorityBadge`, `Select`, `ShortcutRow`, `StatusBadge`, `Textarea`, `ThemeToggle`, `ToastContainer`) + `*.stories.tsx`

## Hooks & Utils
- [src/hooks/useTheme.ts](../src/hooks/useTheme.ts) — `useTheme`, `useThemeSync` (with `prefers-color-scheme` and cross-tab `storage` sync)
- [src/hooks/useProjectBackground.ts](../src/hooks/useProjectBackground.ts) — Pre-decodes and applies `document.body` background styles/classes
- [src/hooks/useKeyboardShortcuts.ts](../src/hooks/useKeyboardShortcuts.ts) — Global `Ctrl/Cmd + Alt + H/G/M/S/N` shortcuts
- [src/utils/markdown.ts](../src/utils/markdown.ts) — `stripMarkdown`, `getChecklistProgress`, `getDeadlineState`, `applyLinePrefixToSelection`
- [src/utils/priority.ts](../src/utils/priority.ts) — `PRIORITY_CONFIG`, `getPriorityFromFlags`, `getFlagsFromPriority`, `prioritizeTasksByEisenhower`
- [src/utils/colors.ts](../src/utils/colors.ts) — Static 40-color Tailwind v4 map (`COLOR_MAP`, `getColorStyles`, `resolveProjectColorVar`)
- [src/utils/projectUtils.ts](../src/utils/projectUtils.ts) — `getRandomProjectColor`, `getProjectStatus`, `getRelativeTimeString`
- [src/utils/backgrounds.ts](../src/utils/backgrounds.ts) — Bundled background image imports (`BACKGROUND_IMAGES`)

## Tests
- [src/store/__tests__/storageSync.test.ts](../src/store/__tests__/storageSync.test.ts) — Vitest unit tests for delta ops, multi-tab rebase, race recovery, fast path, legacy/corrupt JSON
- [src/utils/__tests__/markdown.test.ts](../src/utils/__tests__/markdown.test.ts) — Vitest unit tests for `applyLinePrefixToSelection`
- [tests/task-autosave.spec.ts](../tests/task-autosave.spec.ts) — Playwright E2E tests for `TaskModal` auto-save & multi-line checklist toggling
- [tests/multi-tab-sync.spec.ts](../tests/multi-tab-sync.spec.ts) — Playwright E2E tests for live multi-tab sync, stale-tab rebasing, and concurrent modal editing
- [tests/kanban.spec.ts](../tests/kanban.spec.ts) — Legacy E2E suite (currently `test.describe.skip`)
