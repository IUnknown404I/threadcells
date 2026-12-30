# ThreadCells console

This React and TypeScript app is packaged with the Python server. See
[Quick Setup](../QUICK_SETUP.md) for a complete install or the
[operator guide](../docs/WEB_UI.md) for the controls.

## Run a development build

Prepare an isolated Linux development account as described in
[DEVELOPMENT.md](../DEVELOPMENT.md). From the repository root, start the API
in one terminal and keep it on loopback. Use only disposable data for testing.

```bash
uv run --locked threadcells-server --help
uv run --locked threadcells-server
```

In a second terminal, run the following commands from this `web` directory.

```bash
npm ci
npm run build:docs
npm run dev
```

Open `http://localhost:5173`. Vite proxies API requests and terminal
WebSockets to `http://127.0.0.1:9889`. Set `CAO_API_URL` before starting Vite to
use another isolated backend. Settings pages and the documentation reader stay
in the client router. The dev server forwards real actions to the chosen API.

## Trace an interaction

| Area | Code and contract |
| --- | --- |
| Navigation | `src/App.tsx` handles history and lazy routes. `PrimaryNavigation` exposes six destinations. Settings and Docs support deep links. |
| Home and Agents | `DashboardHome` and `AgentPanel` use paged summaries in `src/uiReadModels.ts`. Keep stable row keys and preserve expanded sessions across refreshes. |
| Queue and History | `InteractionHistoryDrawer` uses separate cursors and cancellation via `useInteractionFeed`. Search is a read-only POST. Keep user-entered terms out of URLs. |
| Inbox | `InboxPanel` requests the most recent messages. A submitted message can still be waiting for delivery. Preserve drafts across refreshes and failed sends. |
| Terminal | `TerminalView` loads xterm.js on demand. Check focus, paste and resizing in a real browser. |
| Flows, statistics and settings | `FlowsPanel`, `UsageStatistics` and `ControlPlaneSettings` load independently. Preserve unknown usage values and operator authorization checks. |
| Transport and state | `src/api.ts` defines API types and requests. `src/store.ts` holds shared Zustand state. |
| Text and layout | `src/i18n/catalogs.ts` contains English and Russian labels. Tailwind and `src/index.css` define shared navigation, responsive layouts and focus styles. |

## Verify the result

From `web`, run Vitest, check translations and build the packaged console.
The build regenerates `public/docs-bundle.json`, runs TypeScript and replaces
`../src/cli_agent_orchestrator/web_ui/`. Edit the sources for any changes.

```bash
npm test
npm run audit:i18n
npm run build
npx playwright install chromium
npm run test:e2e:primary-navigation
npm run test:e2e:session-creation
npm run test:e2e:interaction-history-p1
npm run test:e2e:usage-statistics-p1
npm run test:e2e:touch-scroll
npm run test:e2e:render-stability
```

These browser scenarios start local fixture servers. Use `npm run` to list
other checks. Exercise narrow screens, keyboard-only interaction, long names,
stale responses, missing data and server errors. Check both languages, including
after browser Back and reload. For deployment, use the verified package from
[Installation](../docs/INSTALLATION.md).
