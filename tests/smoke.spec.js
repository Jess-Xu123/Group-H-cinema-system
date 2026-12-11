import { test, expect } from "@playwright/test";

test.setTimeout(60000);

const BASE_URL = process.env.TEST_URL || "http://localhost:5173";

test.describe("Rio Cinema Basic Page Smoke Tests", () => {
  test.beforeEach(async ({ page }) => {
    page.on("pageerror", (err) => {
      throw new Error(`Uncaught JS error on page: ${err.message}`);
    });
  });

  test("1. Public pages (Home, Movies, Showtimes, Private Screenings) render properly", async ({ page }) => {
    for (const route of ["/", "/movies", "/showtimes", "/private-screenings"]) {
      await page.goto(`${BASE_URL}${route}`);
      await expect(page.getByRole("heading").first()).toBeVisible();
    }
  });

  test("2. Navigating from showtimes to movie details and seat selection works", async ({ page }) => {
    await page.goto(`${BASE_URL}/showtimes`);

    const firstSlot = page.locator("a.showtimes-slot").first();
    if ((await firstSlot.count()) > 0) {
      await firstSlot.click();
      // Matches your App.jsx route: /movie/:id
      await expect(page).toHaveURL(/\/movie\/\d+/);
      await expect(page.locator(".movie-detail-hero")).toBeVisible();

      const selectSeatsBtn = page.locator("button.movie-select-seats");
      if ((await selectSeatsBtn.count()) > 0) {
        await selectSeatsBtn.click();
        await expect(page).toHaveURL(/\/seats\/\d+/);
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

  test("4. Unauthenticated access to protected routes is blocked", async ({ page }) => {
    await page.goto(`${BASE_URL}/admin/showtimes`);
    await expect(page.locator(".showtime-form")).toHaveCount(0);

    await page.goto(`${BASE_URL}/account/profile`);
    await expect(page).not.toHaveURL(/\/account\/profile$/);
  });
});