import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  // CHP incidents are matched to neighborhoods server-side (src/lib/conditions/chp.ts reads these via fs).
  outputFileTracingIncludes: {
    "/api/conditions": ["./public/data/neighborhoods.geojson", "./public/data/la/neighborhoods.geojson"],
  },
  // LA is switched off for now; old links land on the Bay Area map.
  async redirects() {
    return [{ source: "/la", destination: "/", permanent: false }];
  },
  partialPrefetching: true,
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
