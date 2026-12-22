import { collegeTime, dayKeyOf, dayKeyPlus, formatDateTimeCollege } from '../core/tz';
import { hhmm } from '../core/ruDates';
import type { Lesson, ChangeRecord } from '../schedule/models';
import rules from './rules.json';

const normalize = (s: string) => s.toLowerCase().replaceAll('ё', 'е').trim();
function clock(ms: number) {
  const { hour, minute } = collegeTime(ms);
  return hhmm(hour, minute);
}

// Only null permits cloud processing. Never use a model as a schedule fallback.
export async function localAnswer(
  question: string,
  group: string,
  groups: string[],
  lessons: (code: string) => Promise<Lesson[]>,
  changes: () => Promise<ChangeRecord[]>,
  now = Date.now(),
  teacherLookup?: (name: string) => Promise<[string, Lesson[]] | null>,
) {
  const q = normalize(question);
  const words = q.split(/[^а-яa-z0-9]+/);
  const has = (keys: string[]) => keys.some((w) => q.includes(normalize(w)));
  const end = has(rules.end);
  const scheduled = end || has(rules.schedule) || rules.words.some((w) => words.includes(w));
  const t = rules.templates;
  for (const item of rules.answers)
    if (item.keywords.some((k) => normalize(k) === q)) return item.answer;
  const names = q.split(/[^а-яa-z0-9.-]+/).map((word) => word.replace(/\.+$/, ''));
  const codes = [...new Set([group, ...groups])].filter(
    (code) =>
      code &&
      names.includes(normalize(code)) &&
      (!/^\d{3}$/.test(code) || q.includes('групп') || has(rules.compare)),
  );
  const pattern = /\b\d{2}\.\d{2}\.\d{1,2}[а-яa-z0-9-]*/g;
  if (
    [...q.matchAll(pattern)].some(
      (m) => !/^\d{2}\.\d{2}\.20\d{2}$/.test(m[0]) && !codes.some((c) => normalize(c) === m[0]),
    )
  )
    return t.unknown;
  const compare = has(rules.compare) && (codes.length || /групп|расписан/.test(q));
  if (compare && codes.length === 1 && codes[0] !== group) codes.unshift(group);
  if ((compare && codes.length !== 2) || codes.length > 2) return t.compare;
  if (has(rules.changes) && (scheduled || /^(что |изменен|замен)/.test(q))) {
    if (codes.some((c) => c !== group)) return 'Журнал изменений доступен только для выбранной группы.';
    const rows = (await changes()).filter((c) => c.groupCode === group);
    return rows.length
      ? 'Изменения · ' +
          group +
          '\n\n' +
          rows
            .slice(0, 8)
            .map((c) => formatDateTimeCollege(c.lessonStartMs) + ' · ' + c.oldText + ' → ' + c.newText)
            .join('\n\n')
      : t.changes;
  }
  if (!scheduled && !codes.length && !/^(где |кто вед|когда пара|\d{3}$)/.test(q)) return null;
  const today = dayKeyOf(now);
  const date = codes
    .reduce((s, g) => s.replaceAll(normalize(g), ''), q)
    .match(/\b(\d{1,2})\.(\d{1,2})(?:\.(\d{4}))?\b/);
  const day = date
    ? [date[3] || today.slice(0, 4), date[2].padStart(2, '0'), date[1].padStart(2, '0')].join('-')
    : dayKeyPlus(today, q.includes('послезавтра') ? 2 : has(rules.tomorrow) ? 1 : 0);
  const room = q.match(/(?:^|\s)(\d{3})(?:\s|[?!.]|$)/)?.[1];
  const subject = Object.values(rules.subjects).find(has);
  const teacher = q.match(/(?:преподавател[ья]|педагог|учитель|где)\s+([а-я-]{3,})/)?.[1];
  const search =
    !subject &&
    teacher &&
    ![
      'пара',
      'будет',
      'занятие',
      'аудитория',
      'кабинет',
      'сегодня',
      'завтра',
      'проходит',
      'ведет',
    ].includes(teacher);
  const next = has(rules.next);
  const current = has(rules.now) && !next;
  const directory =
    search && !codes.length && teacherLookup && !q.startsWith('где ')
      ? await teacherLookup(teacher)
      : null;
  const span =
    (search || room || next || subject) &&
    !current &&
    !end &&
    !date &&
    !has(rules.tomorrow) &&
    !q.includes('сегодня');
  const output = [t.source];
  for (const code of codes.length ? codes : [directory?.[0] ?? group]) {
    const rows = (directory?.[1] ?? (await lessons(code)))
      .filter(
        (l) =>
          (span ? l.dayKey >= today : l.dayKey === day) &&
          (!next || l.startMs > now) &&
          (!current || (l.startMs <= now && now < l.endMs)) &&
          (!subject || subject.some((key) => normalize(l.subject).includes(key))) &&
          (!room || l.roomsText.split(/[^0-9]+/).includes(room)) &&
          (directory ||
            !search ||
            normalize(l.teachersText).includes(teacher) ||
            normalize(l.subject).includes(teacher)),
      )
      .sort((a, b) => a.startMs - b.startMs);
    if (end && rows.length) {
      const finish = rows.reduce((last, row) => Math.max(last, row.endMs), 0);
      output.push(code + ' · ' + day, t.end + ' ' + clock(finish) + '.');
      continue;
    }
    const lines = rows
      .filter((row) => !next || row.startMs === rows[0].startMs)
      .slice(0, 10)
      .map((l) =>
        [
          span && l.dayKey,
          clock(l.startMs) + '–' + clock(l.endMs),
          l.subject,
          directory && l.groupName,
          l.roomsText && 'ауд. ' + l.roomsText,
          l.teachersText,
        ]
          .filter(Boolean)
          .join(' · '),
      );
    output.push(
      code + (span ? '' : ' · ' + day),
      lines.join('\n\n') || (current ? t.noCurrent : subject ? t.englishMissing : t.missing),
    );
  }
  return output.join('\n\n');
}
