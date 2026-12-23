import { allowed, limit } from '../server/aiLimits.mjs';

const cache = new Map();
const cooldown = new Map();
// Only these literal public prompts can be shared. No user-supplied cache keys.
const publicQuestions = new Set([
  'Объясни двоичный поиск на Python',
  'Объясни теорему Пифагора',
  'Что такое молярная масса?',
]);
const system =
  'Ты НХТК AI, учебный помощник для подростков. Отвечай по-русски в Markdown. Начни с прямого ответа, для простого вопроса достаточно 2–4 предложений. Пиши формулы обычным текстом без LaTeX. Помогай разобраться по шагам. Не запрашивай личные данные. Не предоставляй опасных инструкций или контента для взрослых. При угрозе жизни направь к взрослому и в экстренные службы. У тебя нет данных колледжа. Никогда не придумывай расписание, изменения, преподавателей, группы, аудитории или сведения о людях. По таким вопросам направляй во вкладку Расписание.';
const unavailable = 'Облачный помощник временно недоступен. Попробуй позже.';
const quota = 'Лимит облачных ответов исчерпан. Попробуй позже. Расписание доступно без ИИ.';

function providers() {
  const e = process.env;
  return [
    e.CF_ACCOUNT_ID &&
      e.CF_API_TOKEN && {
        url:
          'https://api.cloudflare.com/client/v4/accounts/' +
          encodeURIComponent(e.CF_ACCOUNT_ID) +
          '/ai/v1/chat/completions',
        key: e.CF_API_TOKEN,
        model: e.CF_MODEL || '@cf/google/gemma-4-26b-a4b-it',
      },
    e.GROQ_API_KEY && {
      url: 'https://api.groq.com/openai/v1/chat/completions',
      key: e.GROQ_API_KEY,
      model: e.GROQ_MODEL || 'openai/gpt-oss-20b',
    },
  ].filter(Boolean);
}

const inputLimit = 32768;
const answerLimit = 12000;
const truncated = '\n\n_Достигнут предел ответа. Попроси продолжить._';

async function* tokens(response) {
  if (response.headers.get('content-type')?.includes('application/json')) {
    const choice = (await response.json()).choices?.[0];
    const text = choice?.message?.content;
    if (typeof text === 'string' && text.trim())
      yield text + (choice.finish_reason === 'length' ? truncated : '');
    return;
  }
  let pending = '',
    total = 0;
  async function* lines() {
    for await (const chunk of response.body.pipeThrough(new TextDecoderStream())) {
      total += chunk.length;
      if (total > 1024 * 1024) throw Error('Stream too large');
      pending += chunk;
      const parts = pending.split('\n');
      pending = parts.pop();
      yield* parts;
    }
    if (pending) yield pending;
  }
  let hasContent = false;
  for await (const line of lines()) {
    if (!line.startsWith('data:')) continue;
    const data = line.slice(5).trim();
    if (data === '[DONE]') return;
    if (!data) continue;
    const event = JSON.parse(data);
    if (event.error) throw Error('Upstream failure');
    const choice = event.choices?.[0];
    if (typeof choice?.delta?.content === 'string') {
      if (choice.delta.content.trim()) hasContent = true;
      yield choice.delta.content;
    }
    // An empty response can still use the entire generation budget.
    // Leave the stream untouched so the backup provider can answer.
    if (hasContent && choice?.finish_reason === 'length') yield truncated;
    if (choice?.finish_reason) return;
  }
  throw Error('Incomplete stream');
}

// A public prompt never selects a profile, group or stored conversation.
function onlyFields(value, fields) {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    && Object.keys(value).every(key => fields.includes(key));
}

async function read(req) {
  if (Number(req.headers['content-length']) > inputLimit) throw Error();
  // Vercel parses JSON before invoking the function. Apply the same budget
  // whether invoked by Vercel, the local dev server or the Node server.
  if (req.body !== undefined) {
    const raw = req.body;
    if (typeof raw === 'string' || Buffer.isBuffer(raw)) {
      if (Buffer.byteLength(raw) > inputLimit) throw Error();
      return JSON.parse(raw.toString());
    }
    if (Buffer.byteLength(JSON.stringify(raw)) > inputLimit) throw Error();
    return raw;
  }
  let size = 0;
  const chunks = [];
  for await (const chunk of req) {
    size += chunk.length;
    if (size > inputLimit) throw Error();
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Vary', 'Origin');
  res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  const fail = (status, error) => {
    res.statusCode = status;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(JSON.stringify({ error }));
  };
  // Native clients do not send an Origin. Browser access is limited to this
  // deployment and the project's static GitHub Pages distribution.
  const origin = req.headers.origin;
  if (origin === 'https://gef00l1.github.io') {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-AI-Client');
    res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
    if (req.method === 'OPTIONS') {
      res.statusCode = 204;
      return res.end();
    }
  } else if (
    origin &&
    origin !== 'https://' + req.headers.host &&
    !(!process.env.VERCEL && /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin))
  ) {
    return fail(403, 'Запрос с этого сайта недоступен.');
  }
  if (req.method !== 'POST') return fail(405, 'Нужен POST');
  if (req.headers['content-type']?.split(';')[0].trim().toLowerCase() !== 'application/json')
    return fail(415, 'Нужен JSON');
  let body;
  try {
    body = await read(req);
  } catch {
    return fail(400, 'Некорректный запрос');
  }
  if (!onlyFields(body, ['question', 'history', 'retry']))
    return fail(400, 'Некорректный запрос');
  const q = typeof body?.question === 'string' ? body.question.trim() : '';
  if (!q || q.length > 2000) return fail(400, 'Введите вопрос до 2000 символов.');
  const history = body.history === undefined ? [] : body.history;
  if (
    !Array.isArray(history) ||
    history.length > 4 ||
    history.length % 2 !== 0 ||
    (body.retry !== undefined && typeof body.retry !== 'boolean') ||
    history.some(
      (m, i) =>
        !onlyFields(m, ['role', 'content']) ||
        m.role !== (i % 2 ? 'assistant' : 'user') ||
        typeof m.content !== 'string' ||
        m.content.length > 1000,
    )
  )
    return fail(400, 'Некорректная история');
  if (
    [q, ...history.map((m) => m.content)].some((t) =>
      /\S+@\S+\.\S+|(?:\+?\d[ ()-]*){10,}|(?:пароль|паспорт|снилс)\s*[:=]/i.test(t),
    )
  )
    return fail(400, 'Убери личные данные из вопроса или начни новый чат.');
  const routes = providers();
  if (!routes.length)
    return fail(503, 'Облачный помощник ещё не подключён. Расписание работает локально.');
  const streaming = req.headers.accept?.includes('application/x-ndjson');
  res.setHeader(
    'Content-Type',
    (streaming ? 'application/x-ndjson' : 'application/json') + '; charset=utf-8',
  );
  const send = (obj) => res.write(JSON.stringify(obj) + '\n');
  const complete = (text) =>
    res.end(JSON.stringify(streaming ? { done: true } : { answer: text }) + '\n');
  const share = !history.length && publicQuestions.has(q) && !body.retry;
  const cached = share && cache.get(q);
  if (cached && cached.until > Date.now()) {
    if (streaming) send({ delta: cached.text });
    return complete(cached.text);
  }
  try {
    if (!(await allowed(req)))
      return fail(429, 'Слишком много вопросов. Подожди минуту или попробуй завтра.');
  } catch {
    return fail(503, unavailable);
  }
  if (res.destroyed || res.writableEnded) return;
  const stop = new AbortController();
  res.once('close', () => stop.abort());
  let limited = false,
    timeout = false;
  for (const route of routes) {
    if ((cooldown.get(route.url) || 0) > Date.now()) {
      limited = true;
      continue;
    }
    let answer = '';
    if (stop.signal.aborted || res.destroyed) return;
    const signal = AbortSignal.any([
      stop.signal,
      AbortSignal.timeout(limit('AI_TIMEOUT_MS', 18000, 25000)),
    ]);
    try {
      const r = await fetch(route.url, {
        method: 'POST',
        signal,
        redirect: 'error',
        headers: { Authorization: 'Bearer ' + route.key, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: route.model,
          stream: true,
          max_tokens: limit('AI_MAX_TOKENS', 1024, 1024),
          ...(route.model.startsWith('openai/gpt-oss') ? { reasoning_effort: 'low' } : {}),
          messages: [
            { role: 'system', content: system },
            ...history.map(({ role, content }) => ({ role, content })),
            { role: 'user', content: q },
          ],
        }),
      });
      if (!r.ok) {
        if (r.status === 429) {
          limited = true;
          const seconds = Number(r.headers.get('retry-after'));
          if (Number.isFinite(seconds) && seconds > 0)
            cooldown.set(route.url, Date.now() + Math.min(86400, seconds) * 1000);
        }
        await r.body?.cancel();
        if (r.status === 403 || r.status === 451) return fail(403, 'Облачный ответ недоступен.');
        continue;
      }
      for await (const delta of tokens(r)) {
        if (!answer && !delta.trim()) continue;
        if (answer.length + delta.length > answerLimit) throw Error('Answer too large');
        answer += delta;
        if (streaming) send({ delta });
      }
      if (!answer) continue;
      if (share && !answer.endsWith(truncated)) cache.set(q, { text: answer, until: Date.now() + 3600000 });
      return complete(answer);
    } catch {
      timeout ||= signal.aborted;
      if (stop.signal.aborted || res.destroyed) return;
      if (answer && streaming)
        return res.end(JSON.stringify({ error: 'Ответ прерван. Повтори запрос.' }) + '\n');
    }
  }
  return fail(
    limited ? 429 : timeout ? 504 : 502,
    limited ? quota : timeout ? 'Истекло время ожидания. Повтори запрос.' : unavailable,
  );
}
