import { defineConfig } from "vite";
import { ember } from "@nullvoxpopuli/ember-vite";
import { scopedCSS } from "ember-scoped-css/vite";
import svgJar from "@svg-jar/plugin/vite";

const api = {
  target: 'http://localhost:5001',
  headers: { 'X-Forwarded-Host': 'api.nvp.local' },
};

export default defineConfig({
  plugins: [scopedCSS(), ember(), svgJar({ target: "ember" })],
  server: {
    port: 5002,
    allowedHosts: ['links.nvp.local', '.nvp.local'],
    // In production, functions/api/[[path]].js does this
    proxy: { '/api': api, '/docs': api },
  },
});
