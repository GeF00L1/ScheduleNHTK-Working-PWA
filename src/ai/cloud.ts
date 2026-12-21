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
  const response = await fetch('/api/assistant', {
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
    throw new AiError(body?.error || 'Сервис временно недоступен.');
  }
  if (!response.body) throw new AiError('Ответ не получен.');
  const reader = response.body.getReader(),
    decoder = new TextDecoder();
  let buffer = '';
  try {
    while (true) {
      const { value, done } = await reader.read();
      buffer += decoder.decode(value, { stream: !done });
      const lines = buffer.split('\n');
      buffer = done ? '' : lines.pop()!;
      for (const line of lines) {
        if (!line.trim()) continue;
        const event = JSON.parse(line);
        if (event.error) throw new AiError(event.error);
        if (event.answer) {
          append(event.answer);
          return;
        }
        if (event.done) return;
        if (event.delta) append(event.delta);
      }
      if (done) throw new AiError('Ответ прерван. Повтори запрос.');
    }
  } finally {
    reader.releaseLock();
  }
}
