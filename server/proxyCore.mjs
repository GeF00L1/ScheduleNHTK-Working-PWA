// Shared by Node, Vercel and Pages. Treat the upstream HTML as data only.
const origin = 'https://xn--80aapkb3algkc.xn--j1afpl.xn--p1ai';
const maxBytes = 4 * 1024 * 1024;

export function resolveScheduleUrl(path = '/', base = origin) {
  if (typeof path !== 'string' || path.length > 2048 || /[\\\u0000-\u001f]/.test(path))
    throw new TypeError('Invalid schedule path');
  const url = new URL(path, base);
  if (
    url.origin !== origin ||
    url.username ||
    url.password ||
    url.search ||
    !(
      url.pathname.endsWith('/') ||
      url.pathname.endsWith('.html') ||
      decodeURIComponent(url.pathname) === '/.архив'
    )
  )
    throw new TypeError('Invalid schedule URL');
  url.hash = '';
  return url;
}

export async function fetchUpstreamSchedule(path, { etag, timeoutMs = 8000 } = {}) {
  let url = resolveScheduleUrl(path);
  const signal = AbortSignal.timeout(timeoutMs);
  for (let hop = 0; hop <= 5; hop++) {
    const headers = { 'User-Agent': 'NHTK-SchedulePWA/2.0', Accept: 'text/html,application/xhtml+xml' };
    if (!hop && typeof etag === 'string' && etag.length <= 256 && !/[\r\n]/.test(etag))
      headers['If-None-Match'] = etag;
    const response = await fetch(url, { headers, signal, redirect: 'manual', credentials: 'omit' });
    const { status } = response;
    const next = response.headers.get('location');
    if ([301, 302, 303, 307, 308].includes(status) && next) {
      await response.body?.cancel();
      url = resolveScheduleUrl(next, url);
      continue;
    }
    const tag = response.headers.get('etag');
    if (status === 304) return { status, etag: tag || etag, body: '' };
    if (status === 404) {
      await response.body?.cancel();
      return { status, body: '' };
    }
    if (status !== 200 || !response.body || Number(response.headers.get('content-length')) > maxBytes) {
      await response.body?.cancel();
      throw Error('Invalid schedule response');
    }
    let body = '',
      bytes = 0;
    const decoder = new TextDecoder();
    for await (const chunk of response.body) {
      bytes += chunk.byteLength;
      if (bytes > maxBytes) throw Error('Schedule too large');
      body += decoder.decode(chunk, { stream: true });
    }
    return { status, etag: tag, body: body + decoder.decode() };
  }
  throw Error('Too many redirects');
}

export async function scheduleResponse(method, path, etag) {
  const headers = new Headers({
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, If-None-Match',
    'Access-Control-Expose-Headers': 'ETag, X-Schedule-Source',
    'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy': "default-src 'none'; sandbox; frame-ancestors 'none'",
    'Content-Type': 'text/plain; charset=utf-8',
  });
  if (method === 'OPTIONS') return new Response(null, { status: 204, headers });
  if (method !== 'GET') return new Response(null, { status: 405, headers });
  try {
    resolveScheduleUrl(path);
  } catch {
    return new Response(null, { status: 400, headers });
  }
  try {
    const result = await fetchUpstreamSchedule(path, { etag });
    if (result.etag) headers.set('ETag', result.etag);
    headers.set('X-Schedule-Source', 'upstream-live');
    if (result.status === 200)
      headers.set('Cache-Control', 'public, max-age=60, s-maxage=60, stale-while-revalidate=300');
    return new Response(result.status === 304 ? null : result.body, { status: result.status, headers });
  } catch {
    return new Response('UPSTREAM_UNREACHABLE', { status: 502, headers });
  }
}
