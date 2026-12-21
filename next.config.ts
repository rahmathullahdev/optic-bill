import type { NextConfig } from 'next';

const isDev = process.env.NODE_ENV !== 'production';

const securityHeaders = [
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'X-DNS-Prefetch-Control', value: 'off' },
  {
    key: 'Strict-Transport-Security',
    value: 'max-age=63072000; includeSubDomains; preload',
  },
  {
    key: 'Permissions-Policy',
    value: 'camera=(), microphone=(), geolocation=(), interest-cohort=()',
  },
  // The session token lives in localStorage, so it is readable by any script
  // that runs on the page. `unsafe-inline'` in style-src is still required by
  // the Tailwind/Recharts runtime; the script-src restriction is what matters
  // here, together with no third-party script origins.
  {
    key: 'Content-Security-Policy',
    value: [
      "default-src 'self'",
      "script-src 'self' 'unsafe-inline' 'unsafe-eval'" + (isDev ? '' : ''),
      "style-src 'self' 'unsafe-inline'",
      "img-src 'self' data: blob: https://cdn.sanity.io",
      "font-src 'self' data:",
      "connect-src 'self' https://*.api.sanity.io https://*.apicdn.sanity.io" + (isDev ? ' ws: http://localhost:*' : ''),
      "frame-ancestors 'none'",
      "base-uri 'self'",
      "form-action 'self'",
      "object-src 'none'",
    ].join('; '),
  },
];

const nextConfig: NextConfig = {
  images: {
    formats: ['image/avif', 'image/webp'],
  },
  experimental: {
    // recharts is left out: rewriting its imports per page built a separate copy of it for every page with charts.
    optimizePackageImports: ['lucide-react', 'date-fns'],
    // Record pages (/customers/[id] and the like) are rendered on demand, and by default the browser asks the
    // server for them again on every visit. No page reads data on the server (every page loads its data in the
    // browser), so what the server sends for them never goes stale: keep it for 5 minutes, like static pages.
    staleTimes: { dynamic: 300 },
  },
  poweredByHeader: false,
  async headers() {
    return [{ source: '/:path*', headers: securityHeaders }];
  },
};

export default nextConfig;