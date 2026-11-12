import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  resolve: { preserveSymlinks: true },
  build: { outDir: '../AsuVPApp.Server/wwwroot', emptyOutDir: true },
  server: { host: '127.0.0.1', port: 5173,
    proxy: { '/auth': { target: 'https://localhost:8444', secure: true }, '/bff': { target: 'https://localhost:8444', secure: true } }
  }
});
