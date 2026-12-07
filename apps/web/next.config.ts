import type { NextConfig } from 'next';

const API = process.env.API_INTERNAL_URL ?? 'http://localhost:4000';
const isDev = process.env.NODE_ENV !== 'production';

// Strict CSP. Video manifests/segments come straight from authorized CDNs (connect-src/media-src https:),
// YouTube only through its official embed (frame-src). No eval in production.
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ''} https://www.gstatic.com`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https:",
  "font-src 'self' data:",
  "media-src 'self' blob: data: https:",
  "connect-src 'self' https: blob:" + (isDev ? ' ws:' : ''),
  "worker-src 'self' blob:",
  'frame-src https://www.youtube.com https://www.youtube-nocookie.com https://checkout.stripe.com',
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self' https://checkout.stripe.com",
  "object-src 'none'",
  ...(isDev ? [] : ['upgrade-insecure-requests']),
].join('; ');

const config: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  output: 'standalone',
  // Metadata is static: always emit it in <head> (Next 15 otherwise streams it into <body> for non-bot clients).
  htmlLimitedBots: /.*/,
  transpilePackages: ['@israeltv/shared'],
  experimental: { optimizePackageImports: ['lucide-react', 'framer-motion'] },
  async rewrites() {
    // Only the versioned public API is proxied; /metrics, /docs, /readyz stay internal to the API service.
    return [{ source: '/api/v1/:path*', destination: `${API}/v1/:path*` }];
  },
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'Content-Security-Policy', value: csp },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(), payment=(self "https://checkout.stripe.com"), picture-in-picture=(self), fullscreen=(self "https://www.youtube.com")' },
          { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains; preload' },
          { key: 'Cross-Origin-Opener-Policy', value: 'same-origin-allow-popups' },
        ],
      },
      { source: '/sw.js', headers: [{ key: 'Cache-Control', value: 'no-cache' }, { key: 'Service-Worker-Allowed', value: '/' }] },
    ];
  },
};
export default config;
