/* Service Worker для PWA «Расписание НХТК» (v1.7.0+15) */
const SW_VERSION = '1.7.0+15';
const SHELL_CACHE = `nhtk-shell-teachers-${SW_VERSION}`;
const RUNTIME_CACHE = `nhtk-runtime-${SW_VERSION}`;
const DATA_CACHE = 'nhtk-schedule-data-1.5.0+7'; // Сохраняем данные при обновлении интерфейса.

const PRECACHE_URLS = [
  './',
  './map.html',
  './manifest.webmanifest',
  './fonts/Manrope.ttf',
  './icons/favicon.svg',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  './icons/apple-touch-icon.png',
  './snapshots/index.html',
  './snapshots/gruppy.html',
  './snapshots/group_18.12.131.html',
  './snapshots/group_09.07.13p1.html',
  './snapshots/archive_index.html',
  './snapshots/archive_week.html',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(SHELL_CACHE).then(async (cache) => {
      // Сохраняем также сборку Vite до первого запуска без сети.
      const index = await fetch('./index.html', { cache: 'reload' });
      if (!index.ok) throw new Error('Не удалось получить страницу приложения');
      const html = await index.clone().text();
      const assets = Array.from(
        html.matchAll(/(?:src|href)="(\.\/assets\/[^"]+\.(?:js|css))"/g),
        match => match[1],
      );
      await cache.addAll(assets);
      await cache.put('./index.html', index);
      await Promise.allSettled(
        PRECACHE_URLS.map((url) =>
          cache.add(new Request(url, { cache: 'reload' })),
        ),
      );
    }),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const valid = new Set([SHELL_CACHE, RUNTIME_CACHE, DATA_CACHE]);
      const names = await caches.keys();
      await Promise.all(
        names.filter(name => name.startsWith('nhtk-')).map((name) => (valid.has(name) ? Promise.resolve() : caches.delete(name))),
      );
      await self.clients.claim();
    })(),
  );
});

self.addEventListener('message', (event) => {
  if (!event.data) return;
  if (event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
  if (event.data.type === 'GET_SW_VERSION' && event.ports?.[0]) {
    event.ports[0].postMessage({ version: SW_VERSION });
  }
  if (event.data.type === 'SHOW_NOTIFICATION') {
    const { title, body, tag } = event.data.payload || {};
    if (title && self.registration?.showNotification) {
      event.waitUntil(
        self.registration.showNotification(title, {
          body: body || '',
          tag: tag || `nhtk-${Date.now()}`,
          icon: './icons/icon-192.png',
          badge: './icons/icon-192.png',
          renotify: false,
        }),
      );
    }
  }
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(
    (async () => {
      const allClients = await self.clients.matchAll({
        type: 'window',
        includeUncontrolled: true,
      });
      for (const client of allClients) {
        if ('focus' in client) {
          await client.focus();
          return;
        }
      }
      if (self.clients.openWindow) {
        await self.clients.openWindow('./');
      }
    })(),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);

  // Навигационные запросы (SPA): Network-First с мгновенным откатом к кешированному index.html
  if (url.origin === self.location.origin && url.pathname === new URL('./map.html', self.registration.scope).pathname) {
    event.respondWith((async () => {
      try {
        const response = await fetch(request);
        if (response.ok) {
          const cache = await caches.open(SHELL_CACHE);
          await cache.put('./map.html', response.clone());
        }
        return response;
      } catch {
        return (await caches.match('./map.html')) || new Response('Редактор ещё не загружен', { status: 503 });
      }
    })());
    return;
  }
  if (request.mode === 'navigate') {
    event.respondWith(
      (async () => {
        try {
          const fresh = await fetch(request);
          const cache = await caches.open(SHELL_CACHE);
          if (fresh.ok) await cache.put('./index.html', fresh.clone());
          return fresh;
        } catch (_) {
          const cached =
            (await caches.match('./index.html')) ||
            (await caches.match('./')) ||
            (await caches.match(request));
          if (cached) return cached;
          return new Response('Офлайн-режим', {
            status: 503,
            headers: { 'Content-Type': 'text/plain; charset=utf-8' },
          });
        }
      })(),
    );
    return;
  }

  // API прокси расписания и внешние HTML расписания: Network-First с сохранением в DATA_CACHE
  const isScheduleData =
    url.pathname.includes('/api/schedule') ||
    url.hostname.includes('xn--80aapkb3algkc.xn--j1afpl.xn--p1ai');
  if (isScheduleData) {
    event.respondWith(
      (async () => {
        const cache = await caches.open(DATA_CACHE);
        try {
          const response = await fetch(request);
          if (response.ok) {
            cache.put(request, response.clone());
          }
          return response;
        } catch (err) {
          const cached = await cache.match(request);
          if (cached) return cached;
          throw err;
        }
      })(),
    );
    return;
  }

  // Однодоменные статические ассеты (JS, CSS, шрифт Manrope, иконки, локальные снапшоты):
  // Cache-First + фоновое обновление Stale-While-Revalidate
  if (url.origin === self.location.origin) {
    event.respondWith(
      (async () => {
        const cached = await caches.match(request);
        const runtime = await caches.open(RUNTIME_CACHE);
        const networkPromise = fetch(request)
          .then((res) => {
            if (res && res.ok) {
              runtime.put(request, res.clone());
            }
            return res;
          })
          .catch(() => null);

        if (cached) {
          event.waitUntil(networkPromise);
          return cached;
        }
        const fresh = await networkPromise;
        if (fresh) return fresh;
        return new Response('', { status: 504 });
      })(),
    );
  }
});
