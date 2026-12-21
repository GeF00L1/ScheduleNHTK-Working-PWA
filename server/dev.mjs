import assistant from "../api/assistant.js";
import http from 'node:http';
import { spawn } from 'node:child_process';
import { fetchUpstreamSchedule } from './proxyCore.mjs';

const API_PORT = 8787;

const apiServer = http.createServer(async (req, res) => {
  if (req.url?.split("?")[0] === "/api/assistant") return assistant(req, res);
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, If-None-Match');
  res.setHeader('Access-Control-Expose-Headers', 'ETag, X-Schedule-Source');

  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  const reqUrl = new URL(req.url || '/', 'http://127.0.0.1');
  if (reqUrl.pathname === '/api/schedule') {
    const targetPath = reqUrl.searchParams.get('path') || '/';
    const etag = req.headers['if-none-match'] || undefined;
    try {
      const upstream = await fetchUpstreamSchedule(targetPath, {
        etag: typeof etag === 'string' ? etag : undefined,
        timeoutMs: 6000,
      });
      if (upstream.etag) res.setHeader('ETag', upstream.etag);
      res.setHeader('X-Schedule-Source', 'upstream-live');
      if (upstream.status === 304) {
        res.writeHead(304);
        res.end();
        return;
      }
      res.writeHead(upstream.status || 200, {
        'Content-Type': 'text/html; charset=utf-8',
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

  res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify({ ok: true }));
});

apiServer.listen(API_PORT, '127.0.0.1', () => {
  const vite = spawn('npx', ['vite', '--host', '0.0.0.0', '--port', '5173'], {
    stdio: 'inherit',
    shell: true,
  });
  vite.on('exit', (code) => {
    apiServer.close();
    process.exit(code ?? 0);
  });
});
