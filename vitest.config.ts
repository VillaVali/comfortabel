import { defineConfig } from "vitest/config";
import path from "path";

export default defineConfig({
  test: {
    include: ["server/**/*.test.ts"],
    environment: "node",
    globals: false,
    // Transactional MySQL integration fixtures run one worker to prevent
    // concurrent test-batch resets from causing locks or false count failures.
    pool: "forks",
    poolOptions: { forks: { singleFork: true } },
  },
  resolve: {
    alias: {
      "@shared": path.resolve(import.meta.dirname, "shared"),
    },
  },
});
