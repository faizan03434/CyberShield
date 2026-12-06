import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Proxy /api/* to the ASP.NET Core API during development so the browser
// never makes cross-origin requests and we avoid CORS config in dev.
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://localhost:5082',
        changeOrigin: true,
      },
    },
  },
});
