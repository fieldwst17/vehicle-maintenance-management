import type { NextConfig } from "next";
import { PHASE_DEVELOPMENT_SERVER } from "next/constants";

export default function nextConfig(phase: string): NextConfig {
  const isDev = phase === PHASE_DEVELOPMENT_SERVER;

  return {
    cacheComponents: true,
    partialPrefetching: true,
    turbopack: {
      rules: {
        "*.css": {
          loaders: ["@tailwindcss/turbopack"],
          as: "*.css",
        },
        // LocatorJS: Alt+click a component in the browser to open its source (dev only)
        ...(isDev && {
          // the loader itself skips node_modules
          "**/*.{tsx,jsx}": {
            loaders: [
              {
                loader: "@locator/webpack-loader",
                options: { env: "development" },
              },
            ],
          },
        }),
      },
    },
  };
}
