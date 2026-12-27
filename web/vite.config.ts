import preact from '@preact/preset-vite';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [preact()],
  /* Relative paths: the same build is served by the server and bundled inside the iPhone app. */
  base: './',
  /* The app compares itself with the server it talks to. */
  define: { __APP__: JSON.stringify(process.env.VERSION ?? '') },
  build: { target: 'safari16.4', assetsInlineLimit: 0 },
  server: { proxy: { '/api': 'http://127.0.0.1:8080', '/media': 'http://127.0.0.1:8080', '/icon/': 'http://127.0.0.1:8080' } },
});
