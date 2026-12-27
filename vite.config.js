import { defineConfig } from "vite";
import { resolve } from "node:path";

export default defineConfig({
  base: "/take-a-leap/",
  build: {
    outDir: "dist",
    emptyOutDir: true,
    rollupOptions: {
      input: { index: resolve(__dirname, "take_a_leap_plataforma_integrada.html") },
      output: {
        entryFileNames: "assets/[name]-[hash].js",
        chunkFileNames: "assets/[name]-[hash].js",
        assetFileNames: "assets/[name]-[hash][extname]",
      },
    },
  },
});
