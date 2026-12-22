import { it, expect, vi } from 'vitest';
import { localAnswer } from '../ai/local';
import { cloudAnswer } from '../ai/cloud';
import { collegeMidnightMs } from '../core/tz';
import { createLesson } from '../schedule/models';

it('uses the college timezone, local rooms, teachers, changes and group codes', async () => {
  const now = collegeMidnightMs(2026, 12, 22);
  const ask = (q: string) =>
    localAnswer(
      q,
      '09.07.15р',
      ['09.07.16р'],
      async (g) => [
        createLesson({
          startMs: now + 8 * 3600000,
          endMs: now + 10 * 3600000,
          subject: 'Алгоритмы ' + g,
          rowHash: 'x',
          rooms: [{ name: '305' }],
          teachers: [{ name: 'Иванов И.' }],
        }),
      ],
      async () => [],
      now,
    );
  expect(await ask('Какие пары сегодня?')).toContain('08:00');
  expect(await ask('Кабинет 305')).toContain('Иванов');
  expect(await ask('Преподаватель Иванов')).toContain('305');
  expect(await ask('Расписание на завтра')).toContain('нет подходящих');
  expect(await ask('Сравни группы 09.07.15р и 09.07.16р')).toContain('Алгоритмы 09.07.16р');
  expect(await ask('Что изменилось?')).toContain('журнале');
  expect(await ask('Объясни параметры функции')).toBeNull();
  expect(await ask('Привет')).toBeTruthy();
});
it('streams UTF-8 across chunks and keeps local messages off the server', async () => {
  const data = new TextEncoder().encode('{"delta":"пара"}\n{"done":true}\n');
  const mock = vi.fn(
    async (_url: string, _options: RequestInit) =>
      new Response(
        new ReadableStream({
          start(c) {
            c.enqueue(data.slice(0, 11));
            c.enqueue(data.slice(11));
            c.close();
          },
        }),
      ),
  );
  vi.stubGlobal('fetch', mock);
  try {
    const parts: string[] = [];
    await cloudAnswer(
      'a',
      'привет',
      [
        { q: 'расписание', a: 'Иванов' },
        { q: 'тест', a: 'ответ', cloud: true },
      ],
      false,
      new AbortController().signal,
      (s) => parts.push(s),
    );
    expect(parts).toEqual(['пара']);
    const body = String(mock.mock.calls[0][1].body);
    expect(body).not.toContain('Иванов');
    expect(body).toContain('ответ');
  } finally {
    vi.unstubAllGlobals();
  }
});

it('finds a teacher outside the selected group and respects explicit dates', async () => {
  const now = collegeMidnightMs(2026, 12, 21);
  const startMs = now + 32 * 3600000;
  const answer = await localAnswer(
    'Преподаватель Иванов 22.12.2026',
    '221',
    [],
    async () => [],
    async () => [],
    now,
    async () => [
      'Иванов И. И.',
      [
        createLesson({
          startMs,
          endMs: startMs + 3600000,
          subject: 'Алгоритмы',
          rowHash: 'y',
          groupName: '222',
        }),
      ],
    ],
  );
  expect(answer).toContain('Иванов И. И.');
  expect(answer).toContain('222');
  expect(answer).toContain('08:00');
});

it('answers every Figma shortcut offline, matching the actual subject and latest end time', async () => {
  const rules = (await import('../ai/rules.json')).default;
  const now = collegeMidnightMs(2026, 12, 22);
  const rows = ['Алгебра', 'Английский язык', 'Физика'].map((subject, i) =>
    createLesson({
      startMs: now + (8 + i * 2) * 3600000,
      endMs: now + (10 + i * 2) * 3600000,
      subject,
      rowHash: String(i),
      rooms: [{ name: String(301 + i) }],
    }),
  );
  const ask = (q: string) =>
    localAnswer(
      q,
      '09.07.15р',
      [],
      async () => rows,
      async () => [],
      now + 9 * 3600000,
    );
  for (const text of rules.quick) expect(await ask(text)).toBeTruthy();
  expect(await ask('Когда освобожусь?')).toContain('14:00');
  expect(await ask('Когда освобожусь завтра?')).toContain('нет подходящих');
  expect(await ask('Какая пара дальше?')).toContain('10:00');
  expect(await ask('Какая пара дальше?')).not.toContain('Алгебра');
  expect(await ask('Где проходит английский?')).toContain('302');
  expect(await ask('Где проходит английский?')).not.toContain('303');
  expect(await ask('Объясни английский алфавит')).toBeNull();
});

it('rejects an empty cloud completion instead of persisting a blank bubble', async () => {
  vi.stubGlobal('fetch', async () => new Response('{"done":true}\n'));
  try {
    await expect(
      cloudAnswer('a', 'тест', [], false, new AbortController().signal, vi.fn()),
    ).rejects.toThrow('пустой');
  } finally {
    vi.unstubAllGlobals();
  }
});
