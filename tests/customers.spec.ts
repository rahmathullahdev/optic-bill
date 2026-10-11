import { test, expect } from '@playwright/test';

/**
 * Credentials are read from the environment. There is deliberately no default
 * account: the app has no seeded admin and no password that bypasses hashing,
 * so a hardcoded pair here would only re-introduce the backdoor it tests.
 *
 *   E2E_ADMIN_EMAIL=you@example.com E2E_ADMIN_PASSWORD='...' npm run test
 */
const ADMIN_EMAIL = process.env.E2E_ADMIN_EMAIL;
const ADMIN_PASSWORD = process.env.E2E_ADMIN_PASSWORD;

test.describe('Optics ERP - Customers Module End-to-End Tests', () => {
  const BASE_URL = 'http://localhost:3000';

  test.beforeEach(async ({ page }) => {
    test.skip(
      !ADMIN_EMAIL || !ADMIN_PASSWORD,
      'Set E2E_ADMIN_EMAIL and E2E_ADMIN_PASSWORD to run end-to-end tests'
    );

    await page.goto(`${BASE_URL}/login`);

    await page.fill('input[type="email"]', ADMIN_EMAIL!);
    await page.fill('input[type="password"]', ADMIN_PASSWORD!);
    await page.click('button[type="submit"]');

    // Wait for successful login and dashboard load by checking for the sidebar logo
    await page.waitForSelector('text=Optics ERP');
  });

  test('Module: All Customers', async ({ page }) => {
    await page.goto(`${BASE_URL}/customers`);
    
    // Verify the Customers Page rendered
    await expect(page.locator('text=Customers').first()).toBeVisible();
    await expect(page.locator('text=Add Customer').first()).toBeVisible();
  });

  test('Module: Marketing Hub (Birthdays & Anniversaries)', async ({ page }) => {
    await page.goto(`${BASE_URL}/customers/marketing`);
    
    // Verify the Marketing Hub loaded
    await expect(page.locator('text=Marketing Hub').first()).toBeVisible();
    await expect(page.locator('text=Birthdays this month').first()).toBeVisible();
    await expect(page.locator('text=Anniversaries this month').first()).toBeVisible();
  });

  test('Module: Offers & Coupons', async ({ page }) => {
    await page.goto(`${BASE_URL}/customers/offers`);
    
    // Verify the Offers Page loaded
    await expect(page.locator('text=Offers & Coupons').first()).toBeVisible();
    await expect(page.locator('text=Create Offer').first()).toBeVisible();
  });

  test('Module: Referral Network', async ({ page }) => {
    await page.goto(`${BASE_URL}/customers/referrals`);
    
    // Verify the Referral Network page loaded
    await expect(page.locator('text=Referral Network').first()).toBeVisible();
    await expect(page.locator('text=Top Referrers').first()).toBeVisible();
  });

  test('Module: Loyalty Program', async ({ page }) => {
    await page.goto(`${BASE_URL}/customers/loyalty`);
    
    // Verify the Loyalty Program page loaded
    await expect(page.locator('text=Loyalty Program').first()).toBeVisible();
    await expect(page.locator('text=Loyalty Leaderboard').first()).toBeVisible();
  });
});
