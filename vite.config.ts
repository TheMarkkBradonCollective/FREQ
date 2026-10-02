import path from 'path';
import os from 'os';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

function freqWifiPlugin(): Plugin {
  return {
    name: 'freq-wifi-share',
    configureServer(server) {
      server.httpServer?.once('listening', () => {
        const address = server.httpServer?.address();
        const port = typeof address === 'object' && address ? address.port : 3000;
        const ips: string[] = [];
        for (const entries of Object.values(os.networkInterfaces())) {
          for (const entry of entries ?? []) {
            const family = entry.family as string | number;
            if ((family === 'IPv4' || family === 4) && !entry.internal) ips.push(entry.address);
          }
        }
        console.log('\n  FREQ on this WiFi — send one of these to people on the same network:');
        if (ips.length === 0) {
          console.log('  (no WiFi address found — connect to WiFi, then restart)');
        }
        for (const ip of ips) console.log(`  http://${ip}:${port}`);
        console.log('');
      });
    },
  };
}

export default defineConfig({
      envPrefix: ['VITE_', 'NEXT_PUBLIC_'],
      base: './',
      server: {
        port: 3000,
        host: '0.0.0.0',
        strictPort: false,
        proxy: {
          '/live.mp3': {
            target: 'http://127.0.0.1:8787',
            changeOrigin: true,
            timeout: 0,
            proxyTimeout: 0,
          },
          '/api': {
            target: 'http://127.0.0.1:8787',
            changeOrigin: true,
          },
        },
      },
        preview: {
        port: 4173,
        host: '0.0.0.0',
        strictPort: false,
        proxy: {
          '/live.mp3': {
            target: 'http://127.0.0.1:8787',
            changeOrigin: true,
            timeout: 0,
            proxyTimeout: 0,
          },
          '/api': {
            target: 'http://127.0.0.1:8787',
            changeOrigin: true,
          },
        },
      },
      plugins: [react(), tailwindcss(), freqWifiPlugin()],
      resolve: {
        alias: {
          '@': path.resolve(__dirname, '.'),
        }
      }
});
