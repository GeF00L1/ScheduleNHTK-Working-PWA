/**
 * Настройки приложения: тема, периодичность синхронизации, уведомления.
 * Точный порт `lib/storage/settings.dart` поверх `localStorage`.
 */

export type SyncInterval =
  | 'startupOnly'
  | 'minutes15'
  | 'minutes30'
  | 'hours1'
  | 'hours2';

export const SYNC_INTERVAL_OPTIONS: readonly {
  value: SyncInterval;
  minutes: number | null;
  title: string;
  subtitle?: string;
}[] = [
  {
    value: 'startupOnly',
    minutes: null,
    title: 'При запуске и вручную',
    subtitle: 'Фоновое обновление отключено',
  },
  { value: 'minutes15', minutes: 15, title: 'Каждые 15 минут' },
  { value: 'minutes30', minutes: 30, title: 'Каждые 30 минут' },
  { value: 'hours1', minutes: 60, title: 'Каждый час' },
  { value: 'hours2', minutes: 120, title: 'Каждые 2 часа' },
] as const;

export function syncIntervalMinutes(interval: SyncInterval): number | null {
  return SYNC_INTERVAL_OPTIONS.find((o) => o.value === interval)?.minutes ?? null;
}

export type ThemeOption = 'dark' | 'light' | 'system';

export interface AppSettingsData {
  themeOption: ThemeOption;
  syncInterval: SyncInterval;
  notificationsEnabled: boolean;
  remindMinutesBefore: number;
  notifyRoomChange: boolean;
  notifyTimeChange: boolean;
  notifySubjectChange: boolean;
  notifyTeachersChange: boolean;
  notifyAdded: boolean;
  notifyRemoved: boolean;
}

export const DEFAULT_SETTINGS: AppSettingsData = {
  themeOption: 'dark',
  syncInterval: 'minutes30',
  notificationsEnabled: true,
  remindMinutesBefore: 10,
  notifyRoomChange: true,
  notifyTimeChange: true,
  notifySubjectChange: false,
  notifyTeachersChange: true,
  notifyAdded: true,
  notifyRemoved: true,
};

const KEYS = {
  theme: 'linearThemeOption',
  syncInterval: 'syncInterval',
  notifEnabled: 'notificationsEnabled',
  remindBefore: 'remindMinutesBefore',
  notifyRoom: 'notifyRoomChange',
  notifyTime: 'notifyTimeChange',
  notifySubject: 'notifySubjectChange',
  notifyTeachers: 'notifyTeachersChange',
  notifyAdded: 'notifyAdded',
  notifyRemoved: 'notifyRemoved',
} as const;

function readBool(key: string, fallback: boolean): boolean {
  try {
    const raw = localStorage.getItem(key);
    if (raw === 'true') return true;
    if (raw === 'false') return false;
    return fallback;
  } catch {
    return fallback;
  }
}

export class SettingsService {
  load(): AppSettingsData {
    try {
      const rawTheme = localStorage.getItem(KEYS.theme);
      let themeOption: ThemeOption = 'dark';
      if (rawTheme === 'light' || rawTheme === 'dark' || rawTheme === 'system') {
        themeOption = rawTheme;
      }

      const rawInterval = localStorage.getItem(KEYS.syncInterval) as SyncInterval | null;
      const validIntervals = new Set<SyncInterval>([
        'startupOnly',
        'minutes15',
        'minutes30',
        'hours1',
        'hours2',
      ]);
      const syncInterval =
        rawInterval && validIntervals.has(rawInterval) ? rawInterval : 'minutes30';

      const remindRaw = Number.parseInt(
        localStorage.getItem(KEYS.remindBefore) ?? '10',
        10,
      );
      const remindMinutesBefore = [5, 10, 15, 20, 30].includes(remindRaw)
        ? remindRaw
        : 10;

      return {
        themeOption,
        syncInterval,
        notificationsEnabled: readBool(KEYS.notifEnabled, true),
        remindMinutesBefore,
        notifyRoomChange: readBool(KEYS.notifyRoom, true),
        notifyTimeChange: readBool(KEYS.notifyTime, true),
        notifySubjectChange: readBool(KEYS.notifySubject, false),
        notifyTeachersChange: readBool(KEYS.notifyTeachers, true),
        notifyAdded: readBool(KEYS.notifyAdded, true),
        notifyRemoved: readBool(KEYS.notifyRemoved, true),
      };
    } catch {
      return { ...DEFAULT_SETTINGS };
    }
  }

  save(settings: AppSettingsData): void {
    try {
      localStorage.setItem(KEYS.theme, settings.themeOption);
      localStorage.setItem(KEYS.syncInterval, settings.syncInterval);
      localStorage.setItem(KEYS.notifEnabled, String(settings.notificationsEnabled));
      localStorage.setItem(KEYS.remindBefore, String(settings.remindMinutesBefore));
      localStorage.setItem(KEYS.notifyRoom, String(settings.notifyRoomChange));
      localStorage.setItem(KEYS.notifyTime, String(settings.notifyTimeChange));
      localStorage.setItem(KEYS.notifySubject, String(settings.notifySubjectChange));
      localStorage.setItem(KEYS.notifyTeachers, String(settings.notifyTeachersChange));
      localStorage.setItem(KEYS.notifyAdded, String(settings.notifyAdded));
      localStorage.setItem(KEYS.notifyRemoved, String(settings.notifyRemoved));
    } catch {
      // Игнорируем ошибку квоты в приватном режиме браузера.
    }
  }
}

export function applyThemeToDocument(themeOption: ThemeOption): 'dark' | 'light' {
  const prefersLight =
    typeof window !== 'undefined' &&
    window.matchMedia?.('(prefers-color-scheme: light)').matches;
  const resolved: 'dark' | 'light' =
    themeOption === 'system' ? (prefersLight ? 'light' : 'dark') : themeOption;

  if (typeof document !== 'undefined') {
    document.documentElement.setAttribute('data-theme', resolved);
    const meta = document.getElementById('meta-theme-color');
    if (meta) {
      meta.setAttribute('content', getComputedStyle(document.documentElement).getPropertyValue('--bg').trim());
    }
  }
  return resolved;
}

export const settingsService = new SettingsService();
