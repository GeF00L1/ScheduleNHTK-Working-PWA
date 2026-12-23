import assistant from '../api/assistant.js';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import schedule from '../api/schedule.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DIST_DIR = path.resolve(__dirname, '../dist');
const HOST = process.env.HOST || '0.0.0.0';
const PORT = Number(process.env.PORT || 8080);

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.ttf': 'font/ttf',
  '.woff2': 'font/woff2',
  '.xml': 'application/xml; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
};

const server = http.createServer(async (req, res) => {
  let reqUrl;
  try {
    reqUrl = new URL(req.url, 'http://127.0.0.1');
  } catch {
    res.writeHead(400).end();
    return;
  }
  if (reqUrl.pathname === '/api/assistant') return assistant(req, res);
  if (reqUrl.pathname === '/api/schedule') return schedule(req, res);
  if (reqUrl.pathname === '/api/health') {
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ ok: true, version: '2.0.0+16' }));
    return;
  }
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('X-Frame-Options', 'DENY');
  // Раздача статических файлов собранного PWA из dist/
  let relPath;
  try {
    relPath = decodeURIComponent(reqUrl.pathname);
    if (relPath.includes('\0')) throw Error();
  } catch {
    res.writeHead(400).end();
    return;
  }
  if (relPath === '/') relPath = '/index.html';
  const safePath = path.normalize(relPath).replace(/^(\.\.(\/|\\|$))+/, '');
  let filePath = path.join(DIST_DIR, safePath);

  if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    // SPA fallback на index.html для клиентской маршрутизации
    filePath = path.join(DIST_DIR, 'index.html');
  }

  if (!fs.existsSync(filePath)) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Сборка dist/ не найдена. Выполните npm run build.');
    return;
  }

  const ext = path.extname(filePath).toLowerCase();
  const contentType = MIME_TYPES[ext] || 'application/octet-stream';
  const baseName = path.basename(filePath);
  const isNoCache =
    baseName === 'sw.js' || baseName === 'index.html' || baseName === 'manifest.webmanifest';

  res.writeHead(200, {
    'Content-Type': contentType,
    'Cache-Control': isNoCache
      ? 'no-cache'
      : safePath.startsWith('/assets/')
        ? 'public, max-age=31536000, immutable'
        : 'public, max-age=3600',
  });
  fs.createReadStream(filePath).pipe(res);
});

server.listen(PORT, HOST, () => {
  console.log(`Расписание НХТК PWA запущено: http://${HOST}:${PORT}`);
});
