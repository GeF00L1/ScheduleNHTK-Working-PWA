export type Turn = { q: string; a: string; cloud?: boolean; error?: string };
export class AiError extends Error {}

export async function cloudAnswer(
  id: string,
  question: string,
  chat: Turn[],
  retry: boolean,
  signal: AbortSignal,
  append: (s: string) => void,
) {
  const history = chat
    .filter((t) => t.cloud && !t.error && t.a)
    .slice(-2)
    .flatMap((t) => [
      { role: 'user', content: t.q.slice(0, 1000) },
      { role: 'assistant', content: t.a.slice(0, 1000) },
    ]);
  const base = location.hostname === 'gef00l1.github.io' ? 'https://schedulenhtk.vercel.app' : '';
  const response = await fetch(base + '/api/assistant', {
    method: 'POST',
    signal,
    credentials: 'omit',
    redirect: 'error',
    referrerPolicy: 'no-referrer',
    headers: { 'Content-Type': 'application/json', Accept: 'application/x-ndjson', 'X-AI-Client': id },
    body: JSON.stringify({ question, history, retry }),
  });
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    throw new AiError(
      typeof body?.error === 'string' ? body.error.slice(0, 250) : 'Сервис временно недоступен.',
    );
  }
  if (!response.body) throw new AiError('Ответ не получен.');
  const reader = response.body.getReader(),
    decoder = new TextDecoder();
  let buffer = '',
    total = 0,
    received = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      total += value?.byteLength ?? 0;
      if (total > 512 * 1024) throw new AiError('Ответ слишком большой. Задай вопрос покороче.');
      buffer += decoder.decode(value, { stream: !done });
      const lines = buffer.split('\n');
      buffer = done ? '' : lines.pop()!;
      for (const line of lines) {
        if (!line.trim()) continue;
        const event = JSON.parse(line);
        if (typeof event.error === 'string') throw new AiError(event.error.slice(0, 250));
        const text = event.answer ?? event.delta;
        if (typeof text === 'string' && text.length) {
          received += text.length;
          if (received > 12000) throw new AiError('Ответ слишком большой. Задай вопрос покороче.');
          append(text);
        }
        if (event.done === true || event.answer !== undefined) {
          if (!received) throw new AiError('Получен пустой ответ. Повтори запрос.');
          return;
        }
      }
      if (done) throw new AiError('Ответ прерван. Повтори запрос.');
    }
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}
