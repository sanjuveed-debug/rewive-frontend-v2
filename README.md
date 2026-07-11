# Rewive Front End

React + TypeScript + Vite front end for Rewive, the "Accountability Layer" dashboard. Six screens — Command Center, Create an Agent, Runs & Actions, Decision Ledger, People & Agents, and Outcomes — all backed by the real Rewive FP&A FastAPI backend (see `src/api/types.ts` for the frontend-side data contract, and each `src/api/*.ts` module for how it's derived from the real endpoints).

There is no mock server — every screen calls the live backend at `VITE_API_BASE_URL`.

## Getting started

Requires Node.js 20.19+ or 22.12+ (Vite 8 requirement).

```bash
npm install
cp .env.example .env   # defaults to the production backend URL
npm run dev
```

Open http://localhost:5173. Log in with a real backend account (e.g. sanjuveed@gmail.com).

## Scripts

```bash
npm run dev       # Vite dev server
npm run build     # type-check + production build
npm run lint      # eslint
npm run preview   # preview the production build
```

See `CLAUDE.md` for architecture notes.

## Deploy

Built as a static SPA served via nginx (see `Dockerfile`), deployed to Azure Container Apps the same way as the rest of the Rewive stack — see the root `rewive-runbook.md` for exact commands.
