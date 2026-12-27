import type { NextConfig } from "next";
const config: NextConfig = {
  output: "standalone",
  poweredByHeader: false,
  devIndicators: false,
  serverExternalPackages: ["argon2", "@prisma/client", "@prisma/adapter-pg"],
  experimental: { cpus: 2 },
};
export default config;
