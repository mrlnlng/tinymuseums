import type { NextConfig } from 'next'

const SECURITY_HEADERS = [
  { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains' },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
]

const config: NextConfig = {
  assetPrefix: process.env.NEXT_PUBLIC_STATIC_BASE_URL || undefined,
  crossOrigin: process.env.NEXT_PUBLIC_STATIC_BASE_URL ? 'anonymous' : undefined,
  // Test switches such as ?paintings=N stay out of production builds except the gamma branch's.
  env: { NEXT_PUBLIC_TEST_SWITCHES: process.env.AWS_BRANCH === 'gamma' ? 'on' : '' },
  transpilePackages: ['@tiny/core'],
  serverExternalPackages: ['pg', '@aws-sdk/client-s3', '@aws-sdk/s3-request-presigner'],
  eslint: { ignoreDuringBuilds: true },
  poweredByHeader: false,
  // The game's page (defold-bundle.ts) is read from disk at request time; on Amplify the bundle is copied to
  // public/__defold, which is not part of the server bundle unless traced in.
  outputFileTracingIncludes: { '/**': ['./public/__defold/index.html'] },
  expireTime: 3600,
  async rewrites() {
    // The game's API base is /__defold/ (its page's <base>), so its api/ calls arrive here.
    return { beforeFiles: [{ source: '/__defold/api/:path*', destination: '/api/:path*' }], afterFiles: [], fallback: [] }
  },
  async headers() {
    return [{ source: '/:path*', headers: SECURITY_HEADERS }]
  },
}

export default config
