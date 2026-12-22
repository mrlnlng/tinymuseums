import type { NextConfig } from 'next'

const SECURITY_HEADERS = [
  { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains' },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
]

// A token in the query string must never travel in a Referer header.
const TOKEN_PAGE_HEADERS = [{ key: 'Referrer-Policy', value: 'no-referrer' }]

const config: NextConfig = {
  assetPrefix: process.env.NEXT_PUBLIC_STATIC_BASE_URL || undefined,
  crossOrigin: process.env.NEXT_PUBLIC_STATIC_BASE_URL ? 'anonymous' : undefined,
  // Test switches such as ?paintings=N stay out of production builds except the gamma branch's.
  env: { NEXT_PUBLIC_TEST_SWITCHES: process.env.AWS_BRANCH === 'gamma' ? 'on' : '' },
  transpilePackages: ['@tiny/core'],
  serverExternalPackages: ['pg', '@aws-sdk/client-s3', '@aws-sdk/client-sesv2', '@aws-sdk/s3-request-presigner'],
  eslint: { ignoreDuringBuilds: true },
  poweredByHeader: false,
  // Shared server code builds paths at run time (repoRoot from process.cwd()), so the tracer copies whole
  // folders into every route: public/ art and the game's sources took the server bundle past Amplify's
  // 220 MB limit. The server never reads them (public/ is served as static files), so leave them out.
  // .amplify-npm is the npm cache amplify.yml keeps between builds: over 500 MB, and never needed at run time.
  // The game's page (defold-bundle.ts) is the one file read at request time: amplify.yml copies its
  // index.html to defold-page/ (DEFOLD_BUNDLE_DIR), and the rest of the bundle to public/__defold.
  outputFileTracingIncludes: { '/**': ['./defold-page/index.html'] },
  outputFileTracingExcludes: {
    '/**': ['./public/**', './.amplify-npm/**', '../visitor-defold/**', '../../node_modules/@img/sharp-libvips-linuxmusl-x64/**'],
  },
  expireTime: 3600,
  async rewrites() {
    // The game's API base is /__defold/ (its page's <base>), so its api/ calls arrive here.
    return { beforeFiles: [{ source: '/__defold/api/:path*', destination: '/api/:path*' }], afterFiles: [], fallback: [] }
  },
  async headers() {
    return [
      { source: '/:path*', headers: SECURITY_HEADERS },
      { source: '/account/verify', headers: TOKEN_PAGE_HEADERS },
      { source: '/account/reset', headers: TOKEN_PAGE_HEADERS },
      { source: '/account/email', headers: TOKEN_PAGE_HEADERS },
      { source: '/account/unsubscribe', headers: TOKEN_PAGE_HEADERS },
    ]
  },
}

export default config
