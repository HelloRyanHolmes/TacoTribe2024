/** @type {import('next').NextConfig} */
const nextConfig = {
  // Bump the directory version when replacing any encoded assets.
  async headers() {
    return [{
      source: '/fast/v1/:path*',
      headers: [{ key: 'Cache-Control', value: 'public, max-age=31536000, immutable' }],
    }]
  },
  async rewrites() {
    const artwork = require('./utils/tokenArtwork')
    return Object.entries(artwork).flatMap(([type, sources]) =>
      sources.map((base, index) => ({
        source: `/token-art/${type}/${index}/:id([0-9]{1,8}).png`,
        destination: `${base}/:id.png`,
      }))
    )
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
