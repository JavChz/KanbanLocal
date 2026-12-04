# AGENTS.md — Quick Guide for Coding Agents

Local-first, offline-only Kanban SPA (React 19 + TypeScript + Vite + Tailwind CSS v4 + Zustand + `@dnd-kit`). No backend or API; all state lives in browser `localStorage` with multi-tab delta synchronization.

## Commands (PowerShell / Shell)

> On Windows PowerShell 5.1, chain commands with `;` (not `&&`).

| Command | Purpose |
| :--- | :--- |
| `npm run dev` | Start Vite dev server at `http://localhost:5173/KanbanLocal/` |
| `npm run lint` | Run ESLint (`eslint.config.js`, includes React 19 hooks rules) |
| `npm run build` | Typecheck (`tsc -b`) + production build (`vite build`) |
| `npm run test:unit` | Run Vitest unit tests (`vitest run --project unit`) |
| `npx playwright test tests/task-autosave.spec.ts tests/multi-tab-sync.spec.ts --project=chromium --reporter=list` | Run Playwright Chromium E2E tests |
| `npm run storybook` | Launch Storybook on port `6006` |

## Where to Edit (Quick Lookup)

| Task | Primary Files |
| :--- | :--- |
| Add/modify `Task` or `Project` fields | [src/types/kanban.ts](src/types/kanban.ts), [src/store/operations.ts](src/store/operations.ts) (`applyOperation`, `validateImportedState`), [src/store/kanbanSlice.ts](src/store/kanbanSlice.ts) |
| Change persistence, multi-tab sync, or storage schema | [src/store/storageSync.ts](src/store/storageSync.ts), [src/store/operations.ts](src/store/operations.ts), [src/store/useKanbanStore.ts](src/store/useKanbanStore.ts) |
| Edit board columns, cards, or drag-and-drop | [src/views/BoardView.tsx](src/views/BoardView.tsx), [src/components/Board/Column.tsx](src/components/Board/Column.tsx), [src/components/Board/TaskCard.tsx](src/components/Board/TaskCard.tsx), [src/store/useDragStore.ts](src/store/useDragStore.ts) |
| Edit Task Modal & auto-save behavior | [src/components/Board/TaskModal.tsx](src/components/Board/TaskModal.tsx), [src/components/Board/TaskTagsEditor.tsx](src/components/Board/TaskTagsEditor.tsx), [src/components/Board/TaskLinksEditor.tsx](src/components/Board/TaskLinksEditor.tsx), [src/components/Board/TaskPrioritySelector.tsx](src/components/Board/TaskPrioritySelector.tsx) |
| Edit Markdown toolbar, multi-line prefixes, or preview | [src/components/Board/TaskDescriptionEditor.tsx](src/components/Board/TaskDescriptionEditor.tsx), [src/utils/markdown.ts](src/utils/markdown.ts), [src/components/ui/MarkdownPreview.tsx](src/components/ui/MarkdownPreview.tsx) |
| Edit board settings, backgrounds, or archive | [src/components/Board/EditProjectModal.tsx](src/components/Board/EditProjectModal.tsx), [src/components/Board/ProjectBackgroundSelector.tsx](src/components/Board/ProjectBackgroundSelector.tsx), [src/components/Board/ProjectArchiveModal.tsx](src/components/Board/ProjectArchiveModal.tsx) |
| Edit Home, Global, or Eisenhower Matrix views | [src/views/HomeView.tsx](src/views/HomeView.tsx), [src/views/GlobalView.tsx](src/views/GlobalView.tsx), [src/views/MatrixView.tsx](src/views/MatrixView.tsx) |
| Edit app shell, sidebar, modals, or shortcuts | [src/components/Layout/Layout.tsx](src/components/Layout/Layout.tsx), [src/components/Layout/Sidebar.tsx](src/components/Layout/Sidebar.tsx), [src/components/ui/Modal.tsx](src/components/ui/Modal.tsx), [src/hooks/useKeyboardShortcuts.ts](src/hooks/useKeyboardShortcuts.ts) |
| Add translations (`en`, `fr`, `ja`, `es`) | [src/i18n.ts](src/i18n.ts) |
| Change theme, colors, or glass/card CSS | [src/hooks/useTheme.ts](src/hooks/useTheme.ts), [src/utils/colors.ts](src/utils/colors.ts), [src/index.css](src/index.css) |
| Update unit or E2E tests | [src/store/__tests__/storageSync.test.ts](src/store/__tests__/storageSync.test.ts), [src/utils/__tests__/markdown.test.ts](src/utils/__tests__/markdown.test.ts), [tests/task-autosave.spec.ts](tests/task-autosave.spec.ts), [tests/multi-tab-sync.spec.ts](tests/multi-tab-sync.spec.ts) |

## Critical Rules & Pitfalls

1. **Strict TypeScript (`tsconfig.app.json`)**: `verbatimModuleSyntax: true`, `noUnusedLocals: true`, `noUnusedParameters: true`, `erasableSyntaxOnly: true`. Always use `import type` for type-only imports; avoid TS `enum` and constructor parameter properties.
2. **React 19 ESLint Rules (`eslint.config.js`)**: Never call `setState` synchronously inside `useEffect`, and never read or write `ref.current` during render. For open/close state transitions, use render-time `prevOpen` comparisons or `useEffect` timeouts.
3. **Zustand Selector Discipline (Performance)**: Never call bare `useKanbanStore()` in layout, sidebar, or card components. Use targeted primitive selectors (`useKanbanStore((s) => ...)`) or `useShallow` from `zustand/react/shallow` returning primitive arrays (`string[]`), and keep `memo` boundaries intact.
4. **Never Bypass `applyOperation` / `storageSync`**: All persisted mutations must flow through `KanbanOperation` in [src/store/operations.ts](src/store/operations.ts) and `kanbanSyncEngine.commit` in [src/store/storageSync.ts](src/store/storageSync.ts). Preserve the top-level `{ state: { tasks, projects, language, lastOpenedProject }, version }` shape in `localStorage` key `kanban-local-storage` for backward compatibility and E2E seeding.
5. **Modal GPU & Auto-Save Contracts**:
   - Keep `TEXT_AUTOSAVE_DEBOUNCE_MS = 400` and synchronous flush-on-close in `TaskModal.tsx` (verified by `tests/task-autosave.spec.ts`).
   - Do not add `backdrop-filter` (`backdrop-blur-*` / `.glass-panel`) onto the inner modal dialog container in [src/components/ui/Modal.tsx](src/components/ui/Modal.tsx); keep blur only on the backdrop to avoid per-keystroke GPU re-blur.
6. **Further Docs**:
   - [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) — data model, multi-tab delta sync, performance, routing, DnD
   - [docs/CODEBASE_MAP.md](docs/CODEBASE_MAP.md) — full file-by-file directory index
   - [docs/FEATURES.md](docs/FEATURES.md) — feature inventory mapped to code & tests
   - [DESIGN.md](DESIGN.md) & [PRODUCT.md](PRODUCT.md) — visual design tokens and product guardrails
