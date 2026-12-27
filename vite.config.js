import { defineConfig } from "vite";
import { fileURLToPath } from "node:url";

const rootFile = fileURLToPath(new URL("./take_a_leap_plataforma_integrada.html", import.meta.url));

export default defineConfig({
  base: "/take-a-leap/",
  build: {
    outDir: "dist",
    emptyOutDir: true,
    rollupOptions: {
      input: { index: rootFile },
      output: {
        entryFileNames: "assets/[name]-[hash].js",
        chunkFileNames: "assets/[name]-[hash].js",
        assetFileNames: "assets/[name]-[hash][extname]",
      },
    },
  },
});
