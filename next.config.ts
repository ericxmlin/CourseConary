import type { NextConfig } from 'next'

const basePath = process.env.NEXT_PUBLIC_DEMO_PATH
const config: NextConfig = {
  devIndicators: false,
  poweredByHeader: false,
  ...(basePath
    ? {
        output: 'export',
        distDir: 'out' + basePath,
        trailingSlash: true,
        basePath,
        images: { unoptimized: true },
      }
    : {
        async rewrites() {
          return [{ source: '/api/:path*', destination: 'http://127.0.0.1:3113/api/:path*' }]
        },
        async headers() {
          return [
            {
              source: '/:path*',
              headers: [
                { key: 'Referrer-Policy', value: 'no-referrer' },
                { key: 'X-Content-Type-Options', value: 'nosniff' },
                { key: 'X-Frame-Options', value: 'DENY' },
              ],
            },
          ]
        },
      }),
}
export default config
