import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { createTutorHandler } from './scripts/tutor-server.mjs';

const localTutor: Plugin = {
  name: 'local-tutor',
  configureServer(server) {
    const handleTutor = createTutorHandler();
    server.middlewares.use((request, response, next) => {
      if (!handleTutor(request, response)) next();
    });
  },
};

export default defineConfig({
  plugins: [localTutor, react()],
  base: './',
  server: { host: '127.0.0.1', port: 4173, strictPort: true },
  preview: { host: '127.0.0.1', port: 4173, strictPort: true },
  build: { assetsInlineLimit: 0 },
});
