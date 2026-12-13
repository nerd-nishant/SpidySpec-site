import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { IncomingMessage, ServerResponse } from 'node:http';

function detectOsLabel(): string {
  const plat = os.platform();
  if (plat === 'linux') return 'Linux / SteamOS';
  if (plat === 'win32') {
    const parts = os.release().split('.');
    const build = Number(parts[2] || '0');
    if (build >= 22000) return 'Windows 11';
    if (parts[0] === '10') return 'Windows 10';
    if (parts[0] === '6' && parts[1] === '3') return 'Windows 8.1';
    if (parts[0] === '6' && parts[1] === '1') return 'Windows 7';
    return 'Windows 10';
  }
  return 'Windows 10';
}

function readWindowsGpus(): Promise<string[]> {
  return new Promise((resolve) => {
    if (os.platform() !== 'win32') {
      resolve([]);
      return;
    }
    execFile(
      'powershell',
      ['-NoProfile', '-Command', '(Get-CimInstance Win32_VideoController | Select-Object -ExpandProperty Name)'],
      { timeout: 2500 },
      (err, stdout) => {
        if (err || !stdout) {
          resolve([]);
          return;
        }
        const names = stdout
          .split(/\r?\n/)
          .map((s) => s.trim())
          .filter(Boolean);
        resolve(names);
      }
    );
  });
}

function isLoopbackAddress(addr: string | undefined): boolean {
  if (!addr) return false;
  return addr === '127.0.0.1' || addr === '::1' || addr === '::ffff:127.0.0.1';
}

function localHardwareMiddleware(req: IncomingMessage, res: ServerResponse, next: () => void) {
  if (req.url?.split('?')[0] !== '/api/local-hardware') {
    next();
    return;
  }

  if (req.method !== 'GET') {
    res.statusCode = 405;
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.end(JSON.stringify({ error: 'Method not allowed' }));
    return;
  }

  if (!isLoopbackAddress(req.socket.remoteAddress)) {
    res.statusCode = 403;
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.end(JSON.stringify({ error: 'Local hardware inspection is restricted to localhost' }));
    return;
  }

  readWindowsGpus()
    .then((gpusRaw) => {
      const cpuRaw = (os.cpus()[0]?.model || '').replace(/\s+/g, ' ').trim();
      const threads = os.cpus().length || 4;
      const ramGB = Math.max(2, Math.round(os.totalmem() / 1024 ** 3));
      let freeStorageGB: number | null = null;
      try {
        const rootPath = path.parse(process.cwd()).root || '/';
        const stat = fs.statfsSync(rootPath);
        freeStorageGB = Math.max(1, Math.round((Number(stat.bavail) * Number(stat.bsize)) / 1024 ** 3));
      } catch {
        freeStorageGB = null;
      }

      res.statusCode = 200;
      res.setHeader('Content-Type', 'application/json');
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.end(
        JSON.stringify({
          cpuRaw,
          gpusRaw,
          threads,
          ramGB,
          freeStorageGB,
          os: detectOsLabel(),
        })
      );
    })
    .catch(() => {
      res.statusCode = 500;
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ error: 'Local hardware query failed' }));
    });
}

function localHardwarePlugin(): Plugin {
  return {
    name: 'local-hardware-inspector',
    configureServer(server) {
      server.middlewares.use(localHardwareMiddleware);
    },
    configurePreviewServer(server) {
      server.middlewares.use(localHardwareMiddleware);
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), localHardwarePlugin()],
  build: {
    target: 'es2022',
    sourcemap: false,
    rollupOptions: {
      output: {
        manualChunks: {
          'vendor-react': ['react', 'react-dom', 'react-router-dom'],
          'vendor-motion': ['motion'],
          'vendor-icons': ['lucide-react'],
        },
      },
    },
  },
});
