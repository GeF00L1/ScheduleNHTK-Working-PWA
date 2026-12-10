/**
 * Состояние занятия/перемены относительно текущего момента и таймеры в часах и минутах.
 * Точный порт `lib/core/countdown.dart`.
 */

import type { Lesson } from '../schedule/models';

export type LessonState = 'past' | 'current' | 'upcoming';

export function lessonState(nowMs: number, lesson: Lesson): LessonState {
  if (nowMs >= lesson.endMs) return 'past';
  if (nowMs >= lesson.startMs) return 'current';
  return 'upcoming';
}

/** Форматирует длительность `durationMs` в часах и минутах («1 ч 25 мин», «10 мин», «45 сек»). */
export function formatDurationHm(
  durationMs: number,
  options: { showSecondsUnderMinute?: boolean } = {},
): string {
  const { showSecondsUnderMinute = false } = options;
  if (durationMs <= 0) return 'меньше минуты';
  if (durationMs < 60_000) {
    if (showSecondsUnderMinute) {
      const sec = Math.max(1, Math.min(59, Math.trunc((durationMs + 999) / 1000)));
      return `${sec} сек`;
    }
    return 'меньше 1 мин';
  }

  const totalMinutes = Math.trunc(durationMs / 60_000);
  const seconds = Math.trunc((durationMs % 60_000) / 1000);
  const roundedMinutes =
    seconds > 0 ? totalMinutes + 1 : totalMinutes === 0 ? 1 : totalMinutes;

  if (roundedMinutes < 60) {
    return `${roundedMinutes} мин`;
  }

  const hours = Math.trunc(roundedMinutes / 60);
  const restMinutes = roundedMinutes % 60;
  if (hours < 24) {
    return restMinutes === 0 ? `${hours} ч` : `${hours} ч ${restMinutes} мин`;
  }

  const days = Math.trunc(hours / 24);
  const remHours = hours % 24;
  if (remHours === 0) {
    return days === 1 ? '1 день' : `${days} дн.`;
  }
  return `${days} дн. ${remHours} ч`;
}

/** Сколько часов и минут осталось от `nowMs` до `targetMs`. */
export function hoursMinutesLeft(
  nowMs: number,
  targetMs: number,
  options: { liveSeconds?: boolean } = {},
): string {
  const diff = targetMs - nowMs;
  if (diff <= 0) return 'уже сейчас';
  return formatDurationHm(diff, { showSecondsUnderMinute: options.liveSeconds });
}

/** «через 2 ч 5 мин», «через 45 мин», «уже началось» и т. п. */
export function timeUntilText(nowMs: number, startMs: number): string {
  const diff = startMs - nowMs;
  if (diff <= 0) return 'уже началось';
  if (diff < 60_000) return 'меньше минуты';
  return `через ${formatDurationHm(diff)}`;
}

/** Цифровой таймер `Ч:ММ:СС` или `ММ:СС`. */
export function countdownText(nowMs: number, targetMs: number): string {
  const diff = targetMs - nowMs;
  if (diff <= 0) return '00:00';
  const minutes = Math.trunc(diff / 60_000);
  const seconds = Math.floor((diff % 60_000) / 1000);
  if (minutes >= 60) {
    const h = Math.trunc(minutes / 60);
    const m = minutes % 60;
    return `${h}:${String(m).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
  }
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

export type DayTimerPhase =
  | 'inLesson'
  | 'onBreak'
  | 'beforeLessons'
  | 'afterLessons'
  | 'noLessons';

export interface DayTimerStatus {
  phase: DayTimerPhase;
  currentLesson?: Lesson;
  previousLesson?: Lesson;
  nextLesson?: Lesson;
  breakTotalMs: number | null;
  nextBreakAfterCurrentMs: number | null;
  /** Прогресс текущей пары или перемены от 0 до 1 (для плавной полосы прогресса). */
  progressRatio: number | null;
}

/** Вычисляет текущее состояние дня (пара / перемена / до начала / завершено). */
export function resolveDayTimerStatus(
  todayLessons: Lesson[],
  nowMs: number,
): DayTimerStatus {
  if (todayLessons.length === 0) {
    return {
      phase: 'noLessons',
      breakTotalMs: null,
      nextBreakAfterCurrentMs: null,
      progressRatio: null,
    };
  }

  const sorted = [...todayLessons].sort((a, b) => {
    const cmp = a.startMs - b.startMs;
    return cmp !== 0 ? cmp : a.endMs - b.endMs;
  });

  let current: Lesson | undefined;
  let lastEnded: Lesson | undefined;
  let nextUpcoming: Lesson | undefined;

  for (const l of sorted) {
    if (nowMs >= l.startMs && nowMs < l.endMs) {
      if (!current || l.endMs > current.endMs) {
        current = l;
      }
    } else if (l.endMs <= nowMs) {
      if (!lastEnded || l.endMs > lastEnded.endMs) {
        lastEnded = l;
      }
    } else if (l.startMs > nowMs) {
      if (!nextUpcoming || l.startMs < nextUpcoming.startMs) {
        nextUpcoming = l;
      }
    }
  }

  if (current) {
    let afterCurrent: Lesson | undefined;
    for (const l of sorted) {
      if (l.startMs >= current.endMs) {
        afterCurrent = l;
        break;
      }
    }
    const gap =
      afterCurrent && afterCurrent.startMs - current.endMs > 0
        ? afterCurrent.startMs - current.endMs
        : null;
    const dur = Math.max(1, current.endMs - current.startMs);
    const ratio = Math.max(0, Math.min(1, (nowMs - current.startMs) / dur));
    return {
      phase: 'inLesson',
      currentLesson: current,
      previousLesson: lastEnded,
      nextLesson: afterCurrent,
      breakTotalMs: null,
      nextBreakAfterCurrentMs: gap,
      progressRatio: ratio,
    };
  }

  if (lastEnded && nextUpcoming) {
    const breakTotal = nextUpcoming.startMs - lastEnded.endMs;
    const ratio =
      breakTotal > 0
        ? Math.max(0, Math.min(1, (nowMs - lastEnded.endMs) / breakTotal))
        : null;
    return {
      phase: 'onBreak',
      previousLesson: lastEnded,
      nextLesson: nextUpcoming,
      breakTotalMs: breakTotal,
      nextBreakAfterCurrentMs: null,
      progressRatio: ratio,
    };
  }

  if (nextUpcoming) {
    return {
      phase: 'beforeLessons',
      nextLesson: nextUpcoming,
      breakTotalMs: null,
      nextBreakAfterCurrentMs: null,
      progressRatio: null,
    };
  }

  return {
    phase: 'afterLessons',
    previousLesson: lastEnded,
    breakTotalMs: null,
    nextBreakAfterCurrentMs: null,
    progressRatio: null,
  };
}
