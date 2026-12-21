import assistant from "../api/assistant.js";
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { fetchUpstreamSchedule } from './proxyCore.mjs';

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
  '.txt': 'text/plain; charset=utf-8',
};

function sendCorsHeaders(res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, If-None-Match');
  res.setHeader('Access-Control-Expose-Headers', 'ETag, X-Schedule-Source');
}

const server = http.createServer(async (req, res) => {
  if (req.url?.split("?")[0] === "/api/assistant") return assistant(req, res);
  sendCorsHeaders(res);

  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  const reqUrl = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);

  if (reqUrl.pathname === '/api/health') {
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ ok: true, version: '1.5.0+7' }));
    return;
  }

  if (reqUrl.pathname === '/api/schedule') {
    const targetPath = reqUrl.searchParams.get('path') || '/';
    const etag = req.headers['if-none-match'] || reqUrl.searchParams.get('etag') || undefined;
    try {
      const upstream = await fetchUpstreamSchedule(targetPath, {
        etag: typeof etag === 'string' ? etag : undefined,
        timeoutMs: 6000,
      });
      if (upstream.etag) {
        res.setHeader('ETag', upstream.etag);
      }
      res.setHeader('X-Schedule-Source', 'upstream-live');
      if (upstream.status === 304) {
        res.writeHead(304);
        res.end();
        return;
      }
      res.writeHead(upstream.status || 200, {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'public, max-age=60',
      });
      res.end(upstream.body);
    } catch (err) {
      res.writeHead(502, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(
        JSON.stringify({
          error: 'UPSTREAM_UNREACHABLE',
          message: err instanceof Error ? err.message : String(err),
        }),
      );
    }
    return;
  }

  // Раздача статических файлов собранного PWA из dist/
  let relPath = decodeURIComponent(reqUrl.pathname);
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
    baseName === 'sw.js' ||
    baseName === 'index.html' ||
    baseName === 'manifest.webmanifest';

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
