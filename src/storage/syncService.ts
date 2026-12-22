/**
 * Сервис синхронизации расписания с сайтом колледжа, вычисление изменений (diff)
 * и загрузка архивных недель.
 * Точный порт `lib/storage/sync_service.dart`.
 */

import { AppError, ParseError, mapException } from '../core/errors';
import { ScheduleClient, type ScheduleDataSource } from '../core/scheduleClient';
import {
  collegeMidnightMsOfDayKey,
  collegeTime,
  dayKeyPlus,
  nowInCollegeTzMs,
} from '../core/tz';
import type { ChangeRecord, Lesson } from '../schedule/models';
import { ScheduleParser } from '../schedule/scheduleParser';
import { AppDb, SyncKeys } from './db';

export interface SyncOutcome {
  ok: boolean;
  upToDate: boolean;
  changes: ChangeRecord[];
  periodTitle?: string | null;
  error?: string;
  source?: ScheduleDataSource;
}

export function describeLesson(l: Lesson): string {
  const parts: string[] = [];
  if (l.timeText) parts.push(l.timeText);
  if (l.roomsText) parts.push(`ауд. ${l.roomsText}`);
  if (l.teachersText) parts.push(l.teachersText);
  return `${l.subject}${parts.length === 0 ? '' : ` — ${parts.join(', ')}`}`;
}

/** Вычисляет список изменений между сохранённым и свежим расписанием группы. */
export function diffLessons(
  oldList: Lesson[],
  newList: Lesson[],
  nowMs: number,
): ChangeRecord[] {
  const changes: ChangeRecord[] = [];
  const keyOf = (l: Lesson) => `${l.startMs}|${l.endMs}`;
  const oldByKey = new Map<string, Lesson>();
  for (const l of oldList) {
    oldByKey.set(keyOf(l), l);
  }

  const matchedOld = new Set<Lesson>();
  const matchedNew = new Set<Lesson>();

  for (const l of newList) {
    const old = oldByKey.get(keyOf(l));
    if (!old) continue;
    matchedOld.add(old);
    matchedNew.add(l);
    if (old.rowHash === l.rowHash) continue;

    if (old.subject !== l.subject) {
      changes.push({
        kind: 'subjectChanged',
        lessonStartMs: l.startMs,
        detectedMs: nowMs,
        oldText: describeLesson(old),
        newText: describeLesson(l),
      });
    }
    if (old.roomsText !== l.roomsText) {
      changes.push({
        kind: 'roomChanged',
        lessonStartMs: l.startMs,
        detectedMs: nowMs,
        oldText: describeLesson(old),
        newText: describeLesson(l),
      });
    }
    if (old.teachersText !== l.teachersText) {
      changes.push({
        kind: 'teachersChanged',
        lessonStartMs: l.startMs,
        detectedMs: nowMs,
        oldText: describeLesson(old),
        newText: describeLesson(l),
      });
    }
  }

  const remainingOld = oldList.filter((l) => !matchedOld.has(l));
  const remainingNew = newList.filter((l) => !matchedNew.has(l));
  const usedNew = new Set<Lesson>();

  for (const old of remainingOld) {
    const best = remainingNew.find(
      (cand) => !usedNew.has(cand) && cand.subject === old.subject,
    );
    if (best) {
      usedNew.add(best);
      changes.push({
        kind: 'timeChanged',
        lessonStartMs: best.startMs,
        detectedMs: nowMs,
        oldText: describeLesson(old),
        newText: describeLesson(best),
      });
    } else {
      changes.push({
        kind: 'removed',
        lessonStartMs: old.startMs,
        detectedMs: nowMs,
        oldText: describeLesson(old),
        newText: '',
      });
    }
  }

  for (const cand of remainingNew) {
    if (usedNew.has(cand)) continue;
    changes.push({
      kind: 'added',
      lessonStartMs: cand.startMs,
      detectedMs: nowMs,
      oldText: '',
      newText: describeLesson(cand),
    });
  }

  return changes;
}

function archiveRangeForWeekStart(weekStartKey: string): {
  range: string;
  startMs: number;
  endMs: number;
} {
  const startMs = collegeMidnightMsOfDayKey(weekStartKey);
  const endMs = collegeMidnightMsOfDayKey(dayKeyPlus(weekStartKey, 7));
  const sunKey = dayKeyPlus(weekStartKey, 6);
  const sunMs = collegeMidnightMsOfDayKey(sunKey);
  const s = collegeTime(startMs);
  const e = collegeTime(sunMs);
  const two = (v: number) => String(v).padStart(2, '0');
  const range = `${two(s.day)}.${two(s.month)}.${s.year}—${two(e.day)}.${two(e.month)}.${e.year}`;
  return { range, startMs, endMs };
}

export class SyncService {
  private readonly db: AppDb;
  private readonly client: ScheduleClient;

  constructor(db: AppDb, client: ScheduleClient) {
    this.db = db;
    this.client = client;
  }

  async sync(options: { force?: boolean } = {}): Promise<SyncOutcome> {
    const { force = false } = options;
    try {
      // 1. Главная страница — период расписания
      const indexEtag = await this.db.getSyncValue(SyncKeys.indexEtag);
      const indexRes = await this.client.get('/', {
        etag: force ? null : indexEtag,
      });
      let periodTitle: string | null = null;
      if (!indexRes.notModified) {
        const period = ScheduleParser.parsePeriodTitle(indexRes.body ?? '');
        if (period) {
          periodTitle = period.title;
          await this.db.setSyncValue(SyncKeys.periodTitle, period.title);
        }
        if (indexRes.etag) {
          await this.db.setSyncValue(SyncKeys.indexEtag, indexRes.etag);
        }
      } else {
        periodTitle = await this.db.getSyncValue(SyncKeys.periodTitle);
      }

      // 2. Список групп
      await this.refreshGroups(force);

      // 3. Расписание выбранной группы
      const profile = await this.db.profile();
      const group = profile?.groupCode;
      if (!group) {
        await this.markSync(true, null, indexRes.source);
        return {
          ok: true,
          upToDate: false,
          changes: [],
          periodTitle,
          source: indexRes.source,
        };
      }

      const groupEtag = await this.db.getSyncValue(SyncKeys.groupEtag(group));
      const existingLessons = await this.db.lessonsForGroup(group);
      const groupRes = await this.client.get(
        `/${encodeURIComponent(group)}.html`,
        {
          etag: force ? null : groupEtag,
          // Если в базе уже есть реальные пары, не перезаписываем их локальным снапшотом при сбое сети
          allowSnapshotFallback: existingLessons.length === 0,
        },
      );

      let changes: ChangeRecord[] = [];
      if (!groupRes.notModified) {
        const fresh = ScheduleParser.parseGroupPage(groupRes.body ?? '');
        // A maintenance page can mention the word "расписание". Never
        // turn an unparsed page into bulk cancellations.
        if (!fresh.length) throw new ParseError();
        if (existingLessons.length > 0) {
          changes = diffLessons(existingLessons, fresh, nowInCollegeTzMs());
        }
        await this.db.replaceGroupLessons(group, fresh);
        if (changes.length > 0) {
          await this.db.addChanges(group, changes);
        }
        if (groupRes.etag) {
          await this.db.setSyncValue(SyncKeys.groupEtag(group), groupRes.etag);
        }
      }

      await this.markSync(true, null, groupRes.source);
      return {
        ok: true,
        upToDate: groupRes.notModified,
        changes,
        periodTitle,
        source: groupRes.source,
      };
    } catch (err) {
      const mapped = err instanceof AppError ? err : mapException(err);
      await this.markSync(false, mapped.userMessage);
      return {
        ok: false,
        upToDate: false,
        changes: [],
        error: mapped.userMessage,
      };
    }
  }

  async refreshGroups(force = false): Promise<string[]> {
    const groupsEtag = force
      ? null
      : await this.db.getSyncValue(SyncKeys.groupsEtag);
    const res = await this.client.get(
      `/${encodeURIComponent('группы.html')}`,
      { etag: groupsEtag },
    );
    if (res.notModified) {
      return this.db.allGroups();
    }
    if (res.source === 'snapshot') {
      const saved = await this.db.allGroups();
      if (saved.length) return saved;
    }
    const codes = ScheduleParser.parseGroupList(res.body ?? '');
    if (codes.length > 0) {
      const current = await this.db.allGroups();
      if (current.join('|') !== codes.join('|')) {
        await this.db.replaceGroups(codes);
      }
      if (res.etag) {
        await this.db.setSyncValue(SyncKeys.groupsEtag, res.etag);
      }
    }
    return codes;
  }

  private async markSync(
    ok: boolean,
    error: string | null,
    source?: ScheduleDataSource,
  ): Promise<void> {
    const now = nowInCollegeTzMs();
    await this.db.setSyncValue(SyncKeys.lastSyncMs, String(now));
    await this.db.setSyncValue(SyncKeys.lastSyncOk, ok ? '1' : '0');
    await this.db.setSyncValue(SyncKeys.lastError, error ?? '');
    if (source) {
      await this.db.setSyncValue(SyncKeys.lastSource, source);
    }
  }

  async archiveWeekExists(weekStartKey: string): Promise<boolean> {
    const existing = await this.db.weekSource(weekStartKey);
    if (existing) return true;
    const { range } = archiveRangeForWeekStart(weekStartKey);
    try {
      const res = await this.client.get(
        `/.${encodeURIComponent('архив')}/${encodeURIComponent(range)}/${encodeURIComponent('группы.html')}`,
      );
      return Boolean(res.body?.includes('<h1'));
    } catch {
      return false;
    }
  }

  async fetchArchiveWeek(params: {
    group: string;
    weekStartKey: string;
    force?: boolean;
  }): Promise<boolean> {
    const { group, weekStartKey, force = false } = params;
    const existing = await this.db.weekSource(weekStartKey);
    if (existing && !force) return true;

    const { range, startMs, endMs } = archiveRangeForWeekStart(weekStartKey);
    const path = `/.${encodeURIComponent('архив')}/${encodeURIComponent(range)}/${encodeURIComponent(group)}.html`;

    const res = await this.client.get(path, { etag: existing?.etag });
    if (res.notModified) return true;
    const lessons = ScheduleParser.parseGroupPage(res.body ?? '');
    if (!lessons.some((l) => l.startMs >= startMs && l.startMs < endMs)) return false;
    await this.db.replaceGroupLessonsInRange(group, lessons, startMs, endMs);
    await this.db.saveWeekSource(weekStartKey, path, res.etag ?? null);
    return true;
  }
}
