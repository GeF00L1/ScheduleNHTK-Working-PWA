// @vitest-environment node
import { afterEach, expect, it, vi } from 'vitest';
import assistant from '../api/assistant.js';
import schedule from '../api/schedule.js';

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

async function invoke(handler, method, body, url = '/', origin) {
  const headers = {};
  const res = {
    statusCode: 200,
    setHeader: (name, value) => { headers[name.toLowerCase()] = value; },
    end: (value) => { res.payload = value; },
  };
  await handler({
    url, method, body, socket: { remoteAddress: '127.0.0.1' },
    headers: { host: 'test.invalid', origin, 'content-type': 'application/json' },
  }, res);
  return { status: res.statusCode, headers, payload: res.payload };
}

it('does not expose mutation methods for public schedule data or a chat store', async () => {
  for (const method of ['POST', 'PATCH', 'PUT', 'DELETE'])
    expect((await invoke(schedule, method)).status).toBe(405);
  for (const method of ['PATCH', 'PUT', 'DELETE'])
    expect((await invoke(assistant, method)).status).toBe(405);
});

it('checks browser origin on the server before accepting an AI question', async () => {
  const r = await invoke(assistant, 'POST', { question: 'Физика' }, '/', 'https://other.invalid');
  expect(r.status).toBe(403);
  expect(r.headers['access-control-allow-origin']).toBeUndefined();
  expect(r.headers['cache-control']).toContain('no-store');
});

it('rejects object selectors and malformed messages before any provider call', async () => {
  const send = vi.fn();
  vi.stubGlobal('fetch', send);
  vi.stubEnv('GROQ_API_KEY', 'mock');
  for (const extra of [
    { userId: 'other' }, { chatId: 2 }, { history: null }, { question: 0 },
    { question: 'a'.repeat(2001) }, { retry: 'true' },
    { history: [{ role: 'user', content: 'a', id: 1 }, { role: 'assistant', content: 'b' }] },
  ]) expect((await invoke(assistant, 'POST', { question: 'Вопрос', ...extra })).status).toBe(400);
  for (const path of ['/?userId=1', '/?path=/&path=/'])
    expect((await invoke(schedule, 'GET', null, path)).status).toBe(400);
  expect(send).not.toHaveBeenCalled();
});

it('bounds public timetable reads independently of chat quotas', async () => {
  vi.stubEnv('SCHEDULE_IP_RPM', '1');
  vi.stubEnv('UPSTASH_REDIS_REST_URL', '');
  vi.stubEnv('UPSTASH_REDIS_REST_TOKEN', '');
  vi.spyOn(Date, 'now').mockReturnValue(130000);
  const send = vi.fn(async () => new Response('schedule'));
  vi.stubGlobal('fetch', send);
  try {
    expect((await invoke(schedule, 'GET')).status).toBe(200);
    const limited = await invoke(schedule, 'GET');
    expect(limited.status).toBe(429);
    expect(limited.headers['retry-after']).toBe('60');
    expect(send).toHaveBeenCalledTimes(1);
  } finally {
    vi.restoreAllMocks();
  }
});
