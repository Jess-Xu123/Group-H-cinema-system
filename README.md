# RIO Cinema System (Group H)

**Live Deployment:** [https://rio-cinema.2.rahtiapp.fi/](https://rio-cinema.2.rahtiapp.fi/)

A full-stack cinema ticketing, seat reservation, box-office POS, and hall management platform built with **React (Vite)**, **Node.js (Express)**, and **PostgreSQL**, containerized with **Docker** and continuously deployed to **CSC Rahti** & **CSC Pukki** via **GitHub Actions**.

Designed around the identity of an **independent, family-run theater**, RIO Cinema combines frictionless customer online booking and admin management operations.

---

## Core Features & Family-Run Highlights

- **Frictionless Customer Booking:** Browse movies and showtimes across **Oulu** and **Tampere**, buy up to 6 tickets as a guest or reserve tickets as a registered member, and pay securely via **Stripe Checkout**.
- **Auditorium-Accurate Mirrored Seat Map:** Vertically mirrored hall layout (screen at the bottom) with continuous snake-layout seat numbering, stranded single-seat gap warnings, and **10 dedicated wheelchair spaces**.
- **Trust-Based Hospitality & Loyalty:** Registered members can **Reserve & Pay Later** at the box office (auto-released 2 hours before showtime if unpaid), earn **every 10th ticket free**, and join sold-out showtime **waiting lists**.
- **Private & Corporate Screenings:** Customers can submit private event enquiries with unique reference codes, reviewed and approved by staff/admins in real time.
- **Staff Counter Mode (POS) & Admin Operations:** Dedicated walk-in counter ticketing (bypassing online checkout with instant **Ethereal/Nodemailer** e-ticket receipts) alongside full CRUD management for movies, showtimes, halls, and revenue/occupancy analytics.

---

## System Architecture & Tech Stack

| Layer                 | Technology                                                           | Hosting / Infrastructure                                |
| :-------------------- | :------------------------------------------------------------------- | :------------------------------------------------------ |
| **Frontend (SPA)**    | React, Vite, React Router, Context API, Responsive CSS               | Docker Container (`serve :8080`) on **CSC Rahti**       |
| **Backend API**       | Node.js, Express, JWT Auth & RBAC, Background Cron Worker            | Docker Container (`node:alpine :8080`) on **CSC Rahti** |
| **Database**          | PostgreSQL (ACID Transactions + Idempotent SQL Migrations)           | **CSC Pukki** DBaaS (Restricted Rahti Subnet Access)    |
| **External Services** | Stripe Checkout API, Nodemailer + Ethereal SMTP                      | Integrated via Backend REST & Webhooks                  |
| **Testing & QA**      | Playwright E2E Regression Suite, Node/Backend Unit Tests, Manual E2E | Automated & Issue-Tracked Verification (`#43–#81`)      |
| **CI/CD & Registry**  | GitHub Actions, GitHub Container Registry (`ghcr.io`)                | Automated Rolling Deployments on Push to `main`         |

---

## Iterative Development Roadmap (Iterations 0 – 5)

- **Iteration 0 — UI/UX Design, Architecture & Foundation:** Designed end-to-end user flows and auditorium seat maps in Figma; established Git branching/issue workflows and the relational PostgreSQL schema.
- **Iteration 1 — Core Customer Ticketing & Discovery** _(`#4–#6, #8, #9, #11, #16`)_: Implemented movie catalog, city-filtered showtimes, interactive seat map, JWT auth, and guest checkout.
- **Iteration 2 — Reservations, Stripe & Admin Foundations** _(`#17–#22`)_: Integrated Stripe Checkout, `reserved_unpaid` hold-and-pay-later rules, waiting list registration, loyalty tracking, and initial Admin/Staff views.
- **Iteration 3 — Private Screenings & Full Admin Operations** _(`#14, #24–#26, #31, #32`)_: Built private screening enquiry/approval workflows, automated waitlist release notifications, 6-ticket order limits, and full Admin CRUD.
- **Iteration 4 — Containerization, Cloud Deployment & CI/CD** _(`#34–#38`)_: Containerized frontend/backend with Docker, deployed to CSC Rahti + CSC Pukki PostgreSQL, configured GitHub Actions CI/CD, and built the idempotent startup migration runner (`schema_migrations`).
- **Iteration 5 — E2E Testing, Bug Fixes & Production Sign-Off** _(`#42–#50, #77, #79, #81`)_: Executed 6-track manual E2E testing, added Playwright regression tests and backend unit tests, resolved production bugs (city state persistence, wheelchair booking, past-showtime validation, mobile responsiveness), and launched Staff Counter POS with persistent Ethereal email receipts.

---

## Project Structure

```text
Group-H-cinema-system/
├── .github/
│   └── workflows/
│       └── deploy.yaml                      # CI/CD pipeline: Docker build -> ghcr.io -> Rahti rollout
├── docs/
│   ├── DEPLOYMENT.md                        # CSC Pukki + Rahti setup, CI/CD & startup DB migrations
│   └── TEST_COVERAGE.md                     # Manual E2E test matrix, resolved bugs & Playwright/unit tests
├── tests/                                   # Standalone Playwright E2E regression suite
│   └── customer-booking-journey.spec.js     # Automated browser regression tests (renamed from smoke.spec.js)
├── src/                                     # Frontend React + Vite source code (pages, components, CSS)
├── public/                                  # Static frontend assets
├── Dockerfile                               # Multi-stage frontend production build
├── package.json                             # Frontend & Playwright scripts
└── backend/
    ├── Dockerfile                           # Backend Node.js Alpine container build
    ├── package.json                         # Backend dependencies & unit test scripts
    ├── tests/                               # Backend unit tests (bookingHelpers, seatlayout)
    ├── sql/
    │   └── migrations/                      # Sequential versioned SQL migrations (001_*.sql - 009_*.sql)
    └── src/
        ├── app.js                           # Express app setup, middleware & API routes
        ├── server.js                        # Entry point: DB check -> auto-migrations -> cron job -> HTTP server
        ├── config/
        │   ├── db.js                        # PostgreSQL connection pool configuration
        │   └── migrate.js                   # Idempotent startup SQL migration runner (schema_migrations)
        ├── controllers/                     # Route handlers (auth, movies, showtimes, bookings, admin, POS)
        ├── middleware/                      # JWT authentication & RBAC authorization guards
        └── services/
            ├── bookingExpirationService.js  # Periodic worker releasing expired unpaid reservations
            └── emailService.js              # Nodemailer + Ethereal SMTP e-ticket delivery service
```

---

## Local Development Setup

### Prerequisites

- **Node.js** (v20+)
- **PostgreSQL** (v15+) or **Docker Desktop**

### 1. Backend Setup

```bash
cd backend
npm install
cp .env.example .env   # Configure DB_HOST, DB_PORT, DB_NAME, DB_USER, DB_PASSWORD, JWT_SECRET, STRIPE_SECRET_KEY, ETHEREAL_USER, ETHEREAL_PASS
npm run dev            # Automatically runs pending SQL migrations and starts server on port 3000
```

### 2. Frontend Setup

```bash
# From project root
npm install
cp .env.example .env   # Configure VITE_API_BASE_URL=http://localhost:3000
npm run dev            # Starts Vite dev server on http://localhost:5173
```

### 3. Running Automated Tests

```bash
# Run Playwright customer booking journey regression tests against local dev server
npx playwright test

# Run backend unit tests (bookingHelpers & seatlayout)
cd backend && npm test
```

---

## Documentation Index

- **[Cloud Infrastructure & CI/CD Deployment (`docs/DEPLOYMENT.md`)](./docs/DEPLOYMENT.md):** Detailed guide covering CSC Pukki PostgreSQL provisioning, CSC Rahti OpenShift configuration, GitHub Actions image builds, and zero-touch startup database migrations.
- **[QA & Test Coverage Report (`docs/TEST_COVERAGE.md`)](./docs/TEST_COVERAGE.md):** Full breakdown of our 6-track manual E2E verification (`#43–#48`), resolved production bugs (`#49, #50, #77, #79, #81`), Playwright regression suite, and backend unit tests.
