/** @type {import('next').NextConfig} */
const nextConfig = {
  experimental: { serverComponentsExternalPackages: ['@vercel/blob'] },
  // Bump the directory version when replacing any encoded assets.
  async headers() {
    return [{
      source: '/fast/v1/:path*',
      headers: [{ key: 'Cache-Control', value: 'public, max-age=31536000, immutable' }],
    }]
  },
  async rewrites() {
    const artwork = require('./utils/tokenArtwork')
    const afterFiles = Object.entries(artwork).flatMap(([type, sources]) =>
      sources.map((base, index) => ({
        source: `/token-art/${type}/${index}/:id([0-9]{1,8}).png`,
        destination: `${base}/:id.png`,
      }))
    )
    return {
      beforeFiles: [
        { source: '/', has: [{ type: 'host', value: 'build[.]tacotribe[.]shop' }], destination: '/build-a-taco.html' },
        { source: '/build-a-taco', destination: '/build-a-taco.html' },
      ],
      afterFiles,
      fallback: [],
    }
  },
  images: {
    unoptimized: true,
    remotePatterns: [
        {
          protocol: "https",
          hostname: "**",
        },
    ]
},
    reactStrictMode: false,
}

module.exports = nextConfig
