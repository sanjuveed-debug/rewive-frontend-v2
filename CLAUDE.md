# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

Rewive front end — a React/TypeScript dashboard ("Accountability Layer" product) with 6 screens: Command Center, Create an Agent, Runs & Actions, Decision Ledger, People & Agents, and Outcomes. It calls the real Rewive FP&A FastAPI backend directly (no mock server) at `VITE_API_BASE_URL`, default `https://rewive-backend.jollymushroom-0ce515bf.eastus.azurecontainerapps.io`.

## Commands

```bash
npm run dev      # Vite dev server (:5173)
npm run build    # tsc -b && vite build (type-checks, then builds to dist/)
npm run lint     # eslint .
npm run preview  # Preview the production build
```

There is no test suite configured. Requires Node.js 20.19+ or 22.12+ (Vite 8).

## Architecture

**Auth:** `src/api/auth.ts` holds session storage helpers (`getToken`, `getCurrentUser`, `setSession`, `clearSession`) backed by `localStorage` (`rewive_auth` key). `src/api/useLogin.ts` calls `POST /api/auth/login` and stores the returned token/user. `src/components/layout/RequireAuth.tsx` redirects to `/login` when no token is present. `src/api/client.ts`'s axios interceptor attaches `Authorization: Bearer <token>` to every request and clears the session + redirects to `/login` on a 401.

**Data flow:** every screen is wired to the real backend through TanStack Query. There is no hardcoded UI data and no mock server — each `src/api/<domain>.ts` module fetches from the real FastAPI routes (`/api/kpis`, `/api/tasks`, `/api/alerts`, `/api/reports`, `/api/agents`, `/api/users`, `/api/tools`, etc.) and adapts the response into the shapes defined in `src/api/types.ts`.

Several screen concepts (Decisions, Pulse, Leaderboard, Runs) don't exist as first-class entities in the backend — they're derived client-side from what does exist:
- **Runs** (`src/api/runs.ts`) = `/api/reports` rows (one multi-agent analysis run per report).
- **Decision Ledger** (`src/api/decisions.ts`) = decided tasks (`Completed`/`Declined`) + resolved alerts, merged.
- **Pending Decisions** (`src/api/dashboard.ts`) = `/api/alerts/active`.
- **Leaderboard** (`src/api/people.ts`) = `/api/users` + `/api/agents`, with stats computed from `/api/tasks` (agent rows are honestly zeroed — the task schema has no per-agent attribution).
- **Outcomes** (`src/api/outcomes.ts`) = a single `/api/reports` row + `/api/kpis` for scorecards + `/api/tasks` filtered by `source_report`.

Some actions the original mock supported have no backend equivalent (pause/resume a run, share an outcome report). Those hooks are kept exported (so imports don't break) but throw a clear "not supported yet" error, and their buttons in the UI are disabled rather than faking success. Export from Outcomes is implemented as a genuine client-side download (Blob/print), not a backend call.

- `src/api/client.ts` — single axios instance, base URL from `VITE_API_BASE_URL`.
- `src/api/types.ts` — the shared TypeScript contract for every API resource. This file is the source of truth for shapes — check here before changing a request/response shape anywhere.
- Mutations follow a consistent pattern: optimistic cache update or `queryClient.invalidateQueries` in `onSuccess`, paired with a toast via `useToast()` (`src/components/shared/Toast.tsx`) called from the screen component, not from the hook.
- Live/polling data (e.g. `useLiveRuns`, `useRunDetail`) uses React Query's `refetchInterval` rather than websockets.

**Routing:** `src/App.tsx` sets up `BrowserRouter` + `QueryClientProvider` + `ToastProvider`. `/login` is public; everything else sits behind `RequireAuth` → `AppLayout` (`Sidebar` + `Topbar` + `<Outlet />`). `/outcomes` redirects to `/outcomes/latest`.

**Screens:** each screen lives in `src/screens/<Name>/` with an `index.tsx` entry point and sibling components for sub-sections. Filter state is local `useState` in the screen `index.tsx` — there is no global filter store.

**Create an Agent** (`/create`) was simplified from the original stateful chat-wizard prototype into a plain form (name, focus area, category, model, max turns, tool checkboxes from `/api/tools`) submitting directly to `POST /api/agents`, since the backend has no session/wizard API. An optional "describe in plain English" box best-effort-calls `POST /api/chat` to pre-fill the focus area.

**Styling:** one global stylesheet, `src/styles/globals.css` (CSS variables in `:root`, utility classes like `.card`, `.pill`, `.btn`, table styles). There is no CSS-in-JS or Tailwind — reuse these existing classes rather than introducing a new styling approach.

## Conventions

- Path imports are relative (no `@/` alias configured).
- New API resources: define the type in `src/api/types.ts` (or a local interface in the relevant `src/api/<domain>.ts` if it's not part of the original UI contract), and the hook in `src/api/<domain>.ts`, calling the real backend route directly.
