import type { NextConfig } from "next";

const config: NextConfig = {
  transpilePackages: ["@api-sherlock/shared"],
  async rewrites() {
    const api = process.env.API_URL ?? "http://127.0.0.1:4000";
    return [{ source: "/api/:path*", destination: `${api}/api/:path*` }];
  },
};

export default config;
