import path from "node:path"
import { defineConfig } from "vitest/config"

export default defineConfig({
  resolve: { alias: { "@": path.resolve(__dirname, "src") } },
  // Cold jsdom renders take over five seconds on the two-CPU build machine when
  // every workspace tests at once; a wider bound keeps the gate from flaking.
  test: { environment: "jsdom", setupFiles: ["./src/test/setup.ts"], testTimeout: 20_000 },
})
