/**
 * Веб-клиент сайта расписания колледжа (`расписание.нхтк.рф`).
 *
 * Архитектура устойчивой доставки в браузере:
 *  1. Серверный прокси `/api/schedule?path=...` (Node / Vercel / Cloudflare Pages) —
 *     обходит браузерные ограничения CORS и сертификаты НУЦ Минцифры, поддерживает ETag / 304.
 *  2. Прямой HTTPS-запрос к Punycode-домену `https://xn--80aapkb3algkc.xn--j1afpl.xn--p1ai`.
 *  3. Публичный CORS-ретранслятор для чисто статических хостингов (например, GitHub Pages).
 *  4. Локальные реальные снимки страниц колледжа (`./snapshots/*`), если внешняя сеть недоступна
 *     при первом холодном запуске без кеша.
 */

import { AppConstants } from './constants';
import { NetworkError, ServerError } from './errors';
import { normalizeUrlString } from './idna';

export type ScheduleDataSource = 'proxy' | 'direct' | 'cors-relay' | 'snapshot';

export interface ScheduleResponse {
  body?: string;
  etag?: string | null;
  notModified: boolean;
  source: ScheduleDataSource;
}

async function fetchWithTimeout(
  input: string,
  init: RequestInit & { timeoutMs?: number } = {},
): Promise<Response> {
  const { timeoutMs = 7000, ...rest } = init;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(input, { ...rest, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

function isRealScheduleHtml(text: string): boolean {
  if (!text || text.includes('<div id="root"></div>')) return false;
  return (
    text.includes('Расписание занятий') ||
    text.includes('колонки-группы') ||
    text.includes('table class="расписание"') ||
    text.includes("table class='расписание'") ||
    text.includes('Архив расписаний') ||
    text.includes('<h1')
  );
}

function resolveSnapshotAsset(normalizedPath: string): string | null {
  const decoded = (() => {
    try {
      return decodeURIComponent(normalizedPath);
    } catch {
      return normalizedPath;
    }
  })();

  if (decoded === '/' || decoded === '/index.html') {
    return './snapshots/index.html';
  }
  if (decoded === '/группы.html') {
    return './snapshots/gruppy.html';
  }
  if (decoded === '/18.12.131.html') {
    return './snapshots/group_18.12.131.html';
  }
  if (decoded === '/09.07.13п1.html') {
    return './snapshots/group_09.07.13p1.html';
  }
  if (decoded === '/.архив' || decoded === '/.архив/') {
    return './snapshots/archive_index.html';
  }
  if (decoded.startsWith('/.архив/') && decoded.endsWith('/18.12.131.html')) {
    return './snapshots/archive_week.html';
  }
  if (decoded.startsWith('/.архив/') && decoded.endsWith('/группы.html')) {
    return './snapshots/gruppy.html';
  }
  return null;
}

function normalizeSchedulePath(rawPath: string): string {
  const withSlash = rawPath.startsWith('/') ? rawPath : `/${rawPath}`;
  return withSlash
    .split('/')
    .map((seg) => {
      if (!seg) return '';
      try {
        return encodeURIComponent(decodeURIComponent(seg));
      } catch {
        return encodeURIComponent(seg);
      }
    })
    .join('/');
}

export class ScheduleClient {
  private readonly baseUrl: string;

  constructor(baseUrl: string = AppConstants.scheduleBaseUrl) {
    this.baseUrl = normalizeUrlString(baseUrl).replace(/\/+$/, '');
  }

  async get(
    rawPath: string,
    options: { etag?: string | null; allowSnapshotFallback?: boolean } = {},
  ): Promise<ScheduleResponse> {
    const normalizedPath = normalizeSchedulePath(rawPath);
    const targetUrl = `${this.baseUrl}${normalizedPath}`;
    const { etag, allowSnapshotFallback = true } = options;

    // 1. Однодоменный серверный прокси `/api/schedule`
    try {
      const proxyUrl = `./api/schedule?path=${encodeURIComponent(normalizedPath)}`;
      const headers: Record<string, string> = {};
      if (etag) headers['If-None-Match'] = etag;
      const res = await fetchWithTimeout(proxyUrl, {
        headers,
        timeoutMs: 5500,
      });
      if (res.status === 304 && res.headers.get('x-schedule-source') === 'upstream-live') {
        return { notModified: true, etag, source: 'proxy' };
      }
      if (res.ok && res.headers.get('x-schedule-source') === 'upstream-live') {
        const body = await res.text();
        if (isRealScheduleHtml(body)) {
          return {
            body,
            etag: res.headers.get('etag'),
            notModified: false,
            source: 'proxy',
          };
        }
      }
      if (res.status === 404 && res.headers.get('x-schedule-source') === 'upstream-live') {
        throw new ServerError('Страница расписания не найдена на сайте колледжа (404).');
      }
    } catch (err) {
      if (err instanceof ServerError) throw err;
      // Переходим к следующей стратегии доставки.
    }

    // 2. Прямой браузерный запрос к Punycode HTTPS-хосту
    try {
      const headers: Record<string, string> = {};
      if (etag) headers['If-None-Match'] = etag;
      const res = await fetchWithTimeout(targetUrl, {
        mode: 'cors',
        headers,
        timeoutMs: 5000,
      });
      if (res.status === 304) {
        return { notModified: true, etag, source: 'direct' };
      }
      if (res.status === 404) {
        throw new ServerError('Страница расписания не найдена (404).');
      }
      if (res.ok) {
        const body = await res.text();
        if (isRealScheduleHtml(body)) {
          return {
            body,
            etag: res.headers.get('etag'),
            notModified: false,
            source: 'direct',
          };
        }
      }
    } catch (err) {
      if (err instanceof ServerError) throw err;
    }

    // 3. Публичный CORS-ретранслятор (актуален для чисто статического хостинга вроде GitHub Pages)
    const relays = [
      `https://api.allorigins.win/raw?url=${encodeURIComponent(targetUrl)}`,
      `https://api.codetabs.com/v1/proxy?quest=${encodeURIComponent(targetUrl)}`,
    ];
    for (const relayUrl of relays) {
      try {
        const res = await fetchWithTimeout(relayUrl, { timeoutMs: 6500 });
        if (res.ok) {
          const body = await res.text();
          if (isRealScheduleHtml(body)) {
            return {
              body,
              etag: null,
              notModified: false,
              source: 'cors-relay',
            };
          }
        }
      } catch {
        // Пробуем следующий ретранслятор.
      }
    }

    // 4. Резервный снимок сохранённых реальных страниц колледжа (при первом офлайн-старте)
    if (allowSnapshotFallback) {
      const snapUrl = resolveSnapshotAsset(normalizedPath);
      if (snapUrl) {
        try {
          const res = await fetchWithTimeout(snapUrl, { timeoutMs: 3000 });
          if (res.ok) {
            const body = await res.text();
            if (isRealScheduleHtml(body)) {
              return {
                body,
                etag: `snapshot:${snapUrl}`,
                notModified: false,
                source: 'snapshot',
              };
            }
          }
        } catch {
          // Снимок недоступен.
        }
      }
    }

    throw new NetworkError(
      `Не удалось загрузить страницу расписания с ${AppConstants.scheduleDisplayHost}. Проверьте подключение к интернету.`,
    );
  }
}
