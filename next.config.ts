import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Every page is per-user and authenticated, so Cache Components would only add Suspense boundaries.
  cacheComponents: false,
  serverExternalPackages: ["@electric-sql/pglite"],
  // DOCX uploads (curriculum map, templates) are up to 10 MB; the files themselves are checked in src/server/docx-read.ts.
  experimental: { serverActions: { bodySizeLimit: "11mb" } },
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
