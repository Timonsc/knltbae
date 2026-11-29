import { defineConfig } from "vite";

// Relative base so the build works on any GitHub Pages sub-path.
export default defineConfig({
  base: "./",
  build: { target: "es2022" },
});
