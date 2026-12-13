# Adaptive Running Coach — Public Interactive Demo

> **Public Portfolio Demo:** This repository is a **public, self-contained demo** of a real production running-coaching platform whose **full repository is private**.  
> It runs **100% client-side** using a date-relative mock dataset (`src/demo/mockData.js`) and a `localStorage`-backed PostgREST-compatible persistence adapter (`src/lib/supabase.js`) — **no API keys, `.env` files, external database, or login required**.

An offline-first **Progressive Web App (PWA)** for adaptive endurance coaching, built with **React 19**, **Vite 8**, **Tailwind CSS v4**, and a **deterministic rule-based sports science engine** backed by **336 automated tests**.

---

## Screenshots

| Today — Readiness & Daily Session | Training Plan — 7-Day Microcycle | Insights — CTL / ATL / TSB Trends |
| :---: | :---: | :---: |
| ![Today Dashboard](docs/screenshots/today.png) | ![Training Plan](docs/screenshots/plan.png) | ![Insights Analytics](docs/screenshots/insights.png) |

---

## What It Does

- **Deterministic Coaching Rule Engine (`src/lib/ruleEngine/`)**
  - Evaluates daily readiness (`green` / `yellow` / `red` / pain overrides) by triangulating 5 physiological & subjective signals (`S1` HRV, `S2` resting HR, `S3` sleep/fatigue/soreness, `S4` session RPE response, `S5` pain guardrails).
  - Performs weekly volume recalibration (`MAINTAIN`, `INCREASE`, `DELOAD`) with injury-prevention caps and transparent decision reasoning.
- **Periodized Training Plan & Goal Feasibility (`src/lib/goals/`, `src/lib/archetypes/`, `src/lib/guardrails/`)**
  - Riegel & threshold-based race predictions, physiological feasibility checks, base-building microcycles (`3+1` progression), and 3-phase race periodization.
  - Interactive 7-day microcycle calendar with session rescheduling, workout export syntax, and compliance tracking (`src/lib/complianceEngine.js`).
- **Sentinel Tests & Longitudinal Fitness (`src/lib/sentinels.js`, `src/lib/fitnessTrends.js`)**
  - 30-minute threshold calibration and aerobic efficiency / cardiac decoupling tracking.
- **Offline-First & Demo Persistence (`src/lib/offlineQueue.js`, `src/lib/supabase.js`)**
  - Queues mutations when offline and persists all user edits locally in `localStorage` (with a built-in **Reset Demo** action in Profile/Settings).

---

## Tech Stack

- **Frontend:** React 19, React Router 7, Tailwind CSS v4, Lucide Icons
- **Build & PWA:** Vite 8, `vite-plugin-pwa`, Workbox
- **Validation & Quality:** Zod v4, Vitest (36 suites / 336 tests), Oxlint (`--deny-warnings`)

---

## Architecture & Project Structure

```text
src/
├── demo/               # Date-relative mock dataset (activities, logs, plan, goals)
├── components/
│   └── athletic/       # Domain UI views (WorkoutHero, FormChart, TrainingPlanView, BioLabView, etc.)
├── context/            # Demo Auth & Theme contexts
├── hooks/              # Custom React hooks (useActivities, useDailyFeed, useAutoSync, useAI)
├── lib/
│   ├── ruleEngine/     # Daily & weekly deterministic coaching signals & decisions
│   ├── goals/          # Race feasibility, predictions, protocol engine & plan generator
│   ├── archetypes/     # Workout archetypes & long-run modulators
│   ├── checkpoints/    # Milestone gate evaluators
│   ├── guardrails/     # Volume & intensity safety guardrails
│   └── supabase.js     # LocalStorage PostgREST-compatible demo adapter
└── pages/              # Route views (Today, WeekReview, Goals, Settings, DecisionsLog, etc.)
```

---

## Running Locally (Mock Data)

```bash
# 1. Install dependencies
npm install

# 2. Start the development server (opens with pre-seeded demo data)
npm run dev

# 3. Run the unit & integration test suite (36 files, 336 tests)
npm test

# 4. Run strict linting (0 warnings / 0 errors) and production build
npm run lint
npm run build
```

---

## Production Architecture (Private Repo)

In the private production repository, the same domain engine and UI connect to:
- **Supabase** (PostgreSQL + Row-Level Security + Auth)
- **Strava OAuth 2.0** & **Intervals.icu** background wellness/activity sync
- **Vercel Edge Functions** for server-side LLM coaching proxies & rate limiting
- **Stripe** subscriptions & billing portal

Those SaaS/backend integrations and credentials are intentionally excluded from this public demo so the core architecture, domain logic, and UI can be inspected and run locally without setup friction.
