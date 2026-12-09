import { defineConfig } from "vitest/config";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
  plugins: [tailwindcss()],
  base: "./",
  assetsInclude: ["**/*.wasm"],
  optimizeDeps: {
    exclude: ["mupdf"],
  },
  worker: {
    format: "es",
  },
  test: {
    environment: "node",
  },
});
