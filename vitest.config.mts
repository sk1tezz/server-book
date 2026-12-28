import { defineConfig } from "vitest/config";
import { resolve } from "node:path";
import { config } from "dotenv";
config({ path: ".env.test", quiet: true });
export default defineConfig({
  resolve: { alias: { "@": resolve("src") } },
  test: {
    include: ["tests/**/*.test.ts"],
    fileParallelism: false,
    testTimeout: 30000,
  },
});
