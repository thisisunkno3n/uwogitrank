import path from "node:path";
import { defineConfig } from "vitest/config";
import { BASE_PATH } from "./src/basePath";

export default defineConfig({
  test: {
    environment: "node",
    // `next build` inlines this from next.config.ts. Without it `<Link>` renders no prefix.
    env: { __NEXT_ROUTER_BASEPATH: BASE_PATH },
    include: ["tests/**/*.test.ts", "tests/**/*.test.tsx"],
  },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "src"),
    },
  },
});
