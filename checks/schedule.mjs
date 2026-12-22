import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveScheduleUrl, scheduleResponse } from '../server/proxyCore.mjs';

test('Only timetable data may be returned by the HTTPS schedule adapter', async (t) => {
  const original = globalThis.fetch;
  t.after(() => {
    globalThis.fetch = original;
  });
  const base = resolveScheduleUrl('/');
  assert.equal(base.protocol, 'https:');
  assert.equal(resolveScheduleUrl('/группы.html').origin, base.origin);
  assert.throws(() => resolveScheduleUrl('https://other.invalid/example.html'));
  assert.throws(() => resolveScheduleUrl('http://' + base.hostname + '/'));
  assert.throws(() => resolveScheduleUrl('/script.js'));
  assert.equal((await scheduleResponse('POST', '/', '')).status, 405);
  const pages = [
    new Response('', { status: 301, headers: { location: encodeURI('/группы.html') } }),
    new Response('<html>Расписание</html>', { headers: { etag: '"week"' } }),
    new Response(null, { status: 304 }),
    new Response('', { status: 302, headers: { location: 'https://other.invalid/' } }),
    new Response('Too big', { headers: { 'content-length': '5200000' } }),
  ];
  let calls = 0;
  globalThis.fetch = async (url, init) => {
    assert.equal(url.origin, base.origin);
    assert.equal(init.redirect, 'manual');
    return pages[calls++];
  };
  const res = await scheduleResponse('GET', '/', '');
  assert.equal(await res.text(), '<html>Расписание</html>');
  assert.match(res.headers.get('content-type'), /^text\/plain/);
  assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(res.headers.get('etag'), '"week"');
  assert.equal((await scheduleResponse('GET', '/', '"week"')).status, 304);
  assert.equal((await scheduleResponse('GET', '/', '')).status, 502);
  assert.equal((await scheduleResponse('GET', '/', '')).status, 502);
  assert.equal(calls, 5);
});
