import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  // Cloud Agent browsers often open http://127.0.0.1:3000; Next.js otherwise
  // blocks the HMR websocket and the login page never hydrates.
  allowedDevOrigins: ['127.0.0.1'],
};

export default nextConfig;
