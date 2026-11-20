import type { NextConfig } from 'next';
import { allowedImageHosts } from './lib/image-hosts';

const nextConfig: NextConfig = {
  serverExternalPackages: ['pg', 'bcryptjs'],
  poweredByHeader: false,
  images: {
    // Same allowlist the manager forms validate against, so a saved URL always renders.
    remotePatterns: allowedImageHosts().map((hostname) => ({ protocol: 'https' as const, hostname })),
  },
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'X-Frame-Options', value: 'DENY' },
        ],
      },
    ];
  },
};

export default nextConfig;
