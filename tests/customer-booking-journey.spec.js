import { test, expect } from "@playwright/test";

// Defaults to local Vite dev server; override with TEST_URL to test the deployed site
const BASE_URL = process.env.TEST_URL || "http://localhost:5173";

test.describe("Rio Cinema Basic Page Smoke Tests", () => {
  // Listen for uncaught runtime JS errors on every page to catch blank/crashed screens
  test.beforeEach(async ({ page }) => {
    page.on("pageerror", (err) => {
      throw new Error(`Uncaught JS error on page: ${err.message}`);
    });
  });

  test("1. Home, Movies, and Showtimes pages render properly", async ({
    page,
  }) => {
    // Visit home page
    await page.goto(`${BASE_URL}/`);
    await expect(page.locator("nav")).toBeVisible();

    // Visit movies catalog page
    await page.goto(`${BASE_URL}/movies`);
    await expect(page.getByRole("heading").first()).toBeVisible();

    // Visit showtimes schedule page
    await page.goto(`${BASE_URL}/showtimes`);
    await expect(page.getByRole("heading").first()).toBeVisible();
  });

  test("2. Navigating from showtimes to movie details and seat selection works", async ({
    page,
  }) => {
    await page.goto(`${BASE_URL}/showtimes`);

    // Click the first available showtime link to navigate to the movie detail page
    const firstSlot = page.locator("a.showtimes-slot").first();
    if ((await firstSlot.count()) > 0) {
      await firstSlot.click();
      await expect(page).toHaveURL(/\/movie\/\d+/);
      await expect(page.locator(".movie-detail-hero")).toBeVisible();

      // If a screening slot is available for the selected date, test entering the seat map
      const selectSeatsBtn = page.locator("button.movie-select-seats");
      if ((await selectSeatsBtn.count()) > 0) {
        await selectSeatsBtn.click();
        await expect(page).toHaveURL(/\/seats\/\d+/);
        // Verify the seat map renders without error banners
        await expect(page.locator(".seat-map-panel")).toBeVisible();
        await expect(page.locator(".showtimes-error")).toHaveCount(0);
      }
    }
  });

  test("3. Login and registration forms display properly", async ({ page }) => {
    await page.goto(`${BASE_URL}/login`);
    await expect(page.locator('input[type="email"]')).toBeVisible();
    await expect(page.locator('input[type="password"]')).toBeVisible();

    await page.goto(`${BASE_URL}/register`);
    await expect(page.locator('input[type="email"]')).toBeVisible();
  });

  test("4. Unauthenticated access to admin routes is blocked", async ({
    page,
  }) => {
    await page.goto(`${BASE_URL}/admin/showtimes`);
    // Ensure the admin showtime scheduling form is not exposed to unauthenticated users
    await expect(page.locator(".showtime-form")).toHaveCount(0);
  });
});
