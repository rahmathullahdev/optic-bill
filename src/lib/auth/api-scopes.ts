/** What an API key may read. No database code here: the proxy and the browser import it. */
export const API_KEY_PREFIX = 'opk_';

export const API_SCOPES = {
  sales: { label: 'Bills, payments and returns', paths: /^\/(invoices(\/[^/]+)?|payments|sales-returns)$/, example: '/api/invoices' },
  customers: { label: 'Customer list', paths: /^\/customers$/, example: '/api/customers' },
  prescriptions: { label: 'Prescriptions', paths: /^\/prescriptions(\/[^/]+)?$/, example: '/api/prescriptions' },
  products: { label: 'Products and stock', paths: /^\/(products(\/(?!next-barcode$)[^/]+)?|categories)$/, example: '/api/products' },
  purchases: { label: 'Purchases and suppliers', paths: /^\/(purchases|vendors)(\/[^/]+)?$/, example: '/api/purchases' },
  reports: { label: 'Reports', paths: /^\/reports\/[^/]+$/, example: '/api/reports/sales?startDate=2026-04-01&endDate=2026-04-30' },
} as const;
export type ApiScope = keyof typeof API_SCOPES;

/** Keys only ever read, and only the paths of their scopes. */
export function apiKeyMayRead(method: string, path: string, scopes: readonly string[] = Object.keys(API_SCOPES)): boolean {
  const bare = path.replace(/^\/api/, '').replace(/\/+$/, '');
  return method.toUpperCase() === 'GET' && scopes.some((s) => API_SCOPES[s as ApiScope]?.paths.test(bare));
}
