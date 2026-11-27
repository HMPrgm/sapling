import type { NextConfig } from 'next';

const backendUrl = process.env.BACKEND_URL || 'http://localhost:8080';

const nextConfig: NextConfig = {
  output: 'standalone',
  async rewrites() {
    return [
      {
        // This catches any request made to /api/...
        source: '/api/:path*',

        // And proxies it to the Go backend
        destination: `${backendUrl}/api/:path*`,
      },
    ];
  },
};

export default nextConfig;