import { defineConfig } from "vite";
import { ember } from "@nullvoxpopuli/ember-vite";
import { scopedCSS } from "ember-scoped-css/vite";
import svgJar from "@svg-jar/plugin/vite";

export default defineConfig({
  plugins: [scopedCSS(), ember(), svgJar({ target: "ember" })],
  server: {
    port: 5002,
    allowedHosts: ['app.nvp.local', '.nvp.local'],
  },
});
