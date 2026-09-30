import path from 'path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import electron from 'vite-plugin-electron/simple';
import pkg from './package.json';

export default defineConfig({
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
  },
  plugins: [
    react(),
    electron({
      main: {
        entry: 'electron/main.ts',
        vite: {
          build: {
            outDir: 'dist-electron',
            rollupOptions: {
              external: ['ffmpeg-static'],
            },
          },
        },
      },
      preload: {
        input: path.join(__dirname, 'electron/preload.ts'),
        vite: {
          build: {
            outDir: 'dist-electron',
          },
        },
      },
    }),
  ],
  base: './',
  build: {
    outDir: 'dist',
    rollupOptions: {
      input: {
        index: path.resolve(__dirname, 'index.html'),
        dj: path.resolve(__dirname, 'dj.html'),
        video: path.resolve(__dirname, 'video.html'),
        production: path.resolve(__dirname, 'production.html'),
        broadcast: path.resolve(__dirname, 'broadcast.html'),
        digital: path.resolve(__dirname, 'digital.html'),
        producer: path.resolve(__dirname, 'producer.html'),
        moderator: path.resolve(__dirname, 'moderator.html'),
      },
    },
  },
});
