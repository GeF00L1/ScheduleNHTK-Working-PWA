import https from 'node:https';
import http from 'node:http';
import { URL } from 'node:url';

const BASE_ORIGIN = 'https://xn--80aapkb3algkc.xn--j1afpl.xn--p1ai';
const ALLOWED_HOSTS = new Set([
  'xn--80aapkb3algkc.xn--j1afpl.xn--p1ai',
  'расписание.нхтк.рф',
]);

// Как и в оригинальном Android/iOS ScheduleClient, принимаем сертификаты НУЦ Минцифры / колледжа
const tlsAgent = new https.Agent({
  keepAlive: true,
  rejectUnauthorized: false,
});

export function resolveScheduleUrl(rawPath) {
  const clean = typeof rawPath === 'string' && rawPath.trim() ? rawPath.trim() : '/';
  const normalizedPath = clean.startsWith('/') ? clean : `/${clean}`;
  const target = new URL(normalizedPath, BASE_ORIGIN);
  if (!ALLOWED_HOSTS.has(target.hostname.toLowerCase())) {
    throw new Error('Disallowed target host');
  }
  target.hostname = 'xn--80aapkb3algkc.xn--j1afpl.xn--p1ai';
  target.protocol = 'https:';
  return target;
}

export function fetchUpstreamSchedule(rawPath, { etag, timeoutMs = 8000 } = {}) {
  return new Promise((resolve, reject) => {
    let currentUrl;
    try {
      currentUrl = resolveScheduleUrl(rawPath);
    } catch (err) {
      reject(err);
      return;
    }

    const follow = (urlObj, hopsLeft) => {
      const client = urlObj.protocol === 'https:' ? https : http;
      const headers = {
        'User-Agent': 'NHTK-SchedulePWA/1.5.0+7',
        Accept: 'text/html,application/xhtml+xml,*/*;q=0.8',
      };
      if (etag && hopsLeft === 5) {
        headers['If-None-Match'] = etag;
      }

      const req = client.request(
        urlObj,
        {
          method: 'GET',
          headers,
          agent: urlObj.protocol === 'https:' ? tlsAgent : undefined,
          timeout: timeoutMs,
        },
        (res) => {
          const code = res.statusCode || 0;
          if ([301, 302, 303, 307, 308].includes(code) && res.headers.location) {
            res.resume();
            if (hopsLeft <= 0) {
              reject(new Error('Too many redirects'));
              return;
            }
            const nextUrl = new URL(res.headers.location, urlObj);
            nextUrl.hostname = 'xn--80aapkb3algkc.xn--j1afpl.xn--p1ai';
            follow(nextUrl, hopsLeft - 1);
            return;
          }

          if (code === 304) {
            res.resume();
            resolve({
              status: 304,
              etag: res.headers.etag || etag || null,
              body: '',
            });
            return;
          }

          const chunks = [];
          res.on('data', (chunk) => chunks.push(chunk));
          res.on('end', () => {
            const body = Buffer.concat(chunks).toString('utf8');
            resolve({
              status: code,
              etag: res.headers.etag || null,
              body,
            });
          });
        },
      );

      req.on('timeout', () => {
        req.destroy(new Error('Upstream timeout'));
      });
      req.on('error', (err) => reject(err));
      req.end();
    };

    follow(currentUrl, 5);
  });
}
