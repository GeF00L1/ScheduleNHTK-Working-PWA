// Cloudflare Pages Function: /api/schedule?path=...
const BASE_ORIGIN = 'https://xn--80aapkb3algkc.xn--j1afpl.xn--p1ai';

export async function onRequest(context) {
  const { request } = context;
  if (request.method === 'OPTIONS') {
    return new Response(null, {
      status: 204,
      headers: {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'GET, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type, If-None-Match',
      },
    });
  }

  const reqUrl = new URL(request.url);
  const rawPath = reqUrl.searchParams.get('path') || '/';
  const normalizedPath = rawPath.startsWith('/') ? rawPath : `/${rawPath}`;
  const target = new URL(normalizedPath, BASE_ORIGIN);
  target.hostname = 'xn--80aapkb3algkc.xn--j1afpl.xn--p1ai';

  const headers = new Headers({
    'User-Agent': 'NHTK-SchedulePWA/1.5.0+7',
    Accept: 'text/html,application/xhtml+xml,*/*;q=0.8',
  });
  const etag = request.headers.get('if-none-match');
  if (etag) headers.set('If-None-Match', etag);

  try {
    const upstream = await fetch(target.toString(), { headers });
    const outHeaders = new Headers({
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Expose-Headers': 'ETag, X-Schedule-Source',
      'X-Schedule-Source': 'upstream-live',
      'Content-Type': 'text/html; charset=utf-8',
    });
    const upEtag = upstream.headers.get('etag');
    if (upEtag) outHeaders.set('ETag', upEtag);
    if (upstream.status === 304) {
      return new Response(null, { status: 304, headers: outHeaders });
    }
    const text = await upstream.text();
    return new Response(text, { status: upstream.status, headers: outHeaders });
  } catch (err) {
    return new Response(
      JSON.stringify({
        error: 'UPSTREAM_UNREACHABLE',
        message: err instanceof Error ? err.message : String(err),
      }),
      {
        status: 502,
        headers: {
          'Access-Control-Allow-Origin': '*',
          'Content-Type': 'application/json; charset=utf-8',
        },
      },
    );
  }
}
