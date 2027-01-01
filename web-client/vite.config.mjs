import { defineConfig } from "vite";
import { ember } from "@nullvoxpopuli/ember-vite";
import { scopedCSS } from "ember-scoped-css/vite";
import svgJar from "@svg-jar/plugin/vite";

// The API's routes need the original host, which the string form replaces
const api = { target: 'http://localhost:5001' };

export default defineConfig({
  plugins: [scopedCSS(), ember(), svgJar({ target: "ember" })],
  server: {
    port: 5002,
    allowedHosts: ['links.nvp.local', '.nvp.local'],
    // In production, the API serves this app
    proxy: { '/api': api, '/docs': api },
  },
});
