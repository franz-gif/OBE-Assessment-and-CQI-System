import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Every page is per-user and authenticated, so Cache Components would only add Suspense boundaries.
  cacheComponents: false,
  serverExternalPackages: ["@electric-sql/pglite"],
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
