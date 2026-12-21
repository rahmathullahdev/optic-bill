import { test, expect, type Page } from '@playwright/test';

/**
 * The browser store (src/lib/browser-store.ts): what a page showed last is kept between visits and shown at once.
 *
 *   E2E_ADMIN_EMAIL=you@example.com E2E_ADMIN_PASSWORD='...' BASE_URL=http://localhost:3000 npx playwright test tests/browser-store.spec.ts
 */
const ADMIN_EMAIL = process.env.E2E_ADMIN_EMAIL;
const ADMIN_PASSWORD = process.env.E2E_ADMIN_PASSWORD;
const BASE_URL = process.env.BASE_URL || 'http://localhost:3000';

async function signIn(page: Page) {
  await page.goto(`${BASE_URL}/login`);
  await page.fill('input[type="email"]', ADMIN_EMAIL!);
  await page.fill('input[type="password"]', ADMIN_PASSWORD!);
  await page.click('button[type="submit"]');
  await page.waitForURL((url) => !url.pathname.startsWith('/login'));
}

/** Keys of every entry in the store. */
const storedKeys = (page: Page) => page.evaluate(() => new Promise<string[]>((resolve) => {
  const req = indexedDB.open('optic-bill', 1);
  req.onsuccess = () => {
    const all = req.result.transaction('responses').objectStore('responses').getAll();
    all.onsuccess = () => resolve((all.result as { key: string }[]).map((e) => e.key));
    all.onerror = () => resolve([]);
  };
  req.onerror = () => resolve([]);
}));

test.describe('Browser store', () => {
  test.beforeEach(async ({ page }) => {
    test.skip(!ADMIN_EMAIL || !ADMIN_PASSWORD, 'Set E2E_ADMIN_EMAIL and E2E_ADMIN_PASSWORD to run end-to-end tests');
    await signIn(page);
  });

  test('a browser-loaded list shows its rows on reload before the API answers', async ({ page }) => {
    await page.goto(`${BASE_URL}/expenses`, { waitUntil: 'networkidle' });
    const t0 = Date.now();
    let apiAnsweredAt = 0;
    page.on('response', (r) => { if (/\/api\/expenses\?/.test(r.url()) && !apiAnsweredAt) apiAnsweredAt = Date.now() - t0; });
    await page.reload();
    await page.locator('tbody tr').first().waitFor({ timeout: 15_000 });
    const rowsAt = Date.now() - t0;
    await page.waitForLoadState('networkidle');
    expect(rowsAt, 'rows shown before the API answered').toBeLessThan(apiAnsweredAt || Infinity);
  });

  test('reference lists are not asked for again when a form opens a second time', async ({ page }) => {
    await page.goto(`${BASE_URL}/customers/new`, { waitUntil: 'networkidle' });
    await page.goto(`${BASE_URL}/expenses`, { waitUntil: 'networkidle' });
    const calls: string[] = [];
    page.on('request', (r) => { if (/\/api\/(settings|masters\/|categories|locations|vendors)$/.test(r.url().split('?')[0]) || /\/api\/settings/.test(r.url())) calls.push(r.url()); });
    await page.goto(`${BASE_URL}/customers/new`, { waitUntil: 'networkidle' });
    expect(calls, 'reference lists fetched again').toEqual([]);
  });

  test('pointing at a nav link loads its page, so the click makes no list request', async ({ page }) => {
    await page.goto(`${BASE_URL}/expenses`, { waitUntil: 'networkidle' });
    const link = page.locator('a[href="/payments"]').first();
    const onHover = page.waitForRequest(/\/api\/payments/);
    await link.hover();
    await onHover;
    await page.waitForLoadState('networkidle');
    const afterClick: string[] = [];
    page.on('request', (r) => { if (/\/api\/payments/.test(r.url())) afterClick.push(r.url()); });
    await link.click();
    await page.waitForLoadState('networkidle');
    expect(afterClick).toEqual([]);
  });

  test('entries carry the user id and signing out wipes them', async ({ page }) => {
    await page.goto(`${BASE_URL}/expenses`, { waitUntil: 'networkidle' });
    await page.waitForTimeout(500); // writes are batched
    const userId = await page.evaluate(() => String(JSON.parse(localStorage.getItem('optics_session') || '{}').user?.id));
    const keys = await storedKeys(page);
    expect(keys.length).toBeGreaterThan(0);
    expect(keys.filter((k) => !k.includes(`|${userId}|`))).toEqual([]);

    await page.getByRole('button', { name: 'Account menu' }).click();
    await page.getByText('Log out').click();
    await page.waitForURL(/\/login/);
    expect(await storedKeys(page)).toEqual([]);
  });
});
