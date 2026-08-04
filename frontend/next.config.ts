import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  async rewrites() {
    return [
      {
        // This catches any request made to /api/...
        source: '/api/:path*',
        
        // And proxies it to localhost:8080/...
        destination: 'http://localhost:8080/api/:path*', 
      },
    ];
  },
};

export default nextConfig;