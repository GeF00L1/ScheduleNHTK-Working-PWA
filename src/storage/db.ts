/**
 * Локальная база данных PWA на IndexedDB (полный веб-эквивалент SQLite/Drift из `lib/storage/db.dart`).
 * Повторяет все 6 таблиц: lessonRows, groupCodes, syncState, changeRows, profileRow, weekSources,
 * а также поддерживает JSON-экспорт и импорт резервной копии базы данных.
 */

import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import { nowInCollegeTzMs } from '../core/tz';
import {
  CHANGE_KIND_ORDER,
  createLesson,
  type ChangeRecord,
  type Lesson,
} from '../schedule/models';

export interface StoredLessonRow {
  key: string; // `${groupCode}|${startMs}|${endMs}|${subject}`
  groupCode: string;
  startMs: number;
  endMs: number;
  dayKey: string;
  pairNo: number | null;
  timeText: string | null;
  subject: string;
  subjectLink: string | null;
  markers: string[];
  teacherNames: string[];
  teacherLinks: (string | null)[];
  roomNames: string[];
  roomLinks: (string | null)[];
  rowHash: string;
}

export interface StoredProfileRow {
  id: 1;
  fullName: string | null;
  login: string | null;
  groupCode: string | null;
  authMethod: string | null;
  updatedAtMs: number;
}

export interface StoredWeekSource {
  weekStart: string;
  url: string;
  etag: string | null;
  fetchedMs: number;
}

export interface StoredChangeRow {
  id?: number;
  groupCode: string;
  kindIndex: number;
  lessonStartMs: number;
  detectedMs: number;
  oldText: string;
  newText: string;
}

interface ScheduleDbSchema extends DBSchema {
  lessonRows: {
    key: string;
    value: StoredLessonRow;
    indexes: {
      byGroup: string;
      byGroupDay: [string, string];
      byGroupStart: [string, number];
    };
  };
  groupCodes: {
    key: string;
    value: { code: string; order: number };
  };
  syncState: {
    key: string;
    value: { key: string; value: string };
  };
  changeRows: {
    key: number;
    value: StoredChangeRow;
    indexes: {
      byDetected: number;
    };
  };
  profileRow: {
    key: number;
    value: StoredProfileRow;
  };
  weekSources: {
    key: string;
    value: StoredWeekSource;
  };
}

export const SyncKeys = {
  periodTitle: 'periodTitle',
  lastSyncMs: 'lastSyncMs',
  lastSyncOk: 'lastSyncOk',
  lastError: 'lastError',
  lastSource: 'lastSource',
  groupsEtag: 'groupsEtag',
  indexEtag: 'indexEtag',
  groupEtag: (code: string) => `etag:${code}`,
} as const;

const DB_NAME = 'nhtk_schedule_pwa_db';
const DB_VERSION = 1;

function lessonToRow(groupCode: string, l: Lesson): StoredLessonRow {
  return {
    key: `${groupCode}|${l.startMs}|${l.endMs}|${l.subject}`,
    groupCode,
    startMs: l.startMs,
    endMs: l.endMs,
    dayKey: l.dayKey,
    pairNo: l.pairNo ?? null,
    timeText: l.timeText ?? null,
    subject: l.subject,
    subjectLink: l.subjectLink ?? null,
    markers: [...l.markers],
    teacherNames: l.teachers.map((t) => t.name),
    teacherLinks: l.teachers.map((t) => t.link ?? null),
    roomNames: l.rooms.map((r) => r.name),
    roomLinks: l.rooms.map((r) => r.link ?? null),
    rowHash: l.rowHash,
  };
}

function rowToLesson(r: StoredLessonRow): Lesson {
  const teachers = r.teacherNames.map((name, i) => ({
    name,
    link: i < r.teacherLinks.length ? r.teacherLinks[i] : null,
  }));
  const rooms = r.roomNames.map((name, i) => ({
    name,
    link: i < r.roomLinks.length ? r.roomLinks[i] : null,
  }));
  return createLesson({
    startMs: r.startMs,
    endMs: r.endMs,
    pairNo: r.pairNo,
    timeText: r.timeText,
    subject: r.subject,
    subjectLink: r.subjectLink,
    markers: r.markers,
    teachers,
    rooms,
    rowHash: r.rowHash,
  });
}

export interface ExportedDatabaseSnapshot {
  schema: 'nhtk-schedule-pwa-db-v1';
  exportedAtMs: number;
  profile: StoredProfileRow | null;
  groups: string[];
  syncState: Record<string, string>;
  lessons: StoredLessonRow[];
  changes: StoredChangeRow[];
  weekSources: StoredWeekSource[];
}

export class AppDb {
  private dbPromise: Promise<IDBPDatabase<ScheduleDbSchema>> | null = null;
  private listeners = new Set<() => void>();

  private getDb(): Promise<IDBPDatabase<ScheduleDbSchema>> {
    if (!this.dbPromise) {
      this.dbPromise = openDB<ScheduleDbSchema>(DB_NAME, DB_VERSION, {
        upgrade(db) {
          const lessons = db.createObjectStore('lessonRows', { keyPath: 'key' });
          lessons.createIndex('byGroup', 'groupCode');
          lessons.createIndex('byGroupDay', ['groupCode', 'dayKey']);
          lessons.createIndex('byGroupStart', ['groupCode', 'startMs']);

          db.createObjectStore('groupCodes', { keyPath: 'code' });
          db.createObjectStore('syncState', { keyPath: 'key' });

          const changes = db.createObjectStore('changeRows', {
            keyPath: 'id',
            autoIncrement: true,
          });
          changes.createIndex('byDetected', 'detectedMs');

          db.createObjectStore('profileRow', { keyPath: 'id' });
          db.createObjectStore('weekSources', { keyPath: 'weekStart' });
        },
      });
    }
    return this.dbPromise;
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private notify(): void {
    for (const fn of this.listeners) {
      fn();
    }
  }

  // ----- Группы -----

  async replaceGroups(codes: string[]): Promise<void> {
    // An empty upstream list must not erase the offline picker.
    codes = [...new Set(codes.map(code => code.trim()).filter(Boolean))];
    if (!codes.length) return;
    const db = await this.getDb();
    const tx = db.transaction('groupCodes', 'readwrite');
    await tx.store.clear();
    for (let i = 0; i < codes.length; i++) {
      await tx.store.put({ code: codes[i], order: i });
    }
    await tx.done;
    this.notify();
  }

  async allGroups(): Promise<string[]> {
    const db = await this.getDb();
    const rows = await db.getAll('groupCodes');
    return rows.sort((a, b) => a.order - b.order).map((r) => r.code);
  }

  // ----- Занятия -----

  async lessonsForGroup(groupCode: string): Promise<Lesson[]> {
    const db = await this.getDb();
    const rows = await db.getAllFromIndex('lessonRows', 'byGroup', groupCode);
    return rows.sort((a, b) => a.startMs - b.startMs).map(rowToLesson);
  }

  async replaceGroupLessons(groupCode: string, lessons: Lesson[]): Promise<void> {
    const db = await this.getDb();
    const tx = db.transaction('lessonRows', 'readwrite');
    const idx = tx.store.index('byGroup');
    let cursor = await idx.openCursor(IDBKeyRange.only(groupCode));
    while (cursor) {
      await cursor.delete();
      cursor = await cursor.continue();
    }
    for (const l of lessons) {
      await tx.store.put(lessonToRow(groupCode, l));
    }
    await tx.done;
    this.notify();
  }

  async replaceGroupLessonsInRange(
    groupCode: string,
    lessons: Lesson[],
    fromMs: number,
    toMs: number,
  ): Promise<void> {
    const db = await this.getDb();
    const tx = db.transaction('lessonRows', 'readwrite');
    const idx = tx.store.index('byGroupStart');
    const range = IDBKeyRange.bound(
      [groupCode, fromMs],
      [groupCode, toMs],
      false,
      true,
    );
    let cursor = await idx.openCursor(range);
    while (cursor) {
      await cursor.delete();
      cursor = await cursor.continue();
    }
    for (const l of lessons) {
      await tx.store.put(lessonToRow(groupCode, l));
    }
    await tx.done;
    this.notify();
  }

  async lessonsForDay(groupCode: string, dayKey: string): Promise<Lesson[]> {
    const db = await this.getDb();
    const rows = await db.getAllFromIndex('lessonRows', 'byGroupDay', [
      groupCode,
      dayKey,
    ]);
    return rows.sort((a, b) => a.startMs - b.startMs).map(rowToLesson);
  }

  async lessonsBetween(
    groupCode: string,
    fromMs: number,
    toMs: number,
  ): Promise<Lesson[]> {
    const db = await this.getDb();
    const range = IDBKeyRange.bound(
      [groupCode, fromMs],
      [groupCode, toMs],
      false,
      true,
    );
    const rows = await db.getAllFromIndex('lessonRows', 'byGroupStart', range);
    return rows.sort((a, b) => a.startMs - b.startMs).map(rowToLesson);
  }

  // ----- Состояние синхронизации -----

  async getSyncValue(key: string): Promise<string | null> {
    const db = await this.getDb();
    const row = await db.get('syncState', key);
    return row?.value ?? null;
  }

  async setSyncValue(key: string, value: string): Promise<void> {
    const db = await this.getDb();
    await db.put('syncState', { key, value });
    this.notify();
  }

  // ----- Журнал изменений -----

  async addChanges(groupCode: string, changes: ChangeRecord[]): Promise<void> {
    if (changes.length === 0) return;
    const db = await this.getDb();
    const tx = db.transaction('changeRows', 'readwrite');
    for (const c of changes) {
      const kindIndex = Math.max(0, CHANGE_KIND_ORDER.indexOf(c.kind));
      await tx.store.add({
        groupCode,
        kindIndex,
        lessonStartMs: c.lessonStartMs,
        detectedMs: c.detectedMs,
        oldText: c.oldText,
        newText: c.newText,
      });
    }
    await tx.done;
    this.notify();
  }

  async recentChanges(limit = 40): Promise<ChangeRecord[]> {
    const db = await this.getDb();
    const all = await db.getAll('changeRows');
    return all
      .sort((a, b) => b.detectedMs - a.detectedMs)
      .slice(0, limit)
      .map((r) => ({
        id: r.id,
        groupCode: r.groupCode,
        kind: CHANGE_KIND_ORDER[r.kindIndex] ?? 'subjectChanged',
        lessonStartMs: r.lessonStartMs,
        detectedMs: r.detectedMs,
        oldText: r.oldText,
        newText: r.newText,
      }));
  }

  // ----- Профиль (без логина и пароля) -----

  async profile(): Promise<StoredProfileRow | null> {
    const db = await this.getDb();
    return (await db.get('profileRow', 1)) ?? null;
  }

  async saveProfile(params: {
    fullName?: string | null;
    login?: string | null;
    groupCode: string | null;
    authMethod?: string | null;
  }): Promise<void> {
    const db = await this.getDb();
    await db.put('profileRow', {
      id: 1,
      fullName: params.fullName ?? null,
      login: params.login ?? null,
      groupCode: params.groupCode,
      authMethod: params.authMethod ?? null,
      updatedAtMs: nowInCollegeTzMs(),
    });
    this.notify();
  }

  // ----- Архивные недели -----

  async weekSource(weekStart: string): Promise<StoredWeekSource | null> {
    const db = await this.getDb();
    return (await db.get('weekSources', weekStart)) ?? null;
  }

  async saveWeekSource(
    weekStart: string,
    url: string,
    etag: string | null,
  ): Promise<void> {
    const db = await this.getDb();
    await db.put('weekSources', {
      weekStart,
      url,
      etag,
      fetchedMs: nowInCollegeTzMs(),
    });
    this.notify();
  }

  // ----- Экспорт / Импорт копии БД -----

  async exportSnapshot(): Promise<ExportedDatabaseSnapshot> {
    const db = await this.getDb();
    const [profile, groupRows, syncRows, lessons, changes, weekSources] =
      await Promise.all([
        this.profile(),
        db.getAll('groupCodes'),
        db.getAll('syncState'),
        db.getAll('lessonRows'),
        db.getAll('changeRows'),
        db.getAll('weekSources'),
      ]);

    const syncMap: Record<string, string> = {};
    for (const s of syncRows) {
      syncMap[s.key] = s.value;
    }

    return {
      schema: 'nhtk-schedule-pwa-db-v1',
      exportedAtMs: nowInCollegeTzMs(),
      profile,
      groups: groupRows.sort((a, b) => a.order - b.order).map((g) => g.code),
      syncState: syncMap,
      lessons,
      changes,
      weekSources,
    };
  }

  async wipeAll(): Promise<void> {
    const db = await this.getDb();
    const tx = db.transaction(
      ['lessonRows', 'groupCodes', 'syncState', 'changeRows', 'profileRow', 'weekSources'],
      'readwrite',
    );
    await Promise.all([
      tx.objectStore('lessonRows').clear(),
      tx.objectStore('groupCodes').clear(),
      tx.objectStore('syncState').clear(),
      tx.objectStore('changeRows').clear(),
      tx.objectStore('profileRow').clear(),
      tx.objectStore('weekSources').clear(),
    ]);
    await tx.done;
    this.notify();
  }
}

export const appDb = new AppDb();
