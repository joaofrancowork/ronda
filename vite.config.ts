import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

export default defineConfig({
  base: "./",
  plugins: [react()],
  worker: { format: "es" },
  build: { target: "es2023" },
  // PGlite locates its WebAssembly next to its own module, which pre-bundling would break.
  optimizeDeps: { exclude: ["@electric-sql/pglite"] },
  server: { proxy: process.env.VITE_API_URL ? { "/v1": process.env.VITE_API_URL } : {} },
  test: { include: ["tests/**/*.test.ts"], testTimeout: 20_000 },
});
