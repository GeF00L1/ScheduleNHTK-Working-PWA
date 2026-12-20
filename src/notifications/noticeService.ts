import { appDb } from '../storage/db';

export const ANNOUNCEMENT_SOURCE_URL =
  'https://raw.githubusercontent.com/GeF00L1/ScheduleNHTK-Working/main/notifications.json';
export const ANNOUNCEMENT_REFRESH_MS = 10 * 60_000;

const KEYS = {
  payload: 'announcements:payload:v1',
  etag: 'announcements:etag:v1',
  checkedAt: 'announcements:checkedAt:v1',
  dismissed: 'announcements:dismissed:v1',
} as const;

export interface Announcement {
  id: string;
  title: string;
  body: string;
  startsAt: string;
  expiresAt: string;
}

function isObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function parseUtc(value: unknown): number | null {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/.test(value)) {
    return null;
  }
  const time = Date.parse(value);
  return Number.isFinite(time) ? time : null;
}

export function validateAnnouncementsDocument(value: unknown): Announcement[] {
  if (!isObject(value) || value.schemaVersion !== 1 || !Array.isArray(value.announcements)) {
    throw new Error('Invalid announcements document');
  }
  if (Object.keys(value).some((key) => !['schemaVersion', 'announcements'].includes(key))) {
    throw new Error('Unexpected root field');
  }

  const ids = new Set<string>();
  return value.announcements.map((raw, index) => {
    if (!isObject(raw)) throw new Error(`Invalid announcement at index ${index}`);
    const allowed = ['id', 'title', 'body', 'startsAt', 'expiresAt'];
    if (Object.keys(raw).some((key) => !allowed.includes(key))) {
      throw new Error(`Unexpected announcement field at index ${index}`);
    }
    const { id, title, body, startsAt, expiresAt } = raw;
    if (typeof id !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/.test(id) || ids.has(id)) {
      throw new Error(`Invalid or duplicate announcement id at index ${index}`);
    }
    if (typeof title !== 'string' || !title.trim() || title.length > 120 || /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/u.test(title)) {
      throw new Error(`Invalid announcement title at index ${index}`);
    }
    if (typeof body !== 'string' || !body.trim() || body.length > 1000 || /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/u.test(body)) {
      throw new Error(`Invalid announcement body at index ${index}`);
    }
    const start = parseUtc(startsAt);
    const end = parseUtc(expiresAt);
    if (start === null || end === null || end <= start) {
      throw new Error(`Invalid announcement date range at index ${index}`);
    }
    ids.add(id);
    return { id, title: title.trim(), body: body.trim(), startsAt: startsAt as string, expiresAt: expiresAt as string };
  });
}

export class NoticeService {
  private inFlight: Promise<Announcement[]> | null = null;

  constructor(
    private readonly fetcher: typeof fetch = (input, init) => fetch(input, init),
    private readonly now: () => number = Date.now,
  ) {}

  async activeAnnouncements(force = false): Promise<Announcement[]> {
    if (this.inFlight) return this.inFlight;
    this.inFlight = this.load(force);
    try {
      return await this.inFlight;
    } finally {
      this.inFlight = null;
    }
  }

  private async load(force: boolean): Promise<Announcement[]> {
    const now = this.now();
    const [cachedRaw, etag, checkedAtRaw] = await Promise.all([
      appDb.getSyncValue(KEYS.payload),
      appDb.getSyncValue(KEYS.etag),
      appDb.getSyncValue(KEYS.checkedAt),
    ]);
    let cached: Announcement[] = [];
    try {
      if (cachedRaw) cached = validateAnnouncementsDocument(JSON.parse(cachedRaw));
    } catch {
      cached = [];
    }

    const checkedAt = Number(checkedAtRaw ?? 0);
    if (!force && now - checkedAt < ANNOUNCEMENT_REFRESH_MS) {
      return this.filterActive(cached, now);
    }

    try {
      const headers = new Headers({ Accept: 'application/json' });
      if (etag) headers.set('If-None-Match', etag);
      const response = await this.fetcher(ANNOUNCEMENT_SOURCE_URL, {
        headers,
        cache: 'no-cache',
      });
      if (response.status === 304) {
        await appDb.setSyncValue(KEYS.checkedAt, String(now));
        return this.filterActive(cached, now);
      }
      if (!response.ok) throw new Error(`Announcements HTTP ${response.status}`);
      const entries = validateAnnouncementsDocument(await response.json());
      await Promise.all([
        appDb.setSyncValue(KEYS.payload, JSON.stringify({ schemaVersion: 1, announcements: entries })),
        appDb.setSyncValue(KEYS.etag, response.headers.get('etag') ?? ''),
        appDb.setSyncValue(KEYS.checkedAt, String(now)),
      ]);
      return this.filterActive(entries, now);
    } catch {
      // Offline or malformed remote data: keep the last validated cache without noisy errors.
      return this.filterActive(cached, now);
    }
  }

  async dismiss(id: string): Promise<void> {
    const raw = await appDb.getSyncValue(KEYS.dismissed);
    let ids: string[] = [];
    try {
      const parsed: unknown = raw ? JSON.parse(raw) : [];
      if (Array.isArray(parsed)) ids = parsed.filter((value): value is string => typeof value === 'string');
    } catch {
      ids = [];
    }
    if (!ids.includes(id)) ids.push(id);
    await appDb.setSyncValue(KEYS.dismissed, JSON.stringify(ids.slice(-200)));
  }

  private async filterActive(entries: Announcement[], now: number): Promise<Announcement[]> {
    const raw = await appDb.getSyncValue(KEYS.dismissed);
    let dismissed = new Set<string>();
    try {
      const parsed: unknown = raw ? JSON.parse(raw) : [];
      if (Array.isArray(parsed)) dismissed = new Set(parsed.filter((value): value is string => typeof value === 'string'));
    } catch {
      dismissed = new Set();
    }
    return entries.filter((entry) => {
      const start = parseUtc(entry.startsAt);
      const end = parseUtc(entry.expiresAt);
      return start !== null && end !== null && start <= now && now < end && !dismissed.has(entry.id);
    });
  }
}

export const noticeService = new NoticeService();
