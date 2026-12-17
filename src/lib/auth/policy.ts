import type { Role } from '@/lib/jwt';

/**
 * Default role matrix for API routes.
 *
 * `requireAuth(req)` without an explicit role list consults this table, so
 * every route is covered even when its handler only asks for "a signed-in
 * user". Handlers that pass roles explicitly keep their own rule.
 *
 * Roles: ADMIN (owner, everything), OPTOMETRIST (clinic + stock + purchases),
 * CASHIER (billing, customers, prescriptions entry, returns).
 */

type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

interface Rule {
  /** Tested against the pathname without the /api prefix, e.g. "/purchases/abc" */
  match: RegExp;
  /** Methods the rule applies to; omit for all methods */
  methods?: Method[];
  roles: Role[];
}

const ALL: Role[] = ['ADMIN', 'OPTOMETRIST', 'CASHIER'];
const ADMIN: Role[] = ['ADMIN'];
const BACK_OFFICE: Role[] = ['ADMIN', 'OPTOMETRIST'];
const WRITES: Method[] = ['POST', 'PUT', 'PATCH', 'DELETE'];

/** First matching rule wins. */
const RULES: Rule[] = [
  // Everyone signed in
  { match: /^\/auth\//, roles: ALL },
  { match: /^\/settings/, methods: ['GET'], roles: ALL },
  { match: /^\/products\/next-barcode/, roles: BACK_OFFICE },
  { match: /^\/inventory\/stock\//, methods: ['GET'], roles: ALL },

  { match: /^\/users\/staff$/, methods: ['GET'], roles: ALL },

  // Owner only
  { match: /^\/accounts\/tax-ledgers/, roles: BACK_OFFICE },
  { match: /^\/accounts/, roles: ADMIN },
  { match: /^\/(users|api-keys|audit-logs|database-maintenance|backups|system|system-health|license|settings)/, roles: ADMIN },
  { match: /^\/(offers|free-packages|locations|categories|product-attributes|masters)/, methods: WRITES, roles: BACK_OFFICE },
  { match: /^\/offers\/validate/, roles: ALL },
  { match: /^\/customers\/[^/]+$/, methods: ['DELETE'], roles: ADMIN },
  { match: /^\/products\/[^/]+$/, methods: ['DELETE'], roles: ADMIN },
  { match: /^\/invoices\/[^/]+\/void/, roles: ADMIN },

  // Back office: stock, purchases, suppliers, reports
  { match: /^\/(purchases|purchase-returns|vendors|inventory|reports|exports|barcodes|expenses)/, roles: BACK_OFFICE },
  { match: /^\/products\/[^/]+$/, methods: ['PUT', 'PATCH'], roles: BACK_OFFICE },

  // Billing: everything else (invoices, payments, customers, prescriptions,
  // products read/create, lab jobs, sales returns, shortcuts, visitor logs)
  { match: /.*/, roles: ALL },
];

export function defaultRolesFor(method: string, pathname: string): Role[] {
  const path = pathname.replace(/^\/api/, '').replace(/\/+$/, '') || '/';
  const m = method.toUpperCase() as Method;
  for (const rule of RULES) {
    if (!rule.match.test(path)) continue;
    if (rule.methods && !rule.methods.includes(m)) continue;
    return rule.roles;
  }
  return ALL;
}
