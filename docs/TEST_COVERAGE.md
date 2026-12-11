# Quality Assurance & Test Coverage Report

Our quality assurance strategy combines **three complementary layers** to verify both business workflows and core technical logic across local development and the live **CSC Rahti** production deployment:

1. **Manual End-to-End (E2E) Verification** across 6 functional tracks (`Issues #43–#48`)
2. **Automated Browser Regression Testing** via **Playwright** (`tests/customer-booking-journey.spec.js`)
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

## 2. Automated Browser Regression Suite (Playwright)

- **File Location:** `tests/customer-booking-journey.spec.js` _(renamed from `smoke.spec.js` to reflect end-to-end customer journey coverage)_
- **Target Environments:** Local Vite server (`http://localhost:5173`) or live CSC Rahti deployment (`TEST_URL=https://rio-cinema.2.rahtiapp.fi`)

### Covered Regression Scenarios

| Test Case                                  | Description & Assertions                                                                                                                                                                                            |
| :----------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Runtime Error Guard (`beforeEach`)**     | Attaches a `pageerror` listener across every visited route to immediately fail on any uncaught runtime JavaScript exceptions or blank screen crashes.                                                               |
| **1. Core Discovery Pages Render**         | Verifies navigation bar and primary headings render cleanly across `/`, `/movies`, and `/showtimes`.                                                                                                                |
| **2. Customer Booking Journey Navigation** | Clicks an active showtime slot from `/showtimes`, validates `/movie/:id` detail rendering, clicks **Select Seats**, and verifies `/seats/:id` loads `.seat-map-panel` with zero error banners (`.showtimes-error`). |
| **3. Auth Forms Availability**             | Confirms email and password inputs render properly on both `/login` and `/register`.                                                                                                                                |
| **4. Admin Route Protection**              | Verifies unauthenticated requests to `/admin/showtimes` never expose `.showtime-form`.                                                                                                                              |

### Execution Command

```bash
# Run against local environment
npx playwright test

# Run against live production deployment
TEST_URL=https://rio-cinema.2.rahtiapp.fi npx playwright test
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
