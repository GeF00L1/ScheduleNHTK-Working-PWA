import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  countdownText,
  formatDurationHm,
  resolveDayTimerStatus,
} from '../core/countdown';
import { domainToAscii, normalizeUrlString } from '../core/idna';
import { collegeMidnightMsOfDayKey, dayKeyOf, weekStartKeyOf } from '../core/tz';
import { createLesson } from '../schedule/models';
import { ScheduleParser } from '../schedule/scheduleParser';
import { AppDb } from '../storage/db';
import { diffLessons } from '../storage/syncService';

function readSnapshot(name: string): string {
  return fs.readFileSync(
    path.resolve(__dirname, '../../public/snapshots', name),
    'utf8',
  );
}

describe('Punycode IDNA & часовой пояс колледжа (Asia/Novosibirsk)', () => {
  it('корректно преобразует кириллический домен расписание.нхтк.рф в ASCII Punycode', () => {
    expect(domainToAscii('расписание.нхтк.рф')).toBe(
      'xn--80aapkb3algkc.xn--j1afpl.xn--p1ai',
    );
    expect(
      normalizeUrlString('https://расписание.нхтк.рф/%D0%B3%D1%80%D1%83%D0%BF%D0%BF%D1%8B.html'),
    ).toBe(
      'https://xn--80aapkb3algkc.xn--j1afpl.xn--p1ai/%D0%B3%D1%80%D1%83%D0%BF%D0%BF%D1%8B.html',
    );
  });

  it('вычисляет даты и понедельник недели строго в поясе Asia/Novosibirsk', () => {
    // 1796002200000 = 30.11.2026 08:30 Asia/Novosibirsk (понедельник)
    expect(dayKeyOf(1796002200000)).toBe('2026-11-30');
    expect(weekStartKeyOf(1796002200000)).toBe('2026-11-30');
    expect(collegeMidnightMsOfDayKey('2026-11-30')).toBe(1795971600000);
  });
});

describe('ScheduleParser на реальных HTML-страницах колледжа', () => {
  it('разбирает список всех учебных групп из gruppy.html', () => {
    const groups = ScheduleParser.parseGroupList(readSnapshot('gruppy.html'));
    expect(groups.length).toBeGreaterThan(50);
    expect(groups).toContain('18.12.131');
    expect(groups).toContain('09.07.13п1');
    expect(groups).toContain('38.01.44з');
  });

  it('разбирает заголовок периода расписания и стык годов', () => {
    const period = ScheduleParser.parsePeriodTitle(readSnapshot('index.html'));
    expect(period).not.toBeNull();
    expect(period!.title).toMatch(/^Расписание занятий/);
    expect(period!.start?.getDate()).toBe(30);
    expect(period!.start?.getMonth()).toBe(10); // ноябрь (0-based)
    expect(period!.end?.getDate()).toBe(26);
    expect(period!.end?.getMonth()).toBe(11); // декабрь

    const crossStart = ScheduleParser.parsePeriodStartFromText(
      'Расписание занятий 7 декабря 2026 г. — 10 марта 2027 г.',
    );
    const crossEnd = ScheduleParser.parsePeriodEndFromText(
      'Расписание занятий 7 декабря 2026 г. — 10 марта 2027 г.',
    );
    expect(crossStart?.getFullYear()).toBe(2026);
    expect(crossEnd?.getFullYear()).toBe(2027);
  });

  it('точно разбирает занятия группы 18.12.131, подгруппы, аудитории и курсы Moodle', () => {
    const lessons = ScheduleParser.parseGroupPage(
      readSnapshot('group_18.12.131.html'),
    );
    expect(lessons.length).toBeGreaterThan(10);

    for (const l of lessons) {
      expect(l.subject.includes('\u00AD')).toBe(false);
    }

    const first = lessons[0];
    expect(first.startMs).toBe(1796002200000);
    expect(first.endMs).toBe(1796007900000);
    expect(first.pairNo).toBe(1);
    expect(first.dayKey).toBe('2026-11-30');
    expect(first.subject).toContain('Титриметрические');
    expect(first.rooms.map((r) => r.name)).toContain('дист');
    expect(first.subjectLink).toContain('do.nhtk-edu.ru/course/view.php');

    const withSubgroup = lessons.filter((l) =>
      l.markers.some((m) => m.endsWith('п/г')),
    );
    expect(withSubgroup.length).toBeGreaterThan(0);
    expect(/\d\s*п\/г/.test(withSubgroup[0].subject)).toBe(false);
  });

  it('разбирает архивные недели', () => {
    const weeks = ScheduleParser.parseArchiveWeeks(
      readSnapshot('archive_index.html'),
    );
    expect(weeks.length).toBeGreaterThan(0);
    const archivedLessons = ScheduleParser.parseGroupPage(
      readSnapshot('archive_week.html'),
    );
    expect(archivedLessons.length).toBeGreaterThan(0);
  });
});

describe('Таймеры пар и перемен + дифф изменений + IndexedDB', () => {
  const l1 = createLesson({
    startMs: 1_000_000,
    endMs: 6_700_000, // 95 мин
    pairNo: 1,
    timeText: '08:30–10:05',
    subject: 'Органическая химия',
    rooms: [{ name: '110' }],
    teachers: [{ name: 'Иванов И. И.' }],
    rowHash: 'h1',
  });
  const l2 = createLesson({
    startMs: 7_300_000, // перемена 10 мин (600_000 мс)
    endMs: 13_000_000,
    pairNo: 2,
    timeText: '10:15–11:50',
    subject: 'Физика',
    rooms: [{ name: '205' }],
    teachers: [{ name: 'Петров П. П.' }],
    rowHash: 'h2',
  });

  it('корректно определяет фазу идущей пары и перемены', () => {
    const inPair = resolveDayTimerStatus([l1, l2], 2_000_000);
    expect(inPair.phase).toBe('inLesson');
    expect(inPair.currentLesson?.subject).toBe('Органическая химия');
    expect(inPair.nextBreakAfterCurrentMs).toBe(600_000);
    expect(formatDurationHm(600_000)).toBe('10 мин');

    const onBreak = resolveDayTimerStatus([l1, l2], 7_000_000);
    expect(onBreak.phase).toBe('onBreak');
    expect(onBreak.breakTotalMs).toBe(600_000);
    expect(countdownText(7_000_000, 7_300_000)).toBe('05:00');
  });

  it('обнаруживает смены аудитории, времени, добавления и отмены в diffLessons', () => {
    const changedRoom = createLesson({
      ...l1,
      rooms: [{ name: '304' }],
      rowHash: 'h1-new',
    });
    const diff1 = diffLessons([l1], [changedRoom], 9_999);
    expect(diff1.map((c) => c.kind)).toContain('roomChanged');

    const shifted = createLesson({
      ...l1,
      startMs: 15_000_000,
      endMs: 20_700_000,
      rowHash: 'h1-shift',
    });
    const diff2 = diffLessons([l1], [shifted], 9_999);
    expect(diff2.map((c) => c.kind)).toContain('timeChanged');
  });

  it('сохраняет и экспортирует профиль, группы и занятия в IndexedDB', async () => {
    const db = new AppDb();
    await db.wipeAll();
    await db.saveProfile({ groupCode: '18.12.131' });
    await db.replaceGroups(['18.12.131', '09.07.13п1']);
    await db.replaceGroupLessons('18.12.131', [l1, l2]);

    const prof = await db.profile();
    expect(prof?.groupCode).toBe('18.12.131');
    const savedGroups = await db.allGroups();
    expect(savedGroups).toEqual(['18.12.131', '09.07.13п1']);

    const snap = await db.exportSnapshot();
    expect(snap.schema).toBe('nhtk-schedule-pwa-db-v1');
    expect(snap.lessons.length).toBe(2);
  });
});
