/**
 * Парсер реальных страниц сайта расписания колледжа (`расписание.нхтк.рф`).
 * Точный порт `lib/schedule/schedule_parser.dart` на стандартном браузерном DOMParser.
 */

import { AppConstants } from '../core/constants';
import { normalizeUrlString } from '../core/idna';
import { ruMonthsGenitive } from '../core/ruDates';
import {
  createLesson,
  type Lesson,
  type PeriodInfo,
  type RoomRef,
  type TeacherRef,
} from './models';

/** Убирает мягкие переносы (U+00AD), неразрывные пробелы и нормализует пробелы. */
export function cleanText(raw: string | null | undefined): string {
  if (!raw) return '';
  return raw
    .replace(/\u00AD/g, '')
    .replace(/\u00A0/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Похоже ли слово на пометку («2 п/г», «к/п», «с/з» и т. п.). */
function isMarker(token: string): boolean {
  if (!token || token.length > 8) return false;
  const lower = token.toLowerCase();
  if (/^\d+\s*п\/г$/u.test(lower)) return true;
  if (/^[а-яё]{1,2}\/[а-яё]{1,3}$/u.test(lower)) return true;
  return false;
}

/** Детерминированный 20-символьный хеш строки занятия (аналог _hashRow в Dart). */
function hashRow(params: {
  startMs: number;
  endMs: number;
  pairNo: number | null;
  timeText: string | null;
  subject: string;
  markers: string[];
  teachers: string;
  rooms: string;
}): string {
  const src = `${params.startMs}|${params.endMs}|${params.pairNo ?? ''}|${params.timeText ?? ''}|${params.subject}|${params.markers.join(';')}|${params.teachers}|${params.rooms}`;
  let h1 = 0xdeadbeef ^ src.length;
  let h2 = 0x41c6ce57 ^ src.length;
  for (let i = 0; i < src.length; i++) {
    const ch = src.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 =
    Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^
    Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 =
    Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^
    Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  const hex =
    (h1 >>> 0).toString(16).padStart(8, '0') +
    (h2 >>> 0).toString(16).padStart(8, '0') +
    ((h1 ^ h2) >>> 0).toString(16).padStart(8, '0');
  return hex.slice(0, 20);
}

function absolutize(href: string | null | undefined): string | null {
  if (!href) return null;
  if (href.startsWith('http://') || href.startsWith('https://')) {
    return normalizeUrlString(href);
  }
  if (href.startsWith('/')) {
    return `${AppConstants.scheduleBaseUrl}${href}`;
  }
  return `${AppConstants.scheduleBaseUrl}/${href}`;
}

function extractRefs<T>(
  cell: Element,
  factory: (name: string, link: string | null) => T,
): T[] {
  const anchors = Array.from(cell.querySelectorAll('a'));
  const result: T[] = [];
  if (anchors.length === 0) {
    const text = cleanText(cell.textContent);
    if (text) result.push(factory(text, null));
    return result;
  }
  for (const a of anchors) {
    const name = cleanText(a.textContent);
    if (!name) continue;
    result.push(factory(name, absolutize(a.getAttribute('href'))));
  }
  return result;
}

function parseHtml(html: string): Document {
  const parser = new DOMParser();
  return parser.parseFromString(html, 'text/html');
}

function findScheduleTable(doc: Document): Element | null {
  for (const table of Array.from(doc.querySelectorAll('table'))) {
    if (table.classList.contains('расписание')) {
      return table;
    }
  }
  return null;
}

export class ScheduleParser {
  static cleanText = cleanText;

  /** Разбор страницы конкретной группы (например, `18.12.131.html`). */
  static parseGroupPage(html: string): Lesson[] {
    const doc = parseHtml(html);
    const table = findScheduleTable(doc);
    if (!table) return [];

    const lessons: Lesson[] = [];

    for (const tr of Array.from(table.querySelectorAll('tr'))) {
      const cls = tr.className || '';
      if (cls.includes('дата') && !cls.includes('занятие')) {
        continue;
      }
      if (!cls.includes('занятие')) continue;

      const dataVremya = tr.getAttribute('data-время');
      let startMs: number | null = null;
      let endMs: number | null = null;
      if (dataVremya) {
        const nums = Array.from(dataVremya.matchAll(/-?\d+/g)).map((m) =>
          Number(m[0]),
        );
        if (nums.length >= 2 && Number.isFinite(nums[0]) && Number.isFinite(nums[1])) {
          startMs = nums[0];
          endMs = nums[1];
        }
      }
      if (startMs === null || endMs === null) continue;

      const tds = Array.from(tr.querySelectorAll('td'));
      if (tds.length < 5) continue;

      // Пара № без подсказки времени
      let pairNo: number | null = null;
      const pairDiv = Array.from(tds[0].querySelectorAll('div')).find((el) =>
        el.classList.contains('пара'),
      );
      if (pairDiv) {
        const ownText = Array.from(pairDiv.childNodes)
          .filter((n) => n.nodeType === 3) // Node.TEXT_NODE
          .map((n) => n.textContent ?? '')
          .join('');
        const m = ownText.match(/(\d+)/) ?? cleanText(pairDiv.textContent).match(/(\d+)/);
        if (m) {
          const parsed = Number.parseInt(m[1], 10);
          if (Number.isFinite(parsed)) pairNo = parsed;
        }
      }

      // Время
      const timeSpan = Array.from(tds[1].querySelectorAll('span')).find((el) =>
        el.classList.contains('время-пары'),
      );
      const timeTextRaw = cleanText(timeSpan?.textContent);
      const timeText = timeTextRaw.length > 0 ? timeTextRaw : null;

      // Предмет + пометки подгрупп
      const subjCell = tds[2];
      const anchors = Array.from(subjCell.querySelectorAll('a'));
      const subjAnchor =
        anchors.find((a) => a.classList.contains('мудл')) ?? anchors[0] ?? null;

      const markers: string[] = [];
      for (const span of Array.from(subjCell.querySelectorAll('span'))) {
        if (!span.classList.contains('без-переносов')) continue;
        const token = cleanText(span.textContent);
        if (isMarker(token)) markers.push(token);
      }

      let subjectRaw: string;
      let subjectLink: string | null = null;
      if (subjAnchor) {
        subjectRaw = subjAnchor.textContent ?? '';
        subjectLink = subjAnchor.getAttribute('href');
      } else {
        subjectRaw = subjCell.textContent ?? '';
      }

      let subject = cleanText(subjectRaw);
      for (const mk of markers) {
        subject = subject.replace(mk, ' ');
      }
      subject = cleanText(subject);

      const teachers = extractRefs<TeacherRef>(tds[3], (name, link) => ({
        name,
        link,
      }));
      const rooms = extractRefs<RoomRef>(tds[4], (name, link) => ({
        name,
        link,
      }));

      lessons.push(
        createLesson({
          startMs,
          endMs,
          pairNo,
          timeText,
          subject,
          subjectLink,
          markers,
          teachers,
          rooms,
          rowHash: hashRow({
            startMs,
            endMs,
            pairNo,
            timeText,
            subject,
            markers,
            teachers: teachers.map((t) => t.name).join(','),
            rooms: rooms.map((r) => r.name).join(','),
          }),
        }),
      );
    }

    return lessons;
  }

  /** Список преподавателей со страницы `преподаватели.html`; только ссылки из HTML-источника. */
  static parseTeacherList(html: string): TeacherRef[] {
    const doc = parseHtml(html);
    const byUrl = new Map<string, TeacherRef>();
    for (const anchor of Array.from(doc.querySelectorAll('a[href]'))) {
      const name = cleanText(anchor.textContent);
      const href = anchor.getAttribute('href') ?? '';
      if (!name || !/\.html(?:#.*)?$/iu.test(href)) continue;
      const link = absolutize(href);
      if (!link) continue;
      const parsed = new URL(link);
      if (parsed.hostname !== new URL(AppConstants.scheduleBaseUrl).hostname) continue;
      byUrl.set(parsed.pathname, { name, link: parsed.href });
    }
    return [...byUrl.values()].sort((a, b) => a.name.localeCompare(b.name, 'ru'));
  }

  /** Разбирает преподавательскую страницу по заголовкам таблицы, не по фиксированным индексам. */
  static parseTeacherPage(html: string): Lesson[] {
    const doc = parseHtml(html);
    const table = findScheduleTable(doc);
    if (!table) return [];
    const headerRow = Array.from(table.querySelectorAll('tr')).find((row) =>
      row.classList.contains('заголовки'),
    );
    if (!headerRow) return [];
    const labels = Array.from(headerRow.querySelectorAll('th, td')).map((cell) =>
      cleanText(cell.textContent).toLocaleLowerCase('ru'),
    );
    const findColumn = (pattern: RegExp) => labels.findIndex((label) => pattern.test(label));
    const columns = {
      pair: Array.from(headerRow.querySelectorAll('th, td')).findIndex(
        (cell, i) => labels[i].includes('пара') || cell.querySelector('.пара-заголовок') !== null,
      ),
      time: findColumn(/время/u),
      group: findColumn(/групп/u),
      subject: findColumn(/предмет/u),
      room: findColumn(/ауд/u),
    };
    if (Object.values(columns).some((index) => index < 0)) return [];

    const lessons: Lesson[] = [];
    for (const row of Array.from(table.querySelectorAll('tr.занятие'))) {
      const cells = Array.from(row.querySelectorAll('td'));
      if (Math.max(...Object.values(columns)) >= cells.length) continue;
      const dataTime = row.getAttribute('data-время') ?? '';
      const epoch = Array.from(dataTime.matchAll(/-?\d+/g)).map((m) => Number(m[0]));
      if (epoch.length < 2 || !Number.isFinite(epoch[0]) || !Number.isFinite(epoch[1])) continue;

      const pairCell = cells[columns.pair];
      const pairDiv = Array.from(pairCell.querySelectorAll('div')).find((el) => el.classList.contains('пара'));
      const pairOwnText = pairDiv
        ? Array.from(pairDiv.childNodes).filter((node) => node.nodeType === 3).map((node) => node.textContent ?? '').join('')
        : cleanText(pairCell.textContent);
      const pairMatch = pairOwnText.match(/\d+/u) ?? cleanText(pairDiv?.textContent).match(/\d+/u);
      const pairNo = pairMatch ? Number.parseInt(pairMatch[0], 10) : null;
      const timeCell = cells[columns.time];
      const timeText = cleanText(timeCell.querySelector('span.время-пары')?.textContent ?? timeCell.textContent) || null;
      const subjectCell = cells[columns.subject];
      const subjectAnchor = Array.from(subjectCell.querySelectorAll('a')).find((a) => a.classList.contains('мудл')) ?? subjectCell.querySelector('a');
      const subject = cleanText(subjectAnchor?.textContent ?? subjectCell.textContent);
      const groupCell = cells[columns.group];
      const groupName = cleanText(groupCell.textContent);
      const rooms = extractRefs<RoomRef>(cells[columns.room], (name, link) => ({ name, link }));
      const markers: string[] = [];
      for (const span of Array.from(subjectCell.querySelectorAll('span.без-переносов'))) {
        const marker = cleanText(span.textContent);
        if (isMarker(marker)) markers.push(marker);
      }
      let normalizedSubject = subject;
      for (const marker of markers) normalizedSubject = normalizedSubject.replace(marker, ' ');
      normalizedSubject = cleanText(normalizedSubject);
      lessons.push(createLesson({
        startMs: epoch[0],
        endMs: epoch[1],
        pairNo: Number.isFinite(pairNo) ? pairNo : null,
        timeText,
        subject: normalizedSubject,
        subjectLink: subjectAnchor?.getAttribute('href'),
        groupName,
        markers,
        rooms,
        rowHash: hashRow({
          startMs: epoch[0], endMs: epoch[1], pairNo, timeText,
          subject: normalizedSubject, markers, teachers: '', rooms: rooms.map((room) => room.name).join(','),
        }),
      }));
    }
    return lessons;
  }

  /** Список групп со страницы `группы.html`. */
  static parseGroupList(html: string): string[] {
    const doc = parseHtml(html);
    const codes: string[] = [];
    const containerDivs = Array.from(doc.querySelectorAll('div')).filter((d) =>
      d.classList.contains('колонки-группы'),
    );

    const anchors: Element[] = [];
    for (const div of containerDivs) {
      anchors.push(...Array.from(div.querySelectorAll('p a')));
    }

    if (anchors.length > 0) {
      for (const a of anchors) {
        const code = cleanText(a.textContent);
        if (code) codes.push(code);
      }
    } else {
      const pattern = /^[^/]+\.html#/;
      for (const a of Array.from(doc.querySelectorAll('a'))) {
        const href = a.getAttribute('href') ?? '';
        const text = cleanText(a.textContent);
        if (pattern.test(href) && text) codes.push(text);
      }
    }
    return codes;
  }

  /** Заголовок периода с главной страницы, например «Расписание занятий 30 ноября — 26 декабря 2026 г.». */
  static parsePeriodTitle(html: string): PeriodInfo | null {
    const doc = parseHtml(html);
    for (const h1 of Array.from(doc.querySelectorAll('h1'))) {
      const text = cleanText(h1.textContent);
      if (text.startsWith('Расписание занятий')) {
        return {
          title: text,
          start: ScheduleParser.parsePeriodStartFromText(text),
          end: ScheduleParser.parsePeriodEndFromText(text),
        };
      }
    }
    return null;
  }

  private static monthIndex(name: string): number | null {
    const n = name.toLowerCase();
    for (let i = 0; i < ruMonthsGenitive.length; i++) {
      const full = ruMonthsGenitive[i];
      if (n.startsWith(full)) return i + 1;
      const prefix = full.slice(0, Math.min(3, full.length));
      if (n.startsWith(prefix)) return i + 1;
    }
    return null;
  }

  static parsePeriodStartFromText(title: string): Date | null {
    const mCross = title.match(
      /(\d{1,2})\s+([а-яё]+)\s+(\d{4})(?:\s*г\.?)?\s*[—–-]\s*(\d{1,2})\s+([а-яё]+)\s+(\d{4})/iu,
    );
    if (mCross) {
      const mo = ScheduleParser.monthIndex(mCross[2]);
      if (mo !== null) {
        return new Date(Number(mCross[3]), mo - 1, Number(mCross[1]));
      }
    }

    const m = title.match(
      /(\d{1,2})\s+([а-яё]+)\s*[—–-]\s*(\d{1,2})\s+([а-яё]+)\s+(\d{4})/iu,
    );
    if (m) {
      const mo = ScheduleParser.monthIndex(m[2]);
      if (mo !== null) {
        return new Date(Number(m[5]), mo - 1, Number(m[1]));
      }
    }

    const m2 = title.match(/(\d{1,2})\s*[—–-]\s*(\d{1,2})\s+([а-яё]+)\s+(\d{4})/iu);
    if (m2) {
      const mo = ScheduleParser.monthIndex(m2[3]);
      if (mo !== null) {
        return new Date(Number(m2[4]), mo - 1, Number(m2[1]));
      }
    }
    return null;
  }

  static parsePeriodEndFromText(title: string): Date | null {
    const mCross = title.match(
      /(\d{1,2})\s+([а-яё]+)\s+(\d{4})(?:\s*г\.?)?\s*[—–-]\s*(\d{1,2})\s+([а-яё]+)\s+(\d{4})/iu,
    );
    if (mCross) {
      const mo = ScheduleParser.monthIndex(mCross[5]);
      if (mo !== null) {
        return new Date(Number(mCross[6]), mo - 1, Number(mCross[4]));
      }
    }

    const m = title.match(
      /(\d{1,2})\s+([а-яё]+)\s*[—–-]\s*(\d{1,2})\s+([а-яё]+)\s+(\d{4})/iu,
    );
    if (m) {
      const mo = ScheduleParser.monthIndex(m[4]);
      if (mo !== null) {
        return new Date(Number(m[5]), mo - 1, Number(m[3]));
      }
    }

    const m2 = title.match(/(\d{1,2})\s*[—–-]\s*(\d{1,2})\s+([а-яё]+)\s+(\d{4})/iu);
    if (m2) {
      const mo = ScheduleParser.monthIndex(m2[3]);
      if (mo !== null) {
        return new Date(Number(m2[4]), mo - 1, Number(m2[2]));
      }
    }
    return null;
  }

  /** Ссылки на недельные архивы: «30.11.2026—06.12.2026» и т. п. */
  static parseArchiveWeeks(html: string): string[] {
    const doc = parseHtml(html);
    const weeks: string[] = [];
    const pattern = /(\d{2}\.\d{2}\.\d{4})[—–-](\d{2}\.\d{2}\.\d{4})/;
    for (const a of Array.from(doc.querySelectorAll('a'))) {
      const href = a.getAttribute('href') ?? '';
      const m = href.match(pattern);
      if (m) weeks.push(`${m[1]}—${m[2]}`);
    }
    return weeks;
  }
}
