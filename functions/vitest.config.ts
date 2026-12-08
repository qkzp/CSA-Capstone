import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["test/**/*.test.ts"],
    // All files share one Firestore emulator and reset the same school doc.
    fileParallelism: false,
    testTimeout: 20_000,
  },
});
