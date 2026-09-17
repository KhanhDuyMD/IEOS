import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    host: '127.0.0.1',
    port: 5173,
    proxy: { '/api': 'http://127.0.0.1:3210' },
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          const module = id.replaceAll('\\', '/');
          if (!module.includes('/node_modules/')) return undefined;
          if (module.includes('/react-router')) return 'router';
          if (module.includes('/react-dom/') || module.includes('/react/')) return 'react';
          if (module.includes('/recharts/')) return 'charts';
          if (module.includes('/lucide-react/')) return 'icons';
          return undefined;
        },
      },
    },
  },
});
