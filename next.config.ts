import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  // Disabled because @opennextjs/cloudflare does not yet support Next.js 16
  // Cache Components / partialPrefetching on workerd (causes setTimeout and
  // ResponseCache HTTP 500 hangs; tracked in opennextjs-cloudflare#1318).
  // Disabled because React 19 StrictMode triggers false-positive Ant Design v5
  // @ant-design/cssinjs useEffectCleanupRegister dev warnings during route transitions.
  reactStrictMode: false,
  images: {
    unoptimized: true,
  },
  poweredByHeader: false,
};

export default nextConfig;
