import type { NextConfig } from 'next';

const isDev = process.env.NODE_ENV === 'development';

// Public pages from the old shop. Send bookmarks and search results to the landing page.
const retiredPaths = [
  '/shop/:path*',
  '/brands/:path*',
  '/about',
  '/contact',
  '/privacy',
  '/terms',
  '/login',
  '/checkout',
  '/activity/:path*',
  '/ref/:path*',
];

// 'unsafe-inline' is needed because Next.js inlines its bootstrap scripts, and nonces would
// force the static page to render on every request. The page renders no user input.
// 'wasm-unsafe-eval' lets the hero's 3D models be decompressed (WebAssembly only, not eval).
const contentSecurityPolicy = [
  "default-src 'none'",
  `script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'${isDev ? " 'unsafe-eval'" : ''}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
  "font-src 'self'",
  `connect-src 'self'${isDev ? ' ws:' : ''}`,
  "manifest-src 'self'",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'none'",
].join('; ');

const securityHeaders = [
  { key: 'Content-Security-Policy', value: contentSecurityPolicy },
  { key: 'Strict-Transport-Security', value: 'max-age=31536000' },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' },
  {
    key: 'Permissions-Policy',
    value: 'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
  },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  images: {
    // The optimizer endpoint is public: only let it process the images the page uses.
    localPatterns: [{ pathname: '/produk/*.webp', search: '' }],
    qualities: [75],
  },
  async headers() {
    return [{ source: '/:path*', headers: securityHeaders }];
  },
  async redirects() {
    return retiredPaths.map((source) => ({ source, destination: '/', permanent: false }));
  },
};

export default nextConfig;
