import { createClient } from '@sanity/client';

/**
 * Server-only Sanity configuration.
 *
 * SECURITY: there is intentionally no fallback token and no fallback project id
 * here. A credential committed to source is a credential every clone of this
 * repository can use against the live `production` dataset, which holds customer
 * PII, prescription/eye-exam data and password hashes.
 *
 * The write token is required at runtime, so every consuming route handler will
 * fail loudly instead of silently running unauthenticated.
 */
const projectId = process.env.NEXT_PUBLIC_SANITY_PROJECT_ID;
const dataset = process.env.NEXT_PUBLIC_SANITY_DATASET || 'production';
const apiVersion = process.env.NEXT_PUBLIC_SANITY_API_VERSION || '2025-02-19';
const token = process.env.SANITY_API_WRITE_TOKEN || process.env.SANITY_API_READ_TOKEN;

const isServer = typeof window === 'undefined';

if (isServer) {
  if (!projectId) {
    throw new Error(
      'NEXT_PUBLIC_SANITY_PROJECT_ID is not set. Copy .env.example to .env.local and fill it in.'
    );
  }

  if (!token) {
    throw new Error(
      'SANITY_API_WRITE_TOKEN is not set. The server needs a token to read and write data. ' +
        'Issue one from the Sanity manage dashboard and set it in .env.local — never commit it.'
    );
  }
}

export const sanityConfig = {
  projectId: projectId || '',
  dataset,
  apiVersion,
  token,
  useCdn: false,
};

/** A query slower than this is written to the server log, to find what makes pages slow on the live site. */
const SLOW_QUERY_MS = 500;

/** The server's client, with every query timed. */
function timedClient() {
  const client = createClient(sanityConfig);
  const fetch = client.fetch.bind(client) as (...args: unknown[]) => Promise<unknown>;
  (client as any).fetch = async (...args: unknown[]) => {
    const started = performance.now();
    try {
      return await fetch(...args);
    } finally {
      const ms = Math.round(performance.now() - started);
      if (ms >= SLOW_QUERY_MS) console.warn(`[slow query] ${ms} ms: ${String(args[0]).replace(/\s+/g, ' ').slice(0, 160)}`);
    }
  };
  return client;
}

export const sanityClient = isServer
  ? timedClient()
  : (new Proxy({}, {
      get(_target, prop) {
        throw new Error(
          `sanityClient.${String(prop)} cannot be called from the browser. All Sanity operations must run through server API routes.`
        );
      },
    }) as any);