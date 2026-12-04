# KanbanLocal

KanbanLocal is a static, local-first Single Page Application designed as a simple alternative to standard todo lists. The application does not utilize a backend database, API, or external storage. All user configurations, tasks, and project definitions are saved locally in the browser via `localStorage` with an atomic delta-based multi-tab synchronization engine (`BroadcastChannel` + `storage` events).

## Project Status

This project is in alpha development and is maintained as a hobby. There is no guarantee of long-term maintenance or future updates. Users should consult the latest commit history to determine if the project is still actively maintained.

## Privacy and Security

While the application executes entirely within the local web browser environment, it is hosted on GitHub Pages. No guarantee is made regarding the security of the GitHub Pages platform, nor can it be verified that GitHub Pages does not execute traffic analysis or collect user telemetry.

## Internationalization

The application supports English, French, Japanese, and Spanish languages. Translations are managed programmatically and may contain semantic or syntax errors.

## Project Structure and Technologies

- Framework: React with TypeScript (via Vite)
- Styling: Tailwind CSS v4
- State Management: Zustand (with custom atomic delta sync over `localStorage` & `BroadcastChannel`)
- Drag and Drop: @dnd-kit/core
- Icons: Lucide React
- Routing: react-router-dom
- Tests: Vitest & Playwright
- Isolation: Storybook

## Documentation

- [AGENTS.md](AGENTS.md) — Quick-lookup guide and rules for coding agents
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) — Data model, multi-tab sync engine, routing, DnD, and performance
- [docs/CODEBASE_MAP.md](docs/CODEBASE_MAP.md) — File-by-file directory index
- [docs/FEATURES.md](docs/FEATURES.md) — Feature inventory mapped to code and tests
- [DESIGN.md](DESIGN.md) & [PRODUCT.md](PRODUCT.md) — Design tokens and product context

## Installation and Execution

Clone the repository and install the dependencies:

```bash
npm install
```

To run the application locally in development mode:

```bash
npm run dev
```

To run unit tests:

```bash
npm run test:unit
```

To execute the end-to-end test suite:

```bash
npx playwright test tests/task-autosave.spec.ts tests/multi-tab-sync.spec.ts --project=chromium
```

To run the Storybook components library:

```bash
npm run storybook
```

To compile the production build:

```bash
npm run build
```
