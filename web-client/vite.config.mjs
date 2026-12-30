import { defineConfig } from "vite";
import { ember } from "@nullvoxpopuli/ember-vite";
import { scopedCSS } from "ember-scoped-css/vite";
import svgJar from "@svg-jar/plugin/vite";

export default defineConfig({
  plugins: [scopedCSS(), ember(), svgJar({ target: "ember" })],
  server: {
    port: 5002,
    allowedHosts: ['links.nvp.local', '.nvp.local'],
    // In production, functions/docs/[[path]].js does this
    proxy: {
      '/docs': {
        target: 'http://localhost:5001',
        headers: { 'X-Forwarded-Host': 'api.nvp.local' },
      },
    },
  },
});
