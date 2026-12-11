# Quality Assurance & Test Coverage Report

Our quality assurance strategy combines **three complementary layers** to verify both business workflows and core technical logic across local development and the live **CSC Rahti** production deployment:

1. **Manual End-to-End (E2E) Verification** across 6 functional tracks (`Issues #43–#48`)
2. **Automated Browser Regression Testing** via **Playwright** (`tests/smoke.spec.js` & `tests/role-smoke.spec.js`)
3. **Backend Unit Testing** for seat layout mapping and booking calculation rules (`backend/tests/`)

---

## 1. Manual E2E Verification Matrix (Iteration 5)

All six E2E test tracks were executed systematically against the live CSC Rahti + Pukki PostgreSQL deployment (`https://rio-cinema.2.rahtiapp.fi/`), with every discovered defect tracked and resolved prior to sign-off.

| Track ID  | Functional Scope                                       | Key Scenarios Verified                                                                                                                                                        | Defects Found & Resolved                                                                                                              | Status           |
| :-------- | :----------------------------------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------ | :--------------- |
| **`#43`** | **Authentication, Guest Access & RBAC**                | Customer registration/login, JWT persistence, guest checkout access, and unauthorized blocking on `/admin/*` & POS routes.                                                    | None — all role guards enforced cleanly.                                                                                              | **Passed (6/6)** |
| **`#44`** | **Public Movie Catalog, Showtimes & Seat Selection**   | City switching (`Oulu` / `Tampere`), movie detail routing, vertically mirrored seat map (screen at bottom), snake seat numbering, and mobile responsiveness.                  | **`#77`** Selected city reset to "Oulu" when navigating to Movie Detail page.<br>**`#79`** Mobile UI & responsive layout adjustments. | **Passed (2/2)** |
| **`#45`** | **Ticket Booking, Payment & 2-Hour Unpaid Expiration** | Guest & member Stripe Checkout, `reserved_unpaid` creation, 15-min checkout lock, automatic release 2 hours before showtime, and extra wheelchair seating (`row_number = 0`). | **`#81`** Extra wheelchair spaces (`W1–W10`) could not be selected or booked online.                                                  | **Passed (1/1)** |
| **`#46`** | **Group Bookings & Private Screening Enquiries**       | Private screening form submission, unique reference ID generation, admin review/approval workflow, and seat locking upon confirmation.                                        | **`#49`** Seats were not showing as locked after booking payment/confirmation.                                                        | **Passed (1/1)** |
| **`#47`** | **Admin Management, System Settings & CI/CD**          | Movie/showtime CRUD, Staff Counter Mode (POS) walk-in ticketing with Ethereal email receipts, past-date validation, and startup DB migrations.                                | **`#50`** Admin could previously schedule a showtime in the past.                                                                     | **Passed (1/1)** |
| **`#48`** | **Showtime Waiting List & Seat Release Notifications** | Joining waiting list on sold-out screenings, duplicate email prevention, and queue handling when reserved tickets are cancelled or expire.                                    | None — waitlist rules verified.                                                                                                       | **Passed**       |

---

## 2. Automated Browser Smoke & Regression Suite (Playwright)

- **File Locations:**
  - `tests/smoke.spec.js` — Public routes, customer booking navigation, auth forms, and unauthenticated route protection

  - `tests/role-smoke.spec.js` — Authenticated role-based access and view rendering across **Customer**, **Staff (POS)**, and **Admin** accounts

- **Target Environments:** Local Vite server (`http://localhost:5173`) or live CSC Rahti deployment via root `.env` (`TEST_URL=https://rio-cinema.2.rahtiapp.fi`, without a trailing slash)

### Covered Automated Scenarios

| Suite                    | Test Case                                  | Description & Assertions                                                                                                                                                                                                    |
| ------------------------ | ------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **All Suites**           | **Runtime Error Guard (`beforeEach`)**     | Attaches a `pageerror` listener across every visited route to immediately fail on any uncaught runtime JavaScript exceptions or blank screen crashes.                                                                       |
| **`smoke.spec.js`**      | **1. Public Pages Render**                 | Verifies primary headings render cleanly across `/`, `/movies`, `/showtimes`, and `/private-screenings`.                                                                                                                    |
| **`smoke.spec.js`**      | **2. Customer Booking Journey Navigation** | Clicks an active showtime slot from `/showtimes`, validates `/movie/:id` detail rendering, clicks **Select Seats**, and verifies `/seats/:showtimeId` loads `.seat-map-panel` with zero error banners (`.showtimes-error`). |
| **`smoke.spec.js`**      | **3. Auth Forms Availability**             | Confirms email and password inputs render properly on both `/login` and `/register`.                                                                                                                                        |
| **`smoke.spec.js`**      | **4. Unauthenticated Route Protection**    | Verifies unauthenticated requests to `/admin/showtimes` never expose `.showtime-form` and `/account/profile` redirects away cleanly.                                                                                        |
| **`role-smoke.spec.js`** | **1. Customer Account & Admin Block**      | Logs in with customer credentials, verifies `/account/*` pages load properly, and ensures `/admin/*` routes remain blocked.                                                                                                 |
| **`role-smoke.spec.js`** | **2. Staff Views & POS Counter Mode**      | Logs in with staff credentials and verifies staff dashboard pages and **POS Counter Mode** render properly.                                                                                                                 |
| **`role-smoke.spec.js`** | **3. Admin Management Views**              | Logs in with admin credentials and verifies all administrative management pages (`/admin/*`) render properly.                                                                                                               |

### Environment Configuration (`.env`)

Create a `.env` file in the repository root (note: **do not** append a trailing `/` to `TEST_URL`; if role credentials are omitted, `role-smoke.spec.js` automatically skips the 3 authenticated role tests):

```
TEST_URL=https://rio-cinema.2.rahtiapp.fi

TEST_CUSTOMER_EMAIL=customer@test.com
TEST_CUSTOMER_PASSWORD=<customer-password>

TEST_STAFF_EMAIL=staff@test.com
TEST_STAFF_PASSWORD=<staff-password>

TEST_ADMIN_EMAIL=admin@test.com
TEST_ADMIN_PASSWORD=<admin-password>

```

### Execution Command

Run all test commands from the **repository root** (except where noted for backend-only execution):

```
# 1. Run the complete automated test suite (10 backend unit tests + 7 Playwright E2E smoke tests)
npm run test:e2e

# 2. Run public & unauthenticated smoke tests only (tests/smoke.spec.js)
npm run test:smoke

# 3. Run authenticated role-based smoke tests only (tests/role-smoke.spec.js)
npm run test:roles

# 4. Run against local dev server (overrides TEST_URL in .env)
TEST_URL=http://localhost:5173 npm run test:e2e

# 5. Run backend unit tests independently
cd backend && npm test

```

---

## 3. Backend Unit Tests (`backend/tests/`)

Focused unit test suites validate critical domain logic independently of the UI and network layers:

- **`bookingHelpers` Tests:**
  - Validates ticket price totals, premiere showtime surcharges, order size constraints (maximum 6 tickets per standard order), and reservation expiration timestamp calculations (`start_time - 2 hours`).
- **`seatlayout` Tests:**
  - Verifies auditorium row generation (omitting row `13`), alternating snake-layout seat numbering per row, stranded single-seat gap detection, and independent extra wheelchair space mapping (`row_number = 0`, `W1–W10`).

### Execution Command

```bash
cd backend
npm test
```
