import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Ship the frozen SQLite snapshot with every server function (see db/client.ts).
  outputFileTracingIncludes: { "/**": ["./frozen/tracker-frozen.db"] },
};

export default nextConfig;
