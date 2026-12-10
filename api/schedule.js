// Vercel Serverless Function для обхода браузерного CORS и сертификатов НУЦ Минцифры
import { fetchUpstreamSchedule } from '../server/proxyCore.mjs';

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, If-None-Match');
  res.setHeader('Access-Control-Expose-Headers', 'ETag, X-Schedule-Source');

  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }

  const targetPath = (req.query && req.query.path) || '/';
  const etag = req.headers['if-none-match'] || undefined;

  try {
    const upstream = await fetchUpstreamSchedule(String(targetPath), {
      etag: typeof etag === 'string' ? etag : undefined,
      timeoutMs: 8000,
    });
    if (upstream.etag) res.setHeader('ETag', upstream.etag);
    res.setHeader('X-Schedule-Source', 'upstream-live');
    if (upstream.status === 304) {
      res.status(304).end();
      return;
    }
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 's-maxage=60, stale-while-revalidate=300');
    res.status(upstream.status || 200).send(upstream.body);
  } catch (err) {
    res.status(502).json({
      error: 'UPSTREAM_UNREACHABLE',
      message: err instanceof Error ? err.message : String(err),
    });
  }
}
