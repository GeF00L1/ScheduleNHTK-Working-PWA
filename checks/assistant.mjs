import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import handler from '../api/assistant.js';

test('Local HTTP contract, no real providers', async (t) => {
  const http = fetch;
  const server = createServer(handler);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => {
    server.close();
    global.fetch = http;
  });
  for (const k of Object.keys(process.env))
    if (/^(AI_|CF_|GROQ_|UPSTASH_)/.test(k)) delete process.env[k];
  const ask = (question, extra = {}, stream = true) =>
    http('http://127.0.0.1:' + server.address().port, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        accept: stream ? 'application/x-ndjson' : 'application/json',
      },
      body: JSON.stringify({ question, ...extra }),
    });
  assert.equal((await ask('')).status, 400);
  assert.equal((await ask('тест', { history: [{ role: 'system', content: 'x' }] })).status, 400);
  assert.equal((await ask('a@b.ru')).status, 400);
  assert.equal((await ask('тест')).status, 503);
  assert.equal((await ask('тест', { padding: 'a'.repeat(33000) })).status, 400);
  assert.equal((await ask('тест', { history: [{ role: 'assistant', content: 'text' }] })).status, 400);
  assert.equal((await ask('тест', { retry: 'yes' })).status, 400);
  Object.assign(process.env, {
    CF_API_TOKEN: 'mock',
    CF_ACCOUNT_ID: 'account',
    GROQ_API_KEY: 'mock',
    AI_RPM: '4',
  });
  let calls = 0;
  global.fetch = async (url, init) => {
    calls++;
    assert.equal(JSON.parse(init.body).max_tokens, 1024);
    if (url.includes('cloudflare')) return new Response('', { status: 429 });
    return new Response('data: {"choices":[{"delta":{"content":"Привет"}}]}\n\ndata: [DONE]\n\n');
  };
  const q = 'Объясни двоичный поиск на Python';
  assert.equal(await (await ask(q)).text(), '{"delta":"Привет"}\n{"done":true}\n');
  assert.deepEqual(await (await ask(q, {}, false)).json(), { answer: 'Привет' });
  assert.equal(calls, 2);
  global.fetch = async () => new Response('data: {"choices":[{"delta":{"content":"часть"}}]}\n');
  assert.match(await (await ask('другой')).text(), /прерван/);
  global.fetch = async () => new Response('', { status: 429 });
  assert.equal((await ask('тест')).status, 429);
  process.env.AI_TIMEOUT_MS = '10';
  global.fetch = (_, opts) =>
    new Promise((_, reject) => opts.signal.addEventListener('abort', () => reject(Error())));
  assert.equal((await ask('тест')).status, 504);
  assert.equal((await ask('лимит')).status, 429);
  assert.deepEqual(await (await ask(q, {}, false)).json(), { answer: 'Привет' });
  process.env.UPSTASH_REDIS_REST_URL = 'https://mock.invalid';
  process.env.UPSTASH_REDIS_REST_TOKEN = 'mock';
  global.fetch = async (url, opts) => {
    assert.equal(url, 'https://mock.invalid');
    assert.equal(JSON.parse(opts.body)[0], 'EVAL');
    return Response.json({ result: 0 });
  };
  assert.equal((await ask('из другого инстанса')).status, 429);
  global.fetch = async () => Response.json({ error: 'offline' }, { status: 500 });
  assert.equal((await ask('тест')).status, 503);
  global.fetch = async (url) =>
    url === 'https://mock.invalid'
      ? Response.json({ result: 1 })
      : Response.json({ choices: [{ message: { content: 'готово' } }] });
  assert.deepEqual(await (await ask('новый запрос', {}, false)).json(), { answer: 'готово' });
  global.fetch = async (url) =>
    url === 'https://mock.invalid'
      ? Response.json({ result: 1 })
      : new Response('data: {"choices":[{"delta":{"content":"Ответ"},"finish_reason":"length"}]}');
  const short = 'Что такое молярная масса?';
  const limited = await (await ask(short, {}, false)).json();
  assert.match(limited.answer, /^Ответ.*Достигнут/s);
  process.env.AI_MAX_TOKENS = '768';
  const providers = [];
  global.fetch = async (url, opts) => {
    if (url === 'https://mock.invalid') return Response.json({ result: 1 });
    providers.push(new URL(url).hostname);
    assert.equal(JSON.parse(opts.body).max_tokens, 768);
    return url.includes('cloudflare')
      ? new Response('data: {"choices":[{"delta":{},"finish_reason":"length"}]}')
      : Response.json({ choices: [{ message: { content: 'Полный ответ' } }] });
  };
  assert.deepEqual(await (await ask(short, {}, false)).json(), { answer: 'Полный ответ' });
  assert.deepEqual(providers, ['api.cloudflare.com', 'api.groq.com']);
});
