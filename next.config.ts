import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  // Loads its WebAssembly from disk, so it has to stay out of the bundle.
  serverExternalPackages: ["@electric-sql/pglite"],
  // The migrations are read at runtime when the embedded database starts.
  outputFileTracingIncludes: { "/*": ["./drizzle/**/*"] },
};

export default nextConfig;
