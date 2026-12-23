import { allowed } from '../server/aiLimits.mjs';
import { scheduleResponse } from '../server/proxyCore.mjs';

export default async function handler(req, res) {
  res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  const refuse = status => {
    res.statusCode = status;
    res.setHeader('Cache-Control', 'no-store');
    res.end();
  };
  let path = '/';
  if (req.method === 'GET') {
    try {
      const params = new URL(req.url, 'http://localhost').searchParams;
      if (params.getAll('path').length > 1 || [...params.keys()].some(k => k !== 'path'))
        return refuse(400);
      path = params.get('path') || '/';
    } catch {
      return refuse(400);
    }
    try {
      if (!(await allowed(req, Date.now(), 'schedule'))) {
        res.setHeader('Retry-After', '60');
        return refuse(429);
      }
    } catch {
      return refuse(503);
    }
  }
  const result = await scheduleResponse(req.method, path, req.headers['if-none-match']);
  result.headers.forEach((value, key) => res.setHeader(key, value));
  res.statusCode = result.status;
  res.end(await result.text());
}
