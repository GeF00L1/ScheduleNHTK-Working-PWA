// Best-effort throttle per warm instance. Groq's free quota is shared.
const clients = new Map();

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  const fail = (status, error) => res.status(status).json({ error });
  if (req.method !== 'POST') return fail(405, 'Нужен POST');
  if (req.headers['content-type']?.split(';')[0] !== 'application/json')
    return fail(415, 'Нужен JSON');
  const question = req.body?.question;
  if (typeof question !== 'string' || !question.trim() || question.length > 600)
    return fail(400, 'Введите вопрос до 600 символов.');
  const key = process.env.GROQ_API_KEY;
  if (!key) return fail(503, 'Помощник ещё не подключён.');
  const now = Date.now();
  const ip = req.headers['x-real-ip'] || req.socket?.remoteAddress || 'unknown';
  for (const [id, entry] of clients) if (entry.until <= now) clients.delete(id);
  const limit = clients.get(ip) || { count: 0, until: now + 60000 };
  if (++limit.count > 3 || clients.size >= 2000)
    return fail(429, 'Слишком много запросов. Подождите минуту.');
  clients.set(ip, limit);
  try {
    const response = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(20000),
      body: JSON.stringify({
        model: 'openai/gpt-oss-20b',
        reasoning_effort: 'low',
        max_completion_tokens: 1024,
        messages: [
          { role: 'system', content: 'Ты учебный помощник НХТК. Объясняй учебные темы кратко и понятно на русском. У тебя нет доступа к расписанию, кабинетам и данным студентов. За актуальными сведениями направляй в раздел расписания. Не выдумывай данные колледжа.' },
          { role: 'user', content: question.trim() }
        ]
      })
    });
    if (response.status === 429) return fail(429, 'Лимит ИИ исчерпан. Попробуйте позже.');
    if (response.ok) {
      const answer = (await response.json()).choices?.[0]?.message?.content;
      if (typeof answer === 'string' && answer.trim()) return res.status(200).json({ answer });
    }
  } catch {
    // Never forward upstream errors or log student questions.
  }
  return fail(502, 'Помощник временно недоступен.');
}
