import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react(), {
    name: 'validate-production-api-url',
    apply: 'build',
    configResolved(config) {
      const value = config.env.VITE_API_URL;
      if (!value) return;
      const url = URL.canParse(value, 'https://store.example') && new URL(value, 'https://store.example');
      const relative = /^\/(?!\/)/.test(value);
      if (!url || value.includes('\\') || value !== value.trim() || url.username || url.password || url.search || url.hash ||
          (!relative && (!value.startsWith('https://') || /^(localhost|.*\.localhost|127\..*|\[::1\])$/.test(url.hostname)))) {
        throw new Error('VITE_API_URL must be a same-origin path or a public HTTPS API base for a production build');
      }
    },
  }],
  server: { port: 5173, proxy: { '/api/media': 'http://localhost:5000' } },
});
