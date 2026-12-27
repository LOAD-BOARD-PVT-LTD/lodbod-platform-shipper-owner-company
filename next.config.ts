import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  cacheComponents: true,
  partialPrefetching: true,
  // Disabled because React 19 StrictMode + Next.js 16 cacheComponents triggers
  // false-positive Ant Design v5 @ant-design/cssinjs useEffectCleanupRegister
  // dev warnings during route transitions.
  reactStrictMode: false,
  images: {
    unoptimized: true,
  },
  poweredByHeader: false,
};

export default nextConfig;
