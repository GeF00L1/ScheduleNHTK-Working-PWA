/**
 * Русские названия дней недели и месяцев.
 * Точный порт `lib/core/ru_dates.dart`.
 */

export const ruWeekdaysFull = [
  'Понедельник',
  'Вторник',
  'Среда',
  'Четверг',
  'Пятница',
  'Суббота',
  'Воскресенье',
] as const;

export const ruMonthsGenitive = [
  'января',
  'февраля',
  'марта',
  'апреля',
  'мая',
  'июня',
  'июля',
  'августа',
  'сентября',
  'октября',
  'ноября',
  'декабря',
] as const;

/** Понедельник = 1 ... Воскресенье = 7. */
export function weekdayNameRu(weekday: number): string {
  return ruWeekdaysFull[Math.max(0, Math.min(6, weekday - 1))];
}

/** «30 ноября» */
export function dayMonthRu(day: number, month: number): string {
  return `${day} ${ruMonthsGenitive[Math.max(0, Math.min(11, month - 1))]}`;
}

/** «Вторник, 2 декабря» */
export function fullDateRu(weekday: number, day: number, month: number): string {
  return `${weekdayNameRu(weekday)}, ${dayMonthRu(day, month)}`;
}

/** Время в формате «08:30» */
export function hhmm(hour: number, minute: number): string {
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}

/** Ключ дня в формате yyyy-MM-dd */
export function makeDayKey(year: number, month: number, day: number): string {
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}
