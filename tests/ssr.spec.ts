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

/** Opens a page signed in; fails on hydration errors and returns the API calls matching `api` made while loading. */
async function openWithoutRefetch(page: Page, path: string, api: RegExp): Promise<string[]> {
  const errors: string[] = [];
  const refetches: string[] = [];
  const onConsole = (m: { type(): string; text(): string }) => { if (m.type() === 'error') errors.push(m.text()); };
  const onError = (e: Error) => errors.push(e.message);
  const onRequest = (r: { url(): string }) => { if (api.test(r.url())) refetches.push(r.url()); };
  page.on('console', onConsole); page.on('pageerror', onError); page.on('request', onRequest);
  await page.goto(`${BASE_URL}${path}`, { waitUntil: 'networkidle' });
  page.off('console', onConsole); page.off('pageerror', onError); page.off('request', onRequest);
  expect(errors.filter((e) => /hydrat|did not match|server rendered/i.test(e)), `${path}: hydration errors`).toEqual([]);
  return refetches;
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

  test('the dashboard arrives with its figures', async ({ page }) => {
    const html = await (await page.request.get(`${BASE_URL}/`)).text();
    expect(html).not.toContain('Loading ERP dashboard');
    expect(html).toContain('Lab Jobs Pipeline');
    // The counters card is streamed in after the rest of the page, still within the same response.
    expect(html, 'counters streamed into the page').toContain('Pending orders');
    const refetches = await openWithoutRefetch(page, '/', /\/api\/(reports\/(sales|revenue|customers|counters|low-stock)|invoices\?|lab-jobs\?|prescriptions\?)/);
    expect(refetches, 'dashboard data fetched again in the browser').toEqual([]);
  });

  test('record pages arrive with their record', async ({ page }) => {
    test.setTimeout(180_000);
    // One real id per record type, read through the API with the signed-in token (GET only).
    const token = await page.evaluate(() => JSON.parse(localStorage.getItem('optics_session') || '{}').token as string);
    const api = async (p: string) => (await page.request.get(`${BASE_URL}/api${p}`, { headers: { authorization: `Bearer ${token}` } })).json();
    const first = (r: any) => { const rows = Array.isArray(r.data) ? r.data : r.data?.data || []; return rows[0] || null; };
    const id = (row: any) => (row ? String(row.id ?? row._id) : null);
    const [customer, product, invoice, rx, vendor, user, category, payment] = await Promise.all(
      ['/customers?limit=1', '/products?limit=1', '/invoices?limit=1', '/prescriptions?limit=1', '/vendors', '/users', '/categories', '/payments?limit=1'].map(async (p) => first(await api(p))),
    );

    /** path, marker the server HTML must hold, loading text it must not, API the browser must not call again. */
    const RECORDS: [string | null, string | undefined, RegExp, RegExp][] = [
      [customer && `/customers/${id(customer)}`, customer?.fullName, /Loading|Verifying/, /\/api\/customers\/[^/]+(\?|$)/],
      [customer && `/customers/${id(customer)}/edit`, 'Full Name', /Loading|Verifying/, /\/api\/customers\/[^/]+$/],
      [customer && `/customers/${id(customer)}/prescriptions`, customer?.fullName, /Loading\.\.\./, /\/api\/(customers\/|prescriptions\/customer)/],
      [product && `/products/${id(product)}`, product?.name, /Loading|Verifying/, /\/api\/products\/[^/]+$/],
      [product && `/products/${id(product)}/edit`, product?.name, /Loading|Verifying/, /\/api\/products\/[^/]+$/],
      [invoice && `/orders/${id(invoice)}`, invoice?.invoiceNumber, /Loading|Verifying/, /\/api\/(invoices\/[^/]+$|customers\/|sales-returns|settings)/],
      [invoice && `/orders/${id(invoice)}/edit`, 'Edit Order', /Verifying/, /\/api\/(invoices\/[^/]+$|customers\/)/],
      [invoice && `/orders/${id(invoice)}/order-form`, invoice?.invoiceNumber, /Loading|Verifying/, /\/api\/(invoices\/[^/]+$|customers\/|settings|prescriptions\/)/],
      [invoice && `/invoices/${id(invoice)}`, invoice?.invoiceNumber, /Loading|Verifying/, /\/api\/invoices\/[^/]+$/],
      [rx && `/prescriptions/${id(rx)}`, rx?.prescriptionNumber, /Loading\.\.\./, /\/api\/(prescriptions\/|customers\/)/],
      [rx && `/prescriptions/${id(rx)}/edit`, rx?.prescriptionNumber, /Loading\.\.\./, /\/api\/prescriptions\/[^/]+$/],
      [vendor && `/vendors/${id(vendor)}`, vendor?.name || vendor?.companyName, /Verifying/, /\/api\/vendors\//],
      [user && `/users/${id(user)}`, user?.email, /Loading|Verifying/, /\/api\/users\/[^/]+$/],
      [category && `/categories/${id(category)}`, category?.name, /Loading category/, /\/api\/categories\/[^/]+$/],
      [payment && `/payments/${id(payment)}`, 'Transaction Details', /Loading payment/, /\/api\/payments\/[^/]+$/],
    ];

    for (const [path, marker, loading, api] of RECORDS) {
      if (!path || !marker) continue; // no record of that kind in this dataset
      const html = (await (await page.request.get(`${BASE_URL}${path}`)).text()).replace(/<script[\s\S]*?<\/script>/g, '');
      expect(html, `${path}: record in the server HTML`).toContain(marker);
      expect(html, `${path}: loading state in the server HTML`).not.toMatch(loading);
      const refetches = await openWithoutRefetch(page, path, api);
      expect(refetches, `${path}: record fetched again in the browser`).toEqual([]);
    }
  });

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
