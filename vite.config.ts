import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  server: { port: 5173 },
  // A local desktop app: the main bundle (~230 KB gzipped) holds every visual and the
  // statistics engine. The Anthropic SDK is already split off and loads on first use.
  build: { chunkSizeWarningLimit: 800 },
  test: {
    include: ["src/**/*.test.ts"],
  },
});
