import { defineConfig, loadEnv } from "vite";
export default defineConfig(({ mode }) => ({
  server: {
    host: "127.0.0.1",
    port: 15173,
    strictPort: true,
    proxy: {
      "/api": {
        target:
          "http://127.0.0.1:" +
          (loadEnv(mode, "../..", "API_").API_PORT || 4000),
        ws: true,
      },
    },
  },
}));
