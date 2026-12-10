/**
 * Работа с часовым поясом колледжа (`Asia/Novosibirsk`, UTC+7).
 * Точный порт `lib/core/tz.dart`: все метки времени — абсолютные epoch ms,
 * а дни недели, даты и полночи вычисляются строго в поясе колледжа,
 * независимо от локального часового пояса браузера пользователя.
 */

import { AppConstants } from './constants';
import { hhmm } from './ruDates';

export interface CollegeDateParts {
  year: number;
  month: number; // 1..12
  day: number; // 1..31
  hour: number; // 0..23
  minute: number; // 0..59
  second: number; // 0..59
  /** Понедельник = 1 ... Воскресенье = 7 (как DateTime.weekday в Dart). */
  weekday: number;
}

const dtf = new Intl.DateTimeFormat('en-CA', {
  timeZone: AppConstants.scheduleTimezone,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
});

/** Разложение epoch ms на компоненты даты и времени в поясе `Asia/Novosibirsk`. */
export function collegeTime(ms: number): CollegeDateParts {
  const parts = dtf.formatToParts(new Date(ms));
  let year = 1970;
  let month = 1;
  let day = 1;
  let hour = 0;
  let minute = 0;
  let second = 0;

  for (const p of parts) {
    switch (p.type) {
      case 'year':
        year = Number(p.value);
        break;
      case 'month':
        month = Number(p.value);
        break;
      case 'day':
        day = Number(p.value);
        break;
      case 'hour':
        hour = Number(p.value) % 24;
        break;
      case 'minute':
        minute = Number(p.value);
        break;
      case 'second':
        second = Number(p.value);
        break;
    }
  }

  // День недели для календарной даты (year, month, day): ВС=0 -> 7, ПН=1..СБ=6
  const utcDow = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
  const weekday = utcDow === 0 ? 7 : utcDow;

  return { year, month, day, hour, minute, second, weekday };
}

/** Текущий момент времени (epoch ms). */
export function nowInCollegeTzMs(): number {
  return Date.now();
}

/** Ключ дня в поясе колледжа: yyyy-MM-dd. */
export function dayKeyOf(ms: number): string {
  const t = collegeTime(ms);
  return `${t.year}-${String(t.month).padStart(2, '0')}-${String(t.day).padStart(2, '0')}`;
}

/** Полночь указанного дня в поясе колледжа (`Asia/Novosibirsk`), epoch ms. */
export function collegeMidnightMs(year: number, month: number, day: number): number {
  // Начальная оценка с учётом постоянного смещения Новосибирска UTC+7,
  // плюс точная поправка через Intl на случай исторических дат.
  const guess = Date.UTC(year, month - 1, day, 0, 0, 0) - 7 * 3600_000;
  const check = collegeTime(guess);
  if (
    check.year === year &&
    check.month === month &&
    check.day === day &&
    check.hour === 0 &&
    check.minute === 0
  ) {
    return guess;
  }
  const actualAsUtc = Date.UTC(
    check.year,
    check.month - 1,
    check.day,
    check.hour,
    check.minute,
    check.second,
  );
  const targetAsUtc = Date.UTC(year, month - 1, day, 0, 0, 0);
  return guess + (targetAsUtc - actualAsUtc);
}

/** Ключ дня yyyy-MM-dd → полночь этого дня в поясе колледжа (epoch ms). */
export function collegeMidnightMsOfDayKey(dayKey: string): number {
  const parts = dayKey.split('-');
  if (parts.length !== 3) return 0;
  const y = Number(parts[0]);
  const m = Number(parts[1]);
  const d = Number(parts[2]);
  if (!Number.isFinite(y) || !Number.isFinite(m) || !Number.isFinite(d)) return 0;
  return collegeMidnightMs(y, m, d);
}

/** Ключ дня yyyy-MM-dd → +N дней от этого дня (ключ yyyy-MM-dd). */
export function dayKeyPlus(dayKey: string, days: number): string {
  const parts = dayKey.split('-').map(Number);
  if (parts.length !== 3) return dayKey;
  const dt = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2] + days));
  const y = dt.getUTCFullYear();
  const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const d = String(dt.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/** Понедельник недели, содержащей момент ms (в поясе колледжа), как ключ yyyy-MM-dd. */
export function weekStartKeyOf(ms: number): string {
  const t = collegeTime(ms);
  const currentKey = `${t.year}-${String(t.month).padStart(2, '0')}-${String(t.day).padStart(2, '0')}`;
  return dayKeyPlus(currentKey, -(t.weekday - 1));
}

/** «02.12.2026» */
export function formatDateCollege(ms: number): string {
  const t = collegeTime(ms);
  return `${String(t.day).padStart(2, '0')}.${String(t.month).padStart(2, '0')}.${t.year}`;
}

/** «02.12.2026, 08:30» */
export function formatDateTimeCollege(ms: number): string {
  const t = collegeTime(ms);
  return `${formatDateCollege(ms)}, ${hhmm(t.hour, t.minute)}`;
}
