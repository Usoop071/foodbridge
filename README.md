# FoodBridge

**Turning surplus into shared resources.**

FoodBridge is a food-rescue platform built for Arbiter Hacks V1 — *Rethinking Waste*. It connects verified food donors, recipient NGOs, volunteers, and platform administrators through one auditable workflow: list surplus, match nearby recipients, approve a request, plan a single-vehicle collection route, confirm pickup and delivery, and only count food as rescued after the recipient confirms receipt.

> Demo organizations, listings, history, and analytics are fictional, clearly labelled **Demo data**, and refer to Kathmandu Valley neighborhoods. They do not represent real partnerships. Real offers published by real donor accounts are stored without the demo flag and can be isolated with the **Real offers only** filter.

## Modules

| Module | What it does |
| --- | --- |
| **WasteWise** | Per-organization, per-category surplus forecasting with `RandomForestRegressor`, chronological holdout confidence, and an explicit low-data weekday baseline. |
| **FoodBridge** | Explainable recipient matching scored on category fit (30), distance (25), storage capacity (20), deadline reachability (15), and cold storage (10), with reasons persisted and shown. |
| **ShareShelf** | Community surplus map on OpenStreetMap + Leaflet showing available listings and verified organizations. |
| **RouteRescue** | Single-vehicle, deadline-aware collection routing. Exact search for up to 6 pickups, nearest-neighbour with deadline penalties above that. Tries public OSRM with a 3 s timeout and falls back to a labelled haversine × 1.35 road-factor estimate at 18 km/h. No live traffic or multi-vehicle optimization is claimed. |
| **FoodCycle** | Rule-based waste decision screen returning `eligible_for_donation_review`, `requires_inspection`, or `not_suitable_for_human`, with reasons, required actions, a recommended processing pathway, and a disclaimer. It never certifies food as safe and never clears food based on an expiry date. |

## Architecture

```
React + Vite + TypeScript + Tailwind + Framer Motion + Recharts + Leaflet
        │  /api (Vite dev/preview proxy)
        ▼
FastAPI + Pydantic + SQLAlchemy + JWT (PyJWT, bcrypt)
        │
        ▼
SQLite by default (zero setup)  ·  PostgreSQL via DATABASE_URL (postgresql+psycopg://…)
```

- **Backend:** `backend/app` — models, schemas, API routes, and service modules for prediction, matching, routing, FoodCycle, workflow, analytics, serializers, and audit logging.
- **Frontend:** `frontend/src` — role-aware pages and reusable components.
- **Roles:** `donor` (food business), `recipient` (NGO), `volunteer`, `admin`.
- **Verification:** new donor/recipient organizations start `pending`, notify administrators in-app, and appear in **Administration → Verification queue** (`/admin?tab=verification`). Donors cannot publish and NGOs cannot request until verified. Verification is a human administrative decision, not food-safety certification.
- **Analytics:** only listings with a recipient-confirmed receipt count as distributed/rescued. Redirected and expired quantities are reported separately.

## Run locally

Prerequisites: Python 3.11+ and Node.js 20+.

### 1. Backend

```bash
cd backend
python -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
# Optional: configure via cp .env.example .env
# The app creates the schema and lazily seeds demo data when the database is empty.
uvicorn app.main:app --host 0.0.0.0 --port 8000
```

- API health: <http://127.0.0.1:8000/api/health>
- Optional manual reseed: remove `backend/foodbridge.db` and run `python -m app.seed`

### 2. Frontend (development)

```bash
cd frontend
npm install
npm run dev -- --host 0.0.0.0 --port 5173
```

Open <http://localhost:5173>.

### 3. Frontend (production build served with npm / Vite preview)

```bash
cd frontend
npm run build
npm run preview -- --host 0.0.0.0 --port 4173
```

Open <http://localhost:4173>. Both dev and preview proxy `/api` to the backend (`VITE_API_PROXY_TARGET`, default `http://127.0.0.1:8000`).

## Demo logins

All seeded demo accounts use the password **`Demo@1234`**.

| Role | Email | Landing page |
| --- | --- | --- |
| **Admin** | `admin@demo.foodbridge` | `/admin` |
| Food donor | `owner@demo.foodbridge` | `/dashboard` |
| Recipient NGO | `ngo@demo.foodbridge` | `/dashboard` |
| Volunteer | `volunteer@demo.foodbridge` | `/dashboard` |

The login page also has one-click demo role buttons. To log in as admin manually: open `/login`, enter `admin@demo.foodbridge` / `Demo@1234`, then go to **Administration → Verification queue** at `/admin?tab=verification`.

Real accounts registered through `/register` use their own passwords and appear in the admin verification queue as unlabelled organizations.

## Core rescue workflow

1. Verified donor publishes surplus → server computes and persists ranked NGO matches.
2. Verified recipient requests a quantity → server checks storage and cold-storage capacity.
3. Donor approves one request → listing becomes `reserved`; other pending requests expire.
4. RouteRescue auto-assigns an eligible volunteer and builds a route, or the donor/admin dispatches manually from the reserved listing.
5. Volunteer accepts → confirms pickup (inspection) → confirms delivery.
6. Recipient confirms receipt → listing becomes `completed`, and only then do distributed kilograms and meal-equivalent estimates update.

## FoodCycle waste routing

The donor/admin screens a linked listing (`/foodcycle?listing=<id>`) and may redirect it to `compost`, `biogas`, `animal_feed`, `rendering`, or `landfill`. Redirecting removes it from donation feeds, closes open requests/assignments, and records a `WasteProcessingRecord` tracked separately from rescued food. `animal_feed` is only permitted when the screening decision is `requires_inspection`.

## Configuration

Copy `backend/.env.example` to `backend/.env` and adjust:

- `DATABASE_URL` — SQLite default or a PostgreSQL DSN.
- `JWT_SECRET` — set a long random value in production.
- `CORS_ORIGINS` — comma-separated allowed origins when the frontend calls the API cross-origin.
- `ROUTING_MODE` — `osrm` (default, with fallback) or `fallback`.
- `SEED_DEMO_DATA` — set `false` in production if you do not want fictional demo records created on an empty database.

## Honest limits

- Seeded records are fictional demo data and are labelled throughout the UI.
- Listings are not counted as rescued until recipient receipt is confirmed.
- FoodCycle and expiration fields are decision support only; human inspection is always required and food is never auto-cleared for safety based on a date.
- Public OSRM availability is not guaranteed; the fallback estimate is always labelled.
- RouteRescue is single-vehicle and uses no live traffic data.
- Authentication is JWT-based for a demo/hackathon setting; email verification, password reset, and production rate limiting are not implemented.

## Repository

This repository is intended to be kept **private**. Do not commit `.env`, `foodbridge.db`, virtualenvs, or `node_modules`; `.gitignore` excludes them so personal registrations and password hashes stay local.
