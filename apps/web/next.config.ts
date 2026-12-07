import path from "node:path";
import type { NextConfig } from "next";

// Local development: also read the repo-root .env (Next only reads apps/web/.env*).
// On Vercel there is no such file; set variables in the project settings instead.
try {
  process.loadEnvFile(path.resolve(process.cwd(), "../../.env"));
} catch {
  /* no root .env: fine */
}

const config: NextConfig = {
  // Workspace packages ship TypeScript source; Next compiles them.
  transpilePackages: ["@api-sherlock/shared", "@api-sherlock/api"],
};

export default config;
