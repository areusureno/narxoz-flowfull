// Локальный dev-сервер Narxoz Flow 4.0 (Node.js, 0 зависимостей)
// Делегирует /api/canvas-sync и /api/du-status напрямую в api/*.mjs (100% паритет с Vercel!)
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import canvasSyncHandler from './api/canvas-sync.mjs';
import duStatusHandler from './api/du-status.mjs';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 4173);

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.mp3': 'audio/mpeg',
};

function enhanceRes(res) {
  let code = 200;
  res.status = (s) => { code = s; return res; };
  res.json = (obj) => {
    res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify(obj));
  };
  return res;
}

function readBody(req) {
  return new Promise((resolve) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || '/', `http://localhost:${PORT}`);
  const pathname = decodeURIComponent(url.pathname);

  if (pathname === '/api/canvas-sync') {
    const raw = await readBody(req);
    try { req.body = raw ? JSON.parse(raw) : {}; } catch { req.body = {}; }
    return canvasSyncHandler(req, enhanceRes(res));
  }
  if (pathname === '/api/du-status') {
    return duStatusHandler(req, enhanceRes(res));
  }

  // Статические файлы PWA
  let rel = pathname === '/' ? '/index.html' : pathname;
  const fullPath = path.resolve(ROOT, `.${rel}`);
  if (!fullPath.startsWith(ROOT)) {
    res.writeHead(403);
    return res.end('Forbidden');
  }

  try {
    let target = fullPath;
    const st = await fs.stat(target);
    if (st.isDirectory()) target = path.join(target, 'index.html');
    const data = await fs.readFile(target);
    const ext = path.extname(target).toLowerCase();
    res.writeHead(200, {
      'Content-Type': MIME[ext] || 'application/octet-stream',
      'Cache-Control': 'no-store, no-cache, must-revalidate',
    });
    res.end(data);
  } catch {
    res.writeHead(404);
    res.end('Not Found');
  }
});

server.listen(PORT, () => {
  console.log(`Narxoz Flow 4.0 dev-server listening on http://localhost:${PORT}`);
});
