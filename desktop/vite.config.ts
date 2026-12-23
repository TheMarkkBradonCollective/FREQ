import path from 'path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import electron from 'vite-plugin-electron/simple';
import pkg from './package.json';

/** Electron's Chromium always supports woff2; drop duplicate legacy .woff files. */
function dropLegacyWoff() {
  return {
    name: 'freq-drop-legacy-woff',
    apply: 'build' as const,
    generateBundle(_options: unknown, bundle: Record<string, unknown>) {
      for (const name of Object.keys(bundle)) {
        if (/\.woff$/i.test(name)) delete bundle[name];
      }
    },
  };
}

export default defineConfig({
  envDir: path.resolve(__dirname, '..'),
  envPrefix: ['VITE_'],
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
  },
  plugins: [
    dropLegacyWoff(),
    react(),
    electron({
      main: {
        entry: 'electron/main.ts',
        vite: {
          build: {
            outDir: 'dist-electron',
            rollupOptions: {
              external: ['ffmpeg-static', 'electron-updater'],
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
      },
    },
  },
});
