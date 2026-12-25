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
FastAPI + Pydantic + SQLAlchemy + Clerk (clerk-backend-api session verification)
        │
        ▼
SQLite by default (zero setup)  ·  PostgreSQL via DATABASE_URL (postgresql+psycopg://…)
```

- **Backend:** `backend/app` — models, schemas, API routes, and service modules for prediction, matching, routing, FoodCycle, workflow, analytics, serializers, and audit logging.
- **Frontend:** `frontend/src` — role-aware pages and reusable components.
- **Roles:** `donor` (food business), `recipient` (NGO), `volunteer`, `admin`.
- **Authentication (Clerk):** Clerk manages sign-up, sign-in, email verification, passwords, multi-factor authentication, and sessions through `@clerk/react` (`ClerkProvider`, `SignIn`, `SignUp`, `useAuth`, `useUser`, `useClerk`). The frontend sends the Clerk session token as `Authorization: Bearer <token>`; FastAPI verifies it with Clerk's official `clerk-backend-api` SDK (`authenticate_request`) and loads the Clerk profile when linking. No custom password, JWT issuing, or session-store code exists in FoodBridge.
- **Profiles and roles:** a local `User` links to a Clerk identity by `clerk_user_id`, or once by matching the Clerk verified primary email (so seeded/pre-Clerk profiles keep working). New Clerk identities complete onboarding at `/onboarding` to create their donor, recipient NGO, or volunteer profile and organization. Unauthenticated workspace routes redirect to `/sign-in`; signing out is handled by Clerk. Deactivated local accounts are blocked immediately on API requests.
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
cp .env.example .env
# Set CLERK_SECRET_KEY from https://dashboard.clerk.com -> API keys.
# The app creates the schema and lazily seeds demo data when the database is empty.
uvicorn app.main:app --host 0.0.0.0 --port 8000
```

- API health: <http://127.0.0.1:8000/api/health>
- Optional manual reseed: remove `backend/foodbridge.db` and run `python -m app.seed`

### 2. Frontend (development)

```bash
cd frontend
cp .env.example .env
# Set VITE_CLERK_PUBLISHABLE_KEY from https://dashboard.clerk.com -> API keys.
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

## Authentication & demo profiles

Authentication is handled by **Clerk**. There are no application passwords or custom login sessions.

- **New accounts:** open `/sign-up`, create a Clerk account, verify your email, then finish the FoodBridge onboarding form at `/onboarding` to choose a role and organization.
- **Sign in:** open `/sign-in`. Clerk handles the sign-in form, password reset, MFA, and sessions.
- **Seeded demo profiles:** the fictional demo profiles have no passwords. They link to a Clerk identity by verified primary email. To use one, create a Clerk user whose verified primary email matches the profile (or update the local profile email to match your Clerk user), then sign in.

| Role | Seeded profile email | Landing page |
| --- | --- | --- |
| **Admin** | `admin@demo.foodbridge` | `/admin` |
| Food donor | `owner@demo.foodbridge` | `/dashboard` |
| Recipient NGO | `ngo@demo.foodbridge` | `/dashboard` |
| Volunteer | `volunteer@demo.foodbridge` | `/dashboard` |

Real accounts created through `/sign-up` appear in the admin verification queue as unlabelled organizations once onboarding is complete.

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

### Backend (`backend/.env`)

Copy `backend/.env.example` to `backend/.env` and adjust:

- `CLERK_SECRET_KEY` — Clerk Backend API secret key (`sk_test_…` / `sk_live_…`). Required for session verification and profile lookup.
- `CLERK_JWT_KEY` — optional PEM public key for networkless verification; otherwise the SDK fetches the instance JWKS with the secret key.
- `CLERK_AUTHORIZED_PARTIES` — comma-separated frontend origins allowed as the session token `azp` value (defaults to `CORS_ORIGINS`). Include every origin you serve the SPA from.
- `CORS_ORIGINS` — comma-separated allowed origins when the frontend calls the API cross-origin.
- `DATABASE_URL` — SQLite default or a PostgreSQL DSN.
- `ROUTING_MODE` — `osrm` (default, with fallback) or `fallback`.
- `SEED_DEMO_DATA` — set `false` in production if you do not want fictional demo records created on an empty database.

### Frontend (`frontend/.env`)

Copy `frontend/.env.example` to `frontend/.env` and set:

- `VITE_CLERK_PUBLISHABLE_KEY` — Clerk publishable key (`pk_test_…` / `pk_live_…`). The frontend shows a setup notice instead of the app when it is missing.
- `VITE_API_PROXY_TARGET` — optional dev/preview proxy target (default `http://127.0.0.1:8000`).

In the Clerk Dashboard, add your local and deployed origins (for example `http://localhost:5173`, `http://localhost:4173`) and configure sign-in/sign-up URLs if you want Clerk-hosted redirects to point at `/sign-in`, `/sign-up`, or `/onboarding`.

## Honest limits

- Seeded records are fictional demo data and are labelled throughout the UI.
- Listings are not counted as rescued until recipient receipt is confirmed.
- FoodCycle and expiration fields are decision support only; human inspection is always required and food is never auto-cleared for safety based on a date.
- Public OSRM availability is not guaranteed; the fallback estimate is always labelled.
- RouteRescue is single-vehicle and uses no live traffic data.
- Authentication is delegated to Clerk. Running the app requires valid Clerk publishable/secret keys and allowed frontend origins; without them protected API calls fail and the frontend shows a setup notice. Seeded demo profiles need a matching Clerk email to sign in.

## Repository

This repository is intended to be kept **private**. Do not commit `.env`, `foodbridge.db`, virtualenvs, or `node_modules`; `.gitignore` excludes them so personal Clerk keys and local databases stay local.
