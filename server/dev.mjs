import assistant from '../api/assistant.js';
import http from 'node:http';
import { spawn } from 'node:child_process';
import schedule from '../api/schedule.js';

const API_PORT = 8787;

const apiServer = http.createServer(async (req, res) => {
  let reqUrl;
  try {
    reqUrl = new URL(req.url, 'http://127.0.0.1');
  } catch {
    res.writeHead(400).end();
    return;
  }
  if (reqUrl.pathname === '/api/assistant') return assistant(req, res);
  if (reqUrl.pathname === '/api/schedule') return schedule(req, res);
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
