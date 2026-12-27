import { defineConfig } from "vite";

export default defineConfig({
  base: "/take-a-leap/",
  build: {
    outDir: "dist",
    emptyOutDir: true,
    rollupOptions: {
      input: "take_a_leap_plataforma_integrada.html",
    },
  },
});
