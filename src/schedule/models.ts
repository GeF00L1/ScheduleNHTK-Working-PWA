/**
 * Доменные модели расписания.
 * Точный порт `lib/schedule/models.dart`.
 */

import { dayKeyOf } from '../core/tz';

export interface TeacherRef {
  name: string;
  link?: string | null;
}

export interface RoomRef {
  name: string;
  link?: string | null;
}

export interface Lesson {
  startMs: number;
  endMs: number;
  pairNo?: number | null;
  timeText?: string | null;
  subject: string;
  subjectLink?: string | null;
  groupName?: string | null;
  markers: string[];
  teachers: TeacherRef[];
  rooms: RoomRef[];
  rowHash: string;
  dayKey: string;
  teachersText: string;
  roomsText: string;
}

export function createLesson(init: {
  startMs: number;
  endMs: number;
  pairNo?: number | null;
  timeText?: string | null;
  subject: string;
  subjectLink?: string | null;
  groupName?: string | null;
  markers?: string[];
  teachers?: TeacherRef[];
  rooms?: RoomRef[];
  rowHash: string;
}): Lesson {
  const markers = init.markers ? [...init.markers] : [];
  const teachers = init.teachers ? [...init.teachers] : [];
  const rooms = init.rooms ? [...init.rooms] : [];
  return {
    startMs: init.startMs,
    endMs: init.endMs,
    pairNo: init.pairNo ?? null,
    timeText: init.timeText ?? null,
    subject: init.subject,
    subjectLink: init.subjectLink ?? null,
    groupName: init.groupName ?? null,
    markers,
    teachers,
    rooms,
    rowHash: init.rowHash,
    dayKey: dayKeyOf(init.startMs),
    teachersText: teachers.map((t) => t.name).join(', '),
    roomsText: rooms.map((r) => r.name).join(', '),
  };
}

export interface PeriodInfo {
  title: string;
  start?: Date | null;
  end?: Date | null;
}

export type ChangeKind =
  | 'roomChanged'
  | 'timeChanged'
  | 'subjectChanged'
  | 'teachersChanged'
  | 'added'
  | 'removed';

export const CHANGE_KIND_ORDER: readonly ChangeKind[] = [
  'roomChanged',
  'timeChanged',
  'subjectChanged',
  'teachersChanged',
  'added',
  'removed',
] as const;

export function changeKindTitle(kind: ChangeKind): string {
  switch (kind) {
    case 'roomChanged':
      return 'Изменена аудитория';
    case 'timeChanged':
      return 'Изменено время занятия';
    case 'subjectChanged':
      return 'Изменён предмет';
    case 'teachersChanged':
      return 'Изменён преподаватель';
    case 'added':
      return 'Добавлено занятие';
    case 'removed':
      return 'Занятие отменено (удалено с сайта)';
  }
}

export interface ChangeRecord {
  id?: number;
  groupCode?: string;
  kind: ChangeKind;
  lessonStartMs: number;
  detectedMs: number;
  oldText: string;
  newText: string;
}
