# Adaptive Running Coach — Interactive Demo

An interactive, offline-first **Progressive Web App (PWA)** for adaptive running coaching, built with **React 19**, **Vite**, **Tailwind CSS**, and a deterministic rule-based sports science engine.

> **Demo Mode:** This public repository is a self-contained portfolio demo. It runs **100% client-side** using a pre-seeded running dataset and a `localStorage`-backed persistence layer — no API keys, external database, or login required.

---

## Key Features

- **Deterministic Coaching Rule Engine (`src/lib/ruleEngine/`)**
  - Evaluates daily readiness (`GREEN` / `YELLOW` / `RED`) from subjective check-ins (sleep, fatigue, soreness, pain guardrails) and objective biomarkers (HRV, resting HR, acute/chronic load).
  - Weekly volume recalibration (`MAINTAIN`, `INCREASE`, `DELOAD`) with injury-prevention caps.
- **Periodized Training Plan & Goal Projections (`src/lib/goals/`, `src/lib/archetypes/`)**
  - Riegel-based race predictions, feasibility checks, base-building microcycles, and 3-phase race periodization.
  - Interactive 7-day microcycle calendar with session rescheduling and compliance tracking.
- **Sentinel Tests & Fitness Trends (`src/lib/sentinels.js`, `src/lib/fitnessTrends.js`)**
  - 30-minute threshold calibration and longitudinal aerobic efficiency tracking (cardiac drift / decoupling).
- **Offline-First Architecture (`src/lib/offlineQueue.js`)**
  - Responsive mobile-first & desktop sidebar layout with dark/light theme support and local state persistence (`Reset Demo` button included).

---

## Tech Stack

- **Frontend:** React 19, React Router 7, Tailwind CSS v4, Lucide Icons
- **Build & PWA:** Vite 8, `vite-plugin-pwa`, Workbox
- **Validation & Testing:** Zod, Vitest, Oxlint

---

## Project Structure

```text
src/
├── demo/               # Date-relative mock dataset (activities, logs, plan, goals)
├── components/
│   └── athletic/       # Domain UI views (WorkoutHero, FormChart, TrainingPlanView, etc.)
├── context/            # Demo Auth & Theme contexts
├── hooks/              # Custom hooks (activities, daily feed, auto-sync, AI)
├── lib/
│   ├── ruleEngine/     # Daily & weekly deterministic coaching signals & decisions
│   ├── goals/          # Race feasibility, predictions, and plan generator
│   ├── archetypes/     # Workout archetypes & long-run modulators
│   ├── checkpoints/    # Milestone gate evaluators
│   ├── guardrails/     # Volume & intensity safety guardrails
│   └── supabase.js     # LocalStorage PostgREST-compatible demo adapter
└── pages/              # Route views (Today, WeekReview, Goals, Settings, etc.)
```

---

## Getting Started

```bash
# 1. Install dependencies
npm install

# 2. Start the development server
npm run dev

# 3. Run the unit test suite
npm test

# 4. Lint & build for production
npm run lint
npm run build
```

---

## Note on the Full Production Version

The production version of this platform integrates Supabase (PostgreSQL + RLS), Strava OAuth 2.0, Intervals.icu wellness sync, Stripe subscriptions, and server-side LLM coaching proxies via Vercel Edge Functions. Those backend/SaaS modules are intentionally omitted here so anyone can inspect and run the core engineering & UI cleanly.
