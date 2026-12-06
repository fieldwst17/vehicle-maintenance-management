"use client";

import { useEffect } from "react";

/**
 * LocatorJS runtime (dev only): Alt+click an element to open its source.
 * Reads the `data-locatorjs` attributes added by @locator/webpack-loader (see next.config.ts).
 */
export function LocatorRuntime() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "development") return;
    import("@locator/runtime").then(({ default: setupLocatorUI }) => setupLocatorUI());
  }, []);
  return null;
}
