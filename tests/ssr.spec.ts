import { test, expect, type Page } from '@playwright/test';

/**
 * Pages rendered on the server with their data (see src/lib/server/api.ts).
 *
 * For each page: the HTML the server sends already holds the list, the browser does not ask the API for that list
 * again on load, and React logs no hydration error. Read-only apart from the sign-in itself (which records a login).
 *
 *   E2E_ADMIN_EMAIL=you@example.com E2E_ADMIN_PASSWORD='...' BASE_URL=http://localhost:3000 npx playwright test tests/ssr.spec.ts
 */
const ADMIN_EMAIL = process.env.E2E_ADMIN_EMAIL;
const ADMIN_PASSWORD = process.env.E2E_ADMIN_PASSWORD;
const BASE_URL = process.env.BASE_URL || 'http://localhost:3000';

/** Each page, and the API list it must not fetch again on load. */
const PAGES: { path: string; api: RegExp }[] = [
  { path: '/customers', api: /\/api\/customers\?/ },
  { path: '/products', api: /\/api\/products\?/ },
  { path: '/orders', api: /\/api\/invoices\?/ },
  { path: '/orders/pending', api: /\/api\/invoices\?/ },
  { path: '/invoices', api: /\/api\/invoices\?/ },
];

async function signIn(page: Page) {
  await page.goto(`${BASE_URL}/login`);
  await page.fill('input[type="email"]', ADMIN_EMAIL!);
  await page.fill('input[type="password"]', ADMIN_PASSWORD!);
  await page.click('button[type="submit"]');
  await page.waitForURL((url) => !url.pathname.startsWith('/login'));
}

test.describe('Server-rendered pages', () => {
  test.beforeEach(async ({ page }) => {
    test.skip(!ADMIN_EMAIL || !ADMIN_PASSWORD, 'Set E2E_ADMIN_EMAIL and E2E_ADMIN_PASSWORD to run end-to-end tests');
    await signIn(page);
  });

  test('sign-in sets the httpOnly session cookie', async ({ page }) => {
    const cookie = (await page.context().cookies()).find((c) => c.name === 'ob_session');
    expect(cookie, 'session cookie').toBeTruthy();
    expect(cookie!.httpOnly).toBe(true);
  });

  for (const { path, api } of PAGES) {
    test(`${path} arrives with its data`, async ({ page }) => {
      // The raw HTML, before any script runs: it must hold table rows, not the "Verifying session" screen.
      const html = await (await page.request.get(`${BASE_URL}${path}`)).text();
      expect(html).not.toContain('Verifying session');
      expect(html).toMatch(/<tr[^>]*data-state|<tbody[\s\S]*?<tr/);

      const errors: string[] = [];
      page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
      page.on('pageerror', (e) => errors.push(e.message));
      const refetches: string[] = [];
      page.on('request', (r) => { if (api.test(r.url())) refetches.push(r.url()); });

      await page.goto(`${BASE_URL}${path}`, { waitUntil: 'networkidle' });
      expect(errors.filter((e) => /hydrat|did not match|server rendered/i.test(e)), 'hydration errors').toEqual([]);
      expect(refetches, 'list fetched again in the browser').toEqual([]);
    });
  }

  test('a filter loads in the browser without a server round trip', async ({ page }) => {
    await page.goto(`${BASE_URL}/customers`, { waitUntil: 'networkidle' });
    const documents: string[] = [];
    page.on('request', (r) => { if (r.resourceType() === 'document' || r.headers()['rsc']) documents.push(r.url()); });
    const apiCall = page.waitForRequest(/\/api\/customers\?.*search=/);
    await page.getByPlaceholder(/search/i).first().fill('zz');
    await apiCall;
    expect(documents, 'server render on filter change').toEqual([]);
    expect(page.url()).toContain('q=zz');
  });
});
