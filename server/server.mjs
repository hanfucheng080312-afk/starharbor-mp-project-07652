#!/usr/bin/env node
/**
 * StarHarbor Online (星港调度战) — Zero-Dependency HTTP Static Server + RFC 6455 WebSocket Entrypoint
 */

import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PROJECT_ID, PROTOCOL_VERSION } from '../shared/constants.mjs';
import { HarborLobby } from './room_lobby.mjs';
import { Rfc6455Server } from './ws_rfc6455.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
};

function resolveStaticPath(urlPath) {
  const clean = decodeURIComponent(String(urlPath || '/').split('?')[0]);
  if (clean === '/' || clean === '/index.html') {
    return path.join(REPO_ROOT, 'client', 'index.html');
  }
  const normalized = path.posix.normalize(clean);
  if (normalized.includes('..')) return null;

  let baseDir = null;
  let rel = null;
  if (normalized.startsWith('/shared/')) {
    baseDir = path.join(REPO_ROOT, 'shared');
    rel = normalized.slice('/shared/'.length);
  } else if (normalized.startsWith('/assets/')) {
    baseDir = path.join(REPO_ROOT, 'assets');
    rel = normalized.slice('/assets/'.length);
  } else {
    baseDir = path.join(REPO_ROOT, 'client');
    rel = normalized.replace(/^\/+/, '');
  }
  const full = path.resolve(baseDir, rel);
  if (!full.startsWith(baseDir)) return null;
  return full;
}

export function createStarHarborServer({
  host = '127.0.0.1',
  port = 8741,
  tickRate = 30,
  reconnectGraceMs = 15000,
  heartbeatMs = 20000,
} = {}) {
  const lobby = new HarborLobby({ tickRate, reconnectGraceMs });
  const wsServer = new Rfc6455Server({ heartbeatMs });
  wsServer.on('connection', (conn) => lobby.attachConnection(conn));

  const httpServer = http.createServer((req, res) => {
    const urlPath = (req.url || '/').split('?')[0];
    if (urlPath === '/healthz') {
      const body = JSON.stringify({
        ok: true,
        project_id: PROJECT_ID,
        protocol_version: PROTOCOL_VERSION,
        ...lobby.getStats(),
      });
      res.writeHead(200, {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
      });
      res.end(req.method === 'HEAD' ? '' : body);
      return;
    }

    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Method Not Allowed');
      return;
    }

    const filePath = resolveStaticPath(urlPath);
    if (!filePath || !fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not Found');
      return;
    }

    const ext = path.extname(filePath).toLowerCase();
    const contentType = MIME_TYPES[ext] || 'application/octet-stream';
    const data = fs.readFileSync(filePath);
    res.writeHead(200, {
      'Content-Type': contentType,
      'Content-Length': data.length,
      'Cache-Control': 'no-store',
    });
    res.end(req.method === 'HEAD' ? '' : data);
  });

  const openSockets = new Set();
  httpServer.on('connection', (sock) => {
    openSockets.add(sock);
    sock.on('close', () => openSockets.delete(sock));
  });

  httpServer.on('upgrade', (req, socket, head) => {
    const urlPath = (req.url || '/').split('?')[0];
    if (urlPath !== '/ws') {
      socket.write('HTTP/1.1 404 Not Found\r\nConnection: close\r\n\r\n');
      socket.destroy();
      return;
    }
    wsServer.handleUpgrade(req, socket, head);
  });

  return {
    httpServer,
    wsServer,
    lobby,
    start() {
      return new Promise((resolve, reject) => {
        httpServer.once('error', reject);
        httpServer.listen(port, host, () => {
          httpServer.off('error', reject);
          const addr = httpServer.address();
          resolve({ host, port: addr.port });
        });
      });
    },
    stop() {
      return new Promise((resolve) => {
        wsServer.closeAll();
        lobby.dispose();
        for (const sock of openSockets) {
          if (!sock.destroyed) sock.destroy();
        }
        openSockets.clear();
        if (!httpServer.listening) {
          resolve();
          return;
        }
        httpServer.close(() => resolve());
        if (typeof httpServer.closeAllConnections === 'function') {
          httpServer.closeAllConnections();
        }
      });
    },
  };
}

function parseCliArgs(argv) {
  const opts = { host: '127.0.0.1', port: 8741, tickRate: 30, reconnectGraceMs: 15000 };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if ((arg === '--port' || arg === '-p') && argv[i + 1] != null) {
      opts.port = Number(argv[++i]);
    } else if (arg === '--host' && argv[i + 1] != null) {
      opts.host = argv[++i];
    } else if (arg === '--tick-rate' && argv[i + 1] != null) {
      opts.tickRate = Number(argv[++i]);
    } else if (arg === '--reconnect-grace-ms' && argv[i + 1] != null) {
      opts.reconnectGraceMs = Number(argv[++i]);
    }
  }
  return opts;
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  const opts = parseCliArgs(process.argv.slice(2));
  const srv = createStarHarborServer(opts);
  srv.start().then(({ host, port }) => {
    console.log(
      JSON.stringify({
        event: 'starharbor_listening',
        project_id: PROJECT_ID,
        protocol_version: PROTOCOL_VERSION,
        url: `http://${host}:${port}/`,
        ws: `ws://${host}:${port}/ws`,
        healthz: `http://${host}:${port}/healthz`,
      })
    );
  });
  for (const sig of ['SIGINT', 'SIGTERM']) {
    process.on(sig, () => srv.stop().then(() => process.exit(0)));
  }
}
