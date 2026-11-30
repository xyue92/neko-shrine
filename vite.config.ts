import { defineConfig } from "vite";

export default defineConfig({
  // On GitHub Pages the site lives under /<repo>/, so assets need that base.
  // The deploy workflow sets VITE_BASE=/neko-shrine/; locally it stays "/".
  base: process.env.VITE_BASE ?? "/",
  server: {
    host: true, // expose on LAN so you can test on a phone
    port: 5173,
    proxy: {
      // Forward API calls to the backend (server/, default port 8787).
      "/api": {
        target: "http://localhost:8787",
        changeOrigin: true,
      },
    },
  },
  build: {
    target: "es2020",
  },
});
