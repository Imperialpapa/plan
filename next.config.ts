import type { NextConfig } from "next";

/**
 * The key to someone's shared plans lies in the browser, so the pages may load
 * nothing from elsewhere and send nothing there. Next.js puts small scripts
 * into the pages, which is why inline ones have to be allowed.
 */
const contentSecurityPolicy = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${process.env.NODE_ENV === "development" ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' blob: data:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

const GOAL_ID = "[0-9a-f-]{36}";

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  // For the worker that keeps the screens on the device (src/lib/offline/worker.ts).
  env: { BUILT_AT: new Date().toISOString() },
  // Until that worker is ready, a page that can't be loaded waits for the connection to come back. Otherwise the app
  // would give way to the browser's error page.
  experimental: { useOffline: true },
  // Loads its WebAssembly from disk, so it has to stay out of the bundle.
  serverExternalPackages: ["@electric-sql/pglite"],
  // The migrations are read at runtime when the embedded database starts.
  outputFileTracingIncludes: { "/*": ["./drizzle/**/*"] },
  // Where a goal's pages were until the plans moved to the devices.
  redirects: () => [
    { source: `/plans/:id(${GOAL_ID})`, destination: "/plans/goal?id=:id", permanent: true },
    { source: `/plans/:id(${GOAL_ID})/edit`, destination: "/plans/edit?id=:id", permanent: true },
  ],
  headers: () => [
    {
      source: "/(.*)",
      headers: [
        { key: "Content-Security-Policy", value: contentSecurityPolicy },
        { key: "Referrer-Policy", value: "same-origin" },
        { key: "X-Content-Type-Options", value: "nosniff" },
      ],
    },
  ],
};

export default nextConfig;
