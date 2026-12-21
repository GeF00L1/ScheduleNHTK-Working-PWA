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
  'Ты НХТК AI, учебный помощник для подростков. Отвечай кратко по-русски в Markdown. Помогай разобраться по шагам. Не запрашивай личные данные. Не предоставляй опасных инструкций или контента для взрослых. При угрозе жизни направь к взрослому и в экстренные службы. У тебя нет данных колледжа. Никогда не придумывай расписание, изменения, преподавателей, группы, аудитории или сведения о людях. По таким вопросам направляй во вкладку Расписание.';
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

async function* tokens(response) {
  if (response.headers.get('content-type')?.includes('application/json')) {
    const text = (await response.json()).choices?.[0]?.message?.content;
    if (typeof text === 'string') yield text;
    return;
  }
  let pending = '',
    finished = false;
  for await (const chunk of response.body.pipeThrough(new TextDecoderStream())) {
    pending += chunk;
    const lines = pending.split('\n');
    pending = lines.pop();
    for (const line of lines) {
      if (!line.startsWith('data:')) continue;
      const data = line.slice(5).trim();
      if (data === '[DONE]') return;
      if (!data) continue;
      const choice = JSON.parse(data).choices?.[0];
      if (choice?.finish_reason === 'length') yield '\n\n_Достигнут предел ответа. Попроси продолжить._';
      if (choice?.finish_reason) finished = true;
      if (typeof choice?.delta?.content === 'string') yield choice.delta.content;
    }
  }
  if (!finished) throw Error('Incomplete stream');
}

async function read(req) {
  if (req.body !== undefined) return req.body;
  let body = '';
  req.setEncoding('utf8');
  for await (const part of req) {
    body += part;
    if (body.length > 12000) throw Error();
  }
  return JSON.parse(body);
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'private, no-store');
  const fail = (status, error) => {
    res.statusCode = status;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(JSON.stringify({ error }));
  };
  if (req.method !== 'POST') return fail(405, 'Нужен POST');
  if (req.headers['content-type']?.split(';')[0] !== 'application/json') return fail(415, 'Нужен JSON');
  let body;
  try {
    body = await read(req);
  } catch {
    return fail(400, 'Некорректный запрос');
  }
  const q = typeof body?.question === 'string' ? body.question.trim() : '';
  if (!q || q.length > 2000) return fail(400, 'Введите вопрос до 2000 символов.');
  const history = body.history ?? [];
  if (
    !Array.isArray(history) ||
    history.length > 4 ||
    history.some(
      (m) =>
        !['user', 'assistant'].includes(m?.role) ||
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
  const streaming = req.headers.accept === 'application/x-ndjson';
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
          max_tokens: limit('AI_MAX_TOKENS', 512, 1024),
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
          if (seconds > 0) cooldown.set(route.url, Date.now() + seconds * 1000);
        }
        await r.body?.cancel();
        if (r.status === 403 || r.status === 451) return fail(403, 'Облачный ответ недоступен.');
        continue;
      }
      for await (const delta of tokens(r)) {
        if (!answer && !delta.trim()) continue;
        answer += delta;
        if (streaming) send({ delta });
      }
      if (!answer) continue;
      if (share) cache.set(q, { text: answer, until: Date.now() + 3600000 });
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
