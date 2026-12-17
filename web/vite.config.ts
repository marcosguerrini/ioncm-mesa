import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwind from "@tailwindcss/vite";
import { resolve } from "node:path";

export default defineConfig({
  root: resolve(import.meta.dirname),
  plugins: [react(), tailwind()],
  build: { outDir: resolve(import.meta.dirname, "../dist/web"), emptyOutDir: true },
  server: { host: "127.0.0.1", port: 5199, strictPort: true, proxy: { "/api": { target: "http://127.0.0.1:4747", changeOrigin: false } } },
});
