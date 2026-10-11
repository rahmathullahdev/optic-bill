import { test, expect } from '@playwright/test';

/**
 * Credentials come from the environment — see tests/customers.spec.ts.
 */
const ADMIN_EMAIL = process.env.E2E_ADMIN_EMAIL;
const ADMIN_PASSWORD = process.env.E2E_ADMIN_PASSWORD;

test.describe('Optics ERP Full Module End-to-End Tests', () => {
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

  test('Module 1: Cashier Workflow (Checkout)', async ({ page }) => {
    await page.goto(`${BASE_URL}/invoices/new`);
    
    // Verify the Checkout Page rendered its critical elements
    await expect(page.locator('text=New Sale').first()).toBeVisible();
    await expect(page.locator('text=Search & Add Products').first()).toBeVisible();
  });

  test('Module 2: Optometrist Workflow (Prescriptions)', async ({ page }) => {
    await page.goto(`${BASE_URL}/prescriptions`);
    
    // Verify Prescriptions page loaded
    await expect(page.locator('text=Prescriptions').first()).toBeVisible();
    await expect(page.locator('text=New Prescription').first()).toBeVisible();
  });

  test('Module 3: Technician Workflow (Lab Jobs)', async ({ page }) => {
    await page.goto(`${BASE_URL}/lab-jobs`);
    
    // Verify Lab Jobs loads
    await expect(page.locator('text=Lab Jobs').first()).toBeVisible();
    await expect(page.locator('text=New Lab Job').first()).toBeVisible();
  });

  test('Module 4: Management Workflow (Reports & Analytics)', async ({ page }) => {
    await page.goto(`${BASE_URL}/reports/daily-statement`);
    
    // Check Analytics
    await expect(page.locator('text=Daily Statement').first()).toBeVisible();
    await expect(page.locator('text=Sales Summary').first()).toBeVisible();
  });

  test('Module 5: Settings & Customization', async ({ page }) => {
    await page.goto(`${BASE_URL}/settings`);
    
    // Verify settings configuration defaults to Business Profile tab
    await expect(page.locator('text=System Settings').first()).toBeVisible();
    await expect(page.locator('text=Store Information').first()).toBeVisible();
    await expect(page.locator('text=Business Name').first()).toBeVisible();
  });
});
