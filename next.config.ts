import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  // CHP incidents are matched to neighborhoods server-side (src/lib/conditions/chp.ts reads these via fs).
  outputFileTracingIncludes: {
    "/api/live": ["./public/data/bay/neighborhoods.geojson"],
    // X reports at a highway crossing take their place name from the outline that contains it.
    "/api/reports": ["./public/data/bay/neighborhoods.geojson"],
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
