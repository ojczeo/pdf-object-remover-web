import { defineConfig } from "vitest/config";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
  plugins: [tailwindcss()],
  base: "./",
  assetsInclude: ["**/*.wasm"],
  worker: {
    format: "es",
  },
  test: {
    environment: "node",
  },
});
