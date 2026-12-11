import { test, expect } from "@playwright/test";

test.setTimeout(60000);

const BASE_URL = process.env.TEST_URL || "http://localhost:5173";

const ACCOUNTS = {
  customer: {
    email: process.env.TEST_CUSTOMER_EMAIL,
    password: process.env.TEST_CUSTOMER_PASSWORD,
  },
  staff: {
    email: process.env.TEST_STAFF_EMAIL,
    password: process.env.TEST_STAFF_PASSWORD,
  },
  admin: {
    email: process.env.TEST_ADMIN_EMAIL,
    password: process.env.TEST_ADMIN_PASSWORD,
  },
};

async function loginAs(page, email, password) {
  await page.goto(`${BASE_URL}/login`);
  await page.locator('input[type="email"]').fill(email);
  await page.locator('input[type="password"]').fill(password);
  await page.locator('button[type="submit"]').click();
  await expect(page).not.toHaveURL(/\/login$/);
}

test.describe("Role-Based Page Smoke Tests (Customer / Staff / Admin)", () => {
  test.beforeEach(async ({ page }) => {
    page.on("pageerror", (err) => {
      throw new Error(`Uncaught JS runtime error: ${err.message}`);
    });
  });

  // 1. Customer Role Pages (/account/*) & Admin Route Protection
  test("1. Customer account pages load and admin routes remain blocked", async ({ page }) => {
    test.skip(
      !ACCOUNTS.customer.email || !ACCOUNTS.customer.password,
      "Customer test credentials not configured in .env"
    );

    await loginAs(page, ACCOUNTS.customer.email, ACCOUNTS.customer.password);

    const accountRoutes = [
      "/account/profile",
      "/account/orders",
      "/account/coupons",
      "/account/settings",
    ];

    for (const route of accountRoutes) {
      await page.goto(`${BASE_URL}${route}`);
      await expect(page.getByRole("heading").first()).toBeVisible();
    }

    // Verify customer cannot access admin management pages
    await page.goto(`${BASE_URL}/admin/showtimes`);
    await expect(page.locator(".showtime-form")).toHaveCount(0);
  });

  // 2. Staff Role Pages (Showtimes & POS Counter Mode)
  test("2. Staff pages and POS counter mode render properly", async ({ page }) => {
    test.skip(
      !ACCOUNTS.staff.email || !ACCOUNTS.staff.password,
      "Staff test credentials not configured in .env"
    );

    await loginAs(page, ACCOUNTS.staff.email, ACCOUNTS.staff.password);

    await page.goto(`${BASE_URL}/admin/showtimes`);
    await expect(page.locator(".admin-showtimes-page")).toBeVisible();

    const sellBtn = page.locator("button.showtime-sell-button:not([disabled])").first();
    if ((await sellBtn.count()) > 0) {
      await sellBtn.click();
      await expect(page).toHaveURL(/\/seats\/\d+/);
      await expect(page.locator(".pos-mode-banner")).toBeVisible();
    }
  });

  // 3. Admin Role Pages (/admin/*)
  test("3. All admin management pages render properly", async ({ page }) => {
    test.skip(
      !ACCOUNTS.admin.email || !ACCOUNTS.admin.password,
      "Admin test credentials not configured in .env"
    );

    await loginAs(page, ACCOUNTS.admin.email, ACCOUNTS.admin.password);

    const adminRoutes = [
      "/admin",
      "/admin/movies",
      "/admin/halls",
      "/admin/users",
      "/admin/settings",
      "/admin/bookings",
      "/admin/showtimes",
      "/admin/private-screenings",
    ];

    for (const route of adminRoutes) {
      await page.goto(`${BASE_URL}${route}`);
      await expect(page.getByRole("heading").first()).toBeVisible();
    }

    // Verify scheduling form renders on /admin/showtimes
    await page.goto(`${BASE_URL}/admin/showtimes`);
    await expect(page.locator(".showtime-form")).toBeVisible();
  });
});