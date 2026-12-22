# RoadAssist — Roadside Vehicle Assistance Platform

RoadAssist is a full-stack roadside vehicle assistance MVP connecting car and bike owners experiencing breakdowns with administrator-verified local mechanics and service providers.

## Overview & Core Features

- **Customer Module**
  - Customer registration, login, persistent `HttpOnly` cookie sessions across page refreshes, and logout with server-side token revocation.
  - Roadside assistance request form supporting **Puncture Repair**, **Fuel Delivery**, **Battery Support**, **EV Charging**, and **Towing Service** (plus Engine Breakdown / Other).
  - Vehicle details (Bike, Car, Scooter, EV Bike, EV Car, Truck, Bus; brand, model, registration number), priority level (`Normal`, `Urgent`, `Emergency`), manual address entry, optional browser geolocation coordinates, OpenStreetMap preview link, and optional validated vehicle photograph (JPEG/PNG/WebP up to 5 MB).
  - Customer dashboard displaying request history, status progression (`Pending → Assigned → Accepted → Repairing → Completed`), assigned mechanic contact details, OpenStreetMap and photo links, cancellation workflow for `Pending`/`Assigned` requests, declined-reassignment notices, and mechanic application status.
- **Mechanic Module**
  - Partner application flow keeping accounts as `customer` until approved by an administrator.
  - Dedicated responsive Mechanic Dashboard showing live backend-validated availability (`Available for Jobs` vs. `On Active Job`), workshop profile, **Active Jobs** and **Job History** tabs, customer contact details (`tel:` link), OpenStreetMap and vehicle photo links.
  - Actions: **Accept Job**, **Decline Job** (with optional reason; releases availability and returns the request to `Pending` for admin reassignment), **Start Repair**, and **Complete Job**.
- **Admin Module**
  - Platform KPIs (gracefully showing `—` if a dataset fails to load), independent dataset fetching (`Promise.allSettled`), extended search across ID, customer, phone, vehicle number/brand/model, problem type/description, assigned mechanic, and location.
  - Approve or reject pending mechanic applications (approval atomically promotes the user role to `mechanic` and creates their `MechanicProfile`; rejection leaves the user as `customer`).
  - Manual mechanic dispatch protected by transactional backend checks preventing double assignment or assigning unavailable mechanics.
  - Operational **Cancel Request** and **Delete Request** workflows with in-page confirmation modals, plus full CRUD management for the **Service Directory** tab.
- **Nearby Services Directory**
  - Public `/nearby` directory backed by persistent `directory_entries` records with category filters, search, OpenStreetMap links, details modal, and clear **Demo Listing** badges on seeded sample entries.

> **Important MVP Scope Note:** RoadAssist does **not** claim partnerships with Rapido or any external company, does **not** simulate live GPS movement or AI dispatch, and does **not** claim SMS/WhatsApp/email/push delivery is active. Manual admin dispatch is the primary workflow.

---

## Technology Stack

- **Frontend:** React 19, Vite 8, React Router 7, CSS3
- **Backend:** Node.js (v20+ recommended), Express 5, Prisma ORM (`6.6.0`), `bcryptjs`, `jsonwebtoken`, `cookie-parser`, `helmet`, `express-rate-limit`, `multer`
- **Database:** PostgreSQL via `DATABASE_URL` (local PostgreSQL for development, hosted PostgreSQL for production)
- **Architecture:** npm workspaces single-process deployment — Express serves both the REST API and the built `frontend/dist` bundle on port `3000` (configurable via `PORT`).

---

## Project Structure

```text
RoadAssist/
├── .env.example
├── package.json                      # Workspace root & scripts
├── backend/
│   ├── server.js                     # Express 5 entry point (security, auth, SPA serving)
│   ├── db/
│   │   ├── index.js                  # Enforces PostgreSQL in production (no silent fallback)
│   │   ├── constants.js              # Service categories, enums, demo seed entries
│   │   ├── prismaStore.js            # Production PostgreSQL + Prisma transactional store
│   │   └── devMemoryStore.js         # Dev-only in-memory store when DATABASE_URL is unset
│   ├── prisma/
│   │   ├── schema.prisma             # Normalized PostgreSQL schema
│   │   ├── migrations/0001_init/     # Initial SQL migration
│   │   └── seed.js                   # Idempotent seed (categories, demo directory, env admin)
│   ├── controllers/
│   │   ├── mechanicController.js
│   │   ├── requestController.js
│   │   └── directoryController.js
│   ├── middleware/
│   │   ├── authMiddleware.js         # HttpOnly cookie + Bearer JWT + CSRF verification
│   │   └── roleMiddleware.js
│   ├── routes/
│   │   ├── mechanicRoutes.js
│   │   ├── requestRoutes.js
│   │   └── directoryRoutes.js
│   ├── services/
│   │   └── storageService.js         # Photo magic-byte validation + local/S3 abstraction
│   ├── utils/validation.js
│   └── tests/mvp.test.js             # Automated API/security/concurrency tests
└── frontend/
    ├── index.html
    └── src/
        ├── components/               # Navbar, Hero, Services, HowItWorks, Footer, ProtectedRoute
        ├── context/AuthContext.jsx   # HttpOnly cookie session hydration via /me
        ├── pages/                    # Home, Login, Register, ForgotPassword, Customer, Mechanic, Admin, Request, Application, Nearby, Success, NotFound
        ├── routes/AppRoutes.jsx
        ├── services/api.js
        ├── styles/
        └── utils/maps.js             # OpenStreetMap link helper
```

---

## Prerequisites

- **Node.js** 20+ (tested on Node 22)
- **npm** 9+
- **PostgreSQL** 14+ (local installation for development, or a hosted PostgreSQL database for production)

---

## Local Installation & PostgreSQL Setup

1. **Install dependencies from the workspace root:**
   ```bash
   npm install
   ```

2. **Create `.env` from `.env.example`** (never commit `.env`):
   ```bash
   cp .env.example .env
   ```
   Fill in your own values using placeholders like:
   ```env
   DATABASE_URL=postgresql://YOUR_USER:YOUR_PASSWORD@localhost:5432/roadassist?schema=public
   JWT_SECRET=replace-with-at-least-32-random-characters
   NODE_ENV=development
   PORT=3000
   ADMIN_EMAIL=admin@yourdomain.com
   ADMIN_PASSWORD=replace-with-strong-password
   ADMIN_NAME=RoadAssist Admin
   ADMIN_PHONE=9000000000
   ```
   Leave `VITE_API_URL` empty for single-process same-origin deployment.

3. **Create the local PostgreSQL database** (if not already created):
   ```bash
   createdb roadassist
   ```

4. **Generate Prisma Client, apply migrations, and seed initial data:**
   ```bash
   npm run prisma:generate
   npm run prisma:migrate
   npm run prisma:seed
   ```
   *(If creating new schema changes locally during development, use `npm run prisma:migrate:dev`.)*

5. **Build the frontend and start the server:**
   ```bash
   npm run build
   npm start
   ```
   Open `http://localhost:3000`.

> **Environment Note:** If `DATABASE_URL` is omitted in **development** (`NODE_ENV !== "production"`), the server prints a `[DEV ONLY]` warning and uses an ephemeral in-memory store for preview/testing. In **production** (`NODE_ENV=production`), startup **fails fast** if `DATABASE_URL` or a strong `JWT_SECRET` (16+ chars) is missing.

---

## Admin Initialization

- **Recommended (Development & Production):** Set `ADMIN_EMAIL` and `ADMIN_PASSWORD` (minimum 8 characters) in your environment. On startup or `npm run prisma:seed`, RoadAssist creates the admin user if it does not already exist and refuses to overwrite an existing non-admin user's role.
- **Development-only first-run setup:** When `NODE_ENV !== "production"` and no admin exists, `/login` shows an **Initialize Dev Admin Account** toggle backed by `POST /auth/setup-admin`. This route returns `403` in production and locks itself once any admin account exists.

---

## Testing & Verification Commands

```bash
# Automated backend API, security, photo upload, concurrency & directory tests
npm test

# Frontend lint check
npm run lint

# Production frontend bundle build
npm run build
```

---

## Deployment Checklist

1. Provision a hosted PostgreSQL database (e.g., Neon, Render Postgres, Railway, Supabase, or Cloud SQL) and configure `DATABASE_URL` as a server secret.
2. Set environment variables:
   - `NODE_ENV=production`
   - `DATABASE_URL`
   - `JWT_SECRET` (strong random string, 32+ characters)
   - `PORT` (provided by your host, defaults to `3000`)
   - `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `ADMIN_NAME`, `ADMIN_PHONE`
   - Leave `VITE_API_URL` empty when serving frontend + backend from one process.
   - Set `CORS_ORIGINS` only if hosting frontend and backend on different origins.
3. Run build & migration commands in your release pipeline:
   ```bash
   npm install
   npm run prisma:generate
   npm run prisma:migrate
   npm run prisma:seed
   npm run build
   ```
4. Start command:
   ```bash
   npm start
   ```
5. Verify `GET /health` returns HTTP `200` (`GET /health?details=true` confirms PostgreSQL connectivity).
6. For durable production vehicle photo uploads on ephemeral cloud containers, attach an object-storage SDK adapter (e.g., S3 / GCS / R2) in `backend/services/storageService.js` before enabling `STORAGE_PROVIDER=s3`.

---

## Security Highlights

- Password hashing via `bcryptjs` (cost factor 10); password hashes are never returned in API responses.
- `HttpOnly` session cookies (`Secure; SameSite=None; Partitioned` in production/HTTPS; `SameSite=Lax` on local HTTP dev) with zero tokens stored in `localStorage`.
- CSRF verification (`Origin` / `Host` validation + `X-Requested-With: RoadAssist` header) on cookie-authenticated state-changing endpoints.
- Server-side `authenticateToken` fetches live user role from the database on every request so role promotions/demotions take effect immediately.
- Persistent token revocation table (`revoked_tokens`) for logout.
- Security headers via `helmet`, auth & write endpoint rate limiting via `express-rate-limit`, mass-assignment protection, and strict ownership checks on requests and vehicle photos.
- Image uploads checked by MIME type, magic bytes (JPEG/PNG/WebP), and 5 MB limit; stored under random UUID filenames with path-traversal protection.

---

## Known Limitations

- **Password reset email:** Automated email recovery is not configured in this MVP; `/forgot-password` directs users to contact an administrator.
- **Object storage adapter:** `STORAGE_PROVIDER=local` stores photos on disk (ephemeral on most PaaS hosts). The `s3` configuration guard is implemented in `storageService.js`, but the cloud SDK client adapter must be installed and wired before using S3-compatible storage in production.
- **Live PostgreSQL migrations in cloud sandboxes:** When no PostgreSQL instance is attached in a preview container, `prisma migrate deploy` must be executed against your local or hosted PostgreSQL database.
- **Pre-existing unused-variable lint notices:** This repository's frontend ESLint passes with zero errors across the core MVP pages updated in this release; see final audit notes if any legacy pages remain.
