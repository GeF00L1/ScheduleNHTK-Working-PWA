/**
 * Центральный реактивный контекст состояния приложения (аналог `lib/providers.dart`).
 * Объединяет учебную группу, настройки, синхронизацию, тикер времени колледжа,
 * историю изменений, состояние сети, уведомления и статус установки PWA.
 */

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { ScheduleClient, type ScheduleDataSource } from '../core/scheduleClient';
import { dayKeyOf, nowInCollegeTzMs } from '../core/tz';
import { notificationService } from '../notifications/notificationService';
import { pwaController, type PwaStatus } from '../pwa/pwaController';
import type { ChangeRecord, Lesson, PeriodInfo } from '../schedule/models';
import { ScheduleParser } from '../schedule/scheduleParser';
import { appDb, SyncKeys } from '../storage/db';
import {
  applyThemeToDocument,
  DEFAULT_SETTINGS,
  settingsService,
  syncIntervalMinutes,
  type AppSettingsData,
  type SyncInterval,
  type ThemeOption,
} from '../storage/settings';
import { SyncService, type SyncOutcome } from '../storage/syncService';

export type NavTab = 'ai' | 'home' | 'changes' | 'teachers' | 'schedule' | 'install' | 'settings';

export interface LastSyncInfo {
  ms: number | null;
  ok: boolean;
  error: string | null;
  source: ScheduleDataSource | null;
}

export interface AppContextValue {
  booting: boolean;
  bootError: string | null;
  retryBoot: () => void;

  group: string | null;
  setGroup: (code: string) => Promise<void>;

  activeTab: NavTab;
  setActiveTab: (tab: NavTab) => void;

  groupPickerModalOpen: boolean;
  openGroupPickerModal: () => void;
  closeGroupPickerModal: () => void;

  changesModalOpen: boolean;
  openChangesModal: () => void;
  closeChangesModal: () => void;

  settings: AppSettingsData;
  setThemeOption: (opt: ThemeOption) => void;
  setSyncInterval: (interval: SyncInterval) => void;
  updateNotificationSettings: (next: AppSettingsData) => void;

  nowMs: number;
  online: boolean;
  dbRevision: number;

  syncRunning: boolean;
  lastSync: LastSyncInfo;
  periodInfo: PeriodInfo | null;
  runSync: (options?: { force?: boolean; silent?: boolean }) => Promise<SyncOutcome>;

  recentChanges: ChangeRecord[];
  syncService: SyncService;
  scheduleClient: ScheduleClient;

  pwaStatus: PwaStatus;
  toastMessage: string | null;
  showToast: (msg: string) => void;
}

const AppContext = createContext<AppContextValue | null>(null);

function normalizeGroup(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const cleaned = raw.replace(/\u00AD/g, '').trim();
  return cleaned.length > 0 ? cleaned : null;
}

function resolveInitialTab(): NavTab {
  if (typeof window === 'undefined') return 'schedule';
  const params = new URLSearchParams(window.location.search);
  const tab = params.get('tab');
  if (tab === 'ai' || tab === 'changes' || tab === 'teachers' || tab === 'schedule' || tab === 'install' || tab === 'settings' || tab === 'home') {
    return tab;
  }
  return 'schedule';
}

export function AppProvider({ children }: { children: ReactNode }) {
  const scheduleClient = useMemo(() => new ScheduleClient(), []);
  const syncService = useMemo(
    () => new SyncService(appDb, scheduleClient),
    [scheduleClient],
  );

  const [booting, setBooting] = useState(true);
  const [bootError, setBootError] = useState<string | null>(null);
  const [group, setGroupState] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<NavTab>(resolveInitialTab);
  const [groupPickerModalOpen, setGroupPickerModalOpen] = useState(false);
  const [changesModalOpen, setChangesModalOpen] = useState(false);

  const [settings, setSettings] = useState<AppSettingsData>(() =>
    settingsService.load(),
  );
  const [nowMs, setNowMs] = useState<number>(() => nowInCollegeTzMs());
  const [online, setOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );
  const [dbRevision, setDbRevision] = useState(0);

  const [syncRunning, setSyncRunning] = useState(false);
  const syncLockRef = useRef(false);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);
  const [lastSync, setLastSync] = useState<LastSyncInfo>({
    ms: null,
    ok: false,
    error: null,
    source: null,
  });
  const [periodInfo, setPeriodInfo] = useState<PeriodInfo | null>(null);
  const [recentChanges, setRecentChanges] = useState<ChangeRecord[]>([]);
  const [pwaStatus, setPwaStatus] = useState<PwaStatus>(() =>
    pwaController.getStatus(),
  );
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => {
      setToastMessage(null);
    }, 3600);
  }, []);

  const reloadMetaFromDb = useCallback(async () => {
    const [msStr, okStr, errStr, srcStr, title, changes] = await Promise.all([
      appDb.getSyncValue(SyncKeys.lastSyncMs),
      appDb.getSyncValue(SyncKeys.lastSyncOk),
      appDb.getSyncValue(SyncKeys.lastError),
      appDb.getSyncValue(SyncKeys.lastSource),
      appDb.getSyncValue(SyncKeys.periodTitle),
      appDb.recentChanges(40),
    ]);

    if (!mountedRef.current) return;
    const parsedMs = msStr ? Number.parseInt(msStr, 10) : NaN;
    setLastSync({
      ms: Number.isFinite(parsedMs) ? parsedMs : null,
      ok: okStr === '1',
      error: errStr && errStr.length > 0 ? errStr : null,
      source: (srcStr as ScheduleDataSource | null) ?? null,
    });
    if (title) {
      setPeriodInfo({
        title,
        start: ScheduleParser.parsePeriodStartFromText(title),
        end: ScheduleParser.parsePeriodEndFromText(title),
      });
    } else {
      setPeriodInfo(null);
    }
    setRecentChanges(changes);
  }, []);

  const refreshNotificationsForGroup = useCallback(
    async (groupCode: string | null, currentSettings: AppSettingsData) => {
      if (!groupCode || !currentSettings.notificationsEnabled) {
        notificationService.cancelAll();
        return;
      }
      const now = nowInCollegeTzMs();
      const upcoming = await appDb.lessonsBetween(
        groupCode,
        now,
        now + 14 * 86_400_000,
      );
      notificationService.refreshReminders({
        upcoming,
        remindMinutesBefore: currentSettings.remindMinutesBefore,
        nowMs: now,
      });
    },
    [],
  );

  const runSync = useCallback(
    async (options: { force?: boolean; silent?: boolean } = {}): Promise<SyncOutcome> => {
      if (syncLockRef.current) {
        return { ok: true, upToDate: true, changes: [] };
      }
      syncLockRef.current = true;
      setSyncRunning(true);
      try {
        const outcome = await syncService.sync({ force: options.force });
        await reloadMetaFromDb();
        if (!mountedRef.current) return outcome;
        setDbRevision((r) => r + 1);

        const prof = await appDb.profile();
        const currentGroup = normalizeGroup(prof?.groupCode);
        const currentSettings = settingsService.load();
        await refreshNotificationsForGroup(currentGroup, currentSettings);

        if (outcome.ok && outcome.changes.length > 0) {
          await notificationService.notifyChanges(outcome.changes, currentSettings);
        }
        if (!outcome.ok && !options.silent && outcome.error) {
          showToast(outcome.error);
        }
        return outcome;
      } finally {
        syncLockRef.current = false;
        if (mountedRef.current) {
          setSyncRunning(false);
        }
      }
    },
    [refreshNotificationsForGroup, reloadMetaFromDb, showToast, syncService],
  );

  const boot = useCallback(async () => {
    setBooting(true);
    setBootError(null);
    try {
      const loaded = settingsService.load();
      setSettings(loaded);
      applyThemeToDocument(loaded.themeOption);

      const profile = await appDb.profile();
      const savedGroup = normalizeGroup(profile?.groupCode);
      setGroupState(savedGroup);
      await reloadMetaFromDb();
      setBooting(false);

      if (savedGroup) {
        void runSync({ silent: true });
      }
    } catch {
      setBooting(false);
      setBootError('Проверьте доступ к локальному хранилищу браузера и попробуйте снова.');
    }
  }, [reloadMetaFromDb, runSync]);

  useEffect(() => {
    pwaController.init();
    const unsubPwa = pwaController.subscribe(() => {
      setPwaStatus({ ...pwaController.getStatus() });
    });
    const unsubDb = appDb.subscribe(() => {
      setDbRevision((r) => r + 1);
    });
    void boot();
    return () => {
      unsubPwa();
      unsubDb();
    };
  }, [boot]);

  // Реакция на системную тему при ThemeOption === 'system'
  useEffect(() => {
    applyThemeToDocument(settings.themeOption);
    if (settings.themeOption !== 'system' || typeof window === 'undefined') return;
    const mq = window.matchMedia?.('(prefers-color-scheme: light)');
    const handler = () => applyThemeToDocument('system');
    mq?.addEventListener?.('change', handler);
    return () => mq?.removeEventListener?.('change', handler);
  }, [settings.themeOption]);

  // Секундный тикер для живых таймеров окончания пары и перемены
  useEffect(() => {
    const id = setInterval(() => {
      setNowMs(nowInCollegeTzMs());
    }, 1000);
    return () => clearInterval(id);
  }, []);

  // Отслеживание онлайн/офлайн состояния и автосинхронизация при возврате в сеть / вкладку
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onOnline = () => {
      setOnline(true);
      if (group) void runSync({ silent: true });
    };
    const onOffline = () => setOnline(false);
    const onVisChange = () => {
      if (document.visibilityState === 'visible') {
        setNowMs(nowInCollegeTzMs());
        void reloadMetaFromDb();
      }
    };

    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    document.addEventListener('visibilitychange', onVisChange);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      document.removeEventListener('visibilitychange', onVisChange);
    };
  }, [group, reloadMetaFromDb, runSync]);

  // Периодическое фоновое обновление согласно настройке SyncInterval
  useEffect(() => {
    const mins = syncIntervalMinutes(settings.syncInterval);
    if (!mins || !group) return;
    const timer = setInterval(() => {
      if (typeof navigator === 'undefined' || navigator.onLine) {
        void runSync({ silent: true });
      }
    }, mins * 60_000);
    return () => clearInterval(timer);
  }, [group, runSync, settings.syncInterval]);

  const setGroup = useCallback(
    async (code: string) => {
      const cleaned = normalizeGroup(code);
      if (!cleaned) return;
      await appDb.saveProfile({ groupCode: cleaned });
      setGroupState(cleaned);
      setDbRevision((r) => r + 1);
      void runSync({ force: true, silent: true });
    },
    [runSync],
  );

  const setThemeOption = useCallback((themeOption: ThemeOption) => {
    setSettings((prev) => {
      const next = { ...prev, themeOption };
      settingsService.save(next);
      applyThemeToDocument(themeOption);
      return next;
    });
  }, []);

  const setSyncInterval = useCallback((syncInterval: SyncInterval) => {
    setSettings((prev) => {
      const next = { ...prev, syncInterval };
      settingsService.save(next);
      return next;
    });
  }, []);

  const updateNotificationSettings = useCallback(
    (next: AppSettingsData) => {
      settingsService.save(next);
      setSettings(next);
      void refreshNotificationsForGroup(group, next);
    },
    [group, refreshNotificationsForGroup],
  );

  const value: AppContextValue = {
    booting,
    bootError,
    retryBoot: () => void boot(),
    group,
    setGroup,
    activeTab,
    setActiveTab,
    groupPickerModalOpen,
    openGroupPickerModal: () => setGroupPickerModalOpen(true),
    closeGroupPickerModal: () => setGroupPickerModalOpen(false),
    changesModalOpen,
    openChangesModal: () => setChangesModalOpen(true),
    closeChangesModal: () => setChangesModalOpen(false),
    settings: settings ?? DEFAULT_SETTINGS,
    setThemeOption,
    setSyncInterval,
    updateNotificationSettings,
    nowMs,
    online,
    dbRevision,
    syncRunning,
    lastSync,
    periodInfo,
    runSync,
    recentChanges,
    syncService,
    scheduleClient,
    pwaStatus,
    toastMessage,
    showToast,
  };

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) {
    throw new Error('useApp must be used inside AppProvider');
  }
  return ctx;
}

/** Хук реактивной загрузки занятий группы за один день (`yyyy-MM-dd`). */
export function useDayLessons(group: string | null, dayKey: string) {
  const { dbRevision } = useApp();
  const [lessons, setLessons] = useState<Lesson[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    if (!group) {
      setLessons([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    appDb
      .lessonsForDay(group, dayKey)
      .then((res) => {
        if (!cancelled) {
          setLessons(res);
          setError(null);
          setLoading(false);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setError('Не удалось загрузить сохранённое расписание.');
          setLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [group, dayKey, dbRevision]);

  return { lessons, loading, error };
}

/** Хук реактивной загрузки занятий группы за диапазон `[fromMs, toMs)`. */
export function useRangeLessons(
  group: string | null,
  fromMs: number,
  toMs: number,
) {
  const { dbRevision } = useApp();
  const [lessons, setLessons] = useState<Lesson[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    if (!group) {
      setLessons([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    appDb
      .lessonsBetween(group, fromMs, toMs)
      .then((res) => {
        if (!cancelled) {
          setLessons(res);
          setError(null);
          setLoading(false);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setError('Ошибка загрузки расписания.');
          setLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [group, fromMs, toMs, dbRevision]);

  return { lessons, loading, error };
}

export function useTodayKey(): string {
  const { nowMs } = useApp();
  return dayKeyOf(nowMs);
}
