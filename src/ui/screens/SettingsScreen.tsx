/**
 * Экран настроек (`SettingsScreen`) — точный перенос `lib/ui/screens/settings_screen.dart`
 * со всеми секциями: Учебная группа, Синхронизация, Обновление, Уведомления,
 * Оформление (Тёмная / Светлая / Системная), Данные и справка + веб-экспорт БД и установка PWA.
 */

import { useRef, useState, type ReactNode } from 'react';
import {
  AlarmClock,
  Bell,
  BellOff,
  CheckCircle2,
  ChevronRight,
  Clock,
  Cloud,
  CloudOff,
  Database,
  Download,
  ExternalLink,
  Globe,
  History,
  Info,
  Monitor,
  Moon,
  RefreshCw,
  Share2,
  Send,
  Sun,
  Users,
} from 'lucide-react';
import { AppConstants } from '../../core/constants';
import { formatDateTimeCollege } from '../../core/tz';
import {
  notificationService,
  type BrowserNotificationSupport,
} from '../../notifications/notificationService';
import { useApp } from '../../state/AppContext';
import { appDb } from '../../storage/db';
import {
  SYNC_INTERVAL_OPTIONS,
  type AppSettingsData,
  type SyncInterval,
  type ThemeOption,
} from '../../storage/settings';
import type { ReleaseCheck } from '../useReleaseCheck';
import { AppUpdateCard } from '../components/AppUpdateCard';
import {
  LinearDialog,
  LinearDropdown,
  LinearSurface,
  LinearSwitch,
} from '../components/LinearUi';
import { useStaggerList } from '../motion';

export function SettingsScreen({ updates }: { updates: ReleaseCheck }) {
  const {
    group,
    settings,
    setThemeOption,
    setSyncInterval,
    updateNotificationSettings,
    syncRunning,
    lastSync,
    runSync,
    openGroupPickerModal,
    openChangesModal,
    setActiveTab,
    pwaStatus,
    showToast,
  } = useApp();

  const [aboutOpen, setAboutOpen] = useState(false);
  const [notifPerm, setNotifPerm] = useState<BrowserNotificationSupport>(() =>
    notificationService.getSupportState(),
  );
  const scrollRef = useRef<HTMLDivElement | null>(null);

  useStaggerList(scrollRef, 'settings');

  async function handleExportDb() {
    try {
      const snapshot = await appDb.exportSnapshot();
      const json = JSON.stringify(snapshot, null, 2);
      const blob = new Blob([json], { type: 'application/json' });
      const fileName = `nhtk_schedule_export_${new Date().toISOString().slice(0, 10)}.json`;

      const navWithShare = navigator as Navigator & {
        canShare?: (data?: ShareData) => boolean;
      };
      if (typeof File !== 'undefined' && navWithShare.share && navWithShare.canShare) {
        const file = new File([blob], fileName, { type: 'application/json' });
        if (navWithShare.canShare({ files: [file] })) {
          await navWithShare.share({
            files: [file],
            title: 'База данных приложения «Расписание НХТК»',
          });
          return;
        }
      }

      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      showToast('Копия базы данных сохранена на устройство.');
    } catch {
      showToast('Не удалось подготовить копию базы данных.');
    }
  }

  async function handleToggleMasterNotifications(enabled: boolean) {
    if (enabled && notificationService.getSupportState() === 'default') {
      const perm = await notificationService.requestPermission();
      setNotifPerm(perm);
      if (perm === 'denied') {
        showToast(
          'Уведомления запрещены в настройках браузера. Разрешите их для этого сайта.',
        );
      }
    }
    updateNotificationSettings({ ...settings, notificationsEnabled: enabled });
  }

  async function handleTestNotification() {
    let perm = notificationService.getSupportState();
    if (perm === 'default') {
      perm = await notificationService.requestPermission();
      setNotifPerm(perm);
    }
    if (perm !== 'granted') {
      showToast(
        perm === 'unsupported'
          ? 'На iPhone уведомления для веб-приложений доступны после добавления сайта на экран «Домой» (iOS 16.4+).'
          : 'Разрешите уведомления в адресной строке браузера.',
      );
      return;
    }
    const ok = await notificationService.showNotification(
      'Расписание НХТК',
      'Уведомления о начале пар и изменениях расписания активны.',
      'nhtk-test',
    );
    if (ok) {
      showToast('Тестовое уведомление отправлено.');
    }
  }

  const lastSyncSubtitle =
    lastSync.ms == null
      ? 'Ещё не выполнялась'
      : `${formatDateTimeCollege(lastSync.ms)}${
          lastSync.error ? ` · Ошибка: ${lastSync.error}` : ''
        }`;

  return (
    <>
      <header className="linear-appbar">
        <div className="linear-appbar-inner">
          <h1 className="appbar-title">Настройки</h1>
        </div>
      </header>

      <div className="screen-scroll" ref={scrollRef}>
        <div className="responsive-body">
          <StudyAssistant />
          <SectionTitle title="Учебная группа" />
          <LinearSurface margin="4px var(--margin-h, 16px)" padding={0} animItem>
            <SettingsRow
              icon={<Users size={15.5} />}
              title="Текущая группа"
              subtitle={group ?? 'Не выбрана'}
              trailing={
                <button
                  type="button"
                  className="btn-outlined"
                  onClick={openGroupPickerModal}
                >
                  Сменить
                </button>
              }
            />
          </LinearSurface>

          <SectionTitle title="Синхронизация" />
          <LinearSurface margin="4px var(--margin-h, 16px)" padding={0} animItem>
            <SettingsRow
              icon={
                syncRunning ? (
                  <span className="spinner" style={{ width: '15px', height: '15px' }} />
                ) : (
                  <RefreshCw size={15.5} />
                )
              }
              title="Обновить расписание и объявления"
              onClick={
                syncRunning ? undefined : () => {
                  window.dispatchEvent(new Event('nhtk:refresh-notices'));
                  void runSync({ force: true });
                }
              }
              trailing={
                <ChevronRight size={14} style={{ color: 'var(--text-tertiary)' }} />
              }
            />
            <div className="row-divider" />
            <SettingsRow
              icon={<Clock size={15.5} />}
              title="Фоновое обновление"
              subtitle="Периодичность проверки расписания"
              trailing={
                <LinearDropdown<SyncInterval>
                  ariaLabel="Периодичность проверки расписания"
                  value={settings.syncInterval}
                  options={SYNC_INTERVAL_OPTIONS.map((o) => ({
                    value: o.value,
                    label: o.title,
                    subtitle: o.subtitle,
                  }))}
                  onChange={setSyncInterval}
                />
              }
            />
            <div className="row-divider" />
            <SettingsRow
              icon={
                lastSync.ok ? (
                  <Cloud size={15.5} style={{ color: 'var(--status-live)' }} />
                ) : (
                  <CloudOff size={15.5} />
                )
              }
              title="Последняя синхронизация"
              subtitle={lastSyncSubtitle}
            />
          </LinearSurface>

          <SectionTitle title="Установка и обновление" />
          <LinearSurface margin="4px var(--margin-h, 16px)" padding={0} animItem>
            <SettingsRow
              icon={
                pwaStatus.isStandalone ? (
                  <CheckCircle2 size={15.5} style={{ color: 'var(--status-live)' }} />
                ) : (
                  <Download size={15.5} style={{ color: 'var(--accent)' }} />
                )
              }
              title="Как установить приложение"
              subtitle={
                pwaStatus.isStandalone
                  ? 'Установлено на устройство (Standalone-режим)'
                  : 'Пошаговая инструкция для Android, iPhone и компьютера'
              }
              onClick={() => setActiveTab('install')}
              trailing={
                <ChevronRight size={14} style={{ color: 'var(--text-tertiary)' }} />
              }
            />
          </LinearSurface>
          <AppUpdateCard updates={updates} />

          <SectionTitle title="Уведомления" />
          <LinearSurface margin="4px var(--margin-h, 16px)" padding={0} animItem>
            <SettingsRow
              icon={
                settings.notificationsEnabled ? (
                  <Bell size={15.5} />
                ) : (
                  <BellOff size={15.5} />
                )
              }
              title="Уведомления"
              subtitle="Напоминания о парах и изменениях расписания"
              trailing={
                <LinearSwitch
                  ariaLabel="Включить уведомления"
                  checked={settings.notificationsEnabled}
                  onChange={(v) => void handleToggleMasterNotifications(v)}
                />
              }
            />

            {settings.notificationsEnabled && (
              <>
                <div className="row-divider" />
                <SettingsRow
                  icon={<AlarmClock size={15.5} />}
                  title="Напоминать до начала пары"
                  subtitle={
                    notifPerm === 'granted'
                      ? 'Разрешение браузера предоставлено'
                      : notifPerm === 'denied'
                        ? 'Доступ к уведомлениям заблокирован в браузере'
                        : notifPerm === 'unsupported'
                          ? 'Для push-уведомлений на iOS добавьте сайт на экран «Домой»'
                          : 'Нажмите «Проверить», чтобы разрешить показ в браузере'
                  }
                  trailing={
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                      {notifPerm !== 'granted' && (
                        <button
                          type="button"
                          className="btn-outlined"
                          style={{ minHeight: '28px', padding: '4px 9px', fontSize: '12px' }}
                          onClick={() => void handleTestNotification()}
                        >
                          Разрешить
                        </button>
                      )}
                      <LinearDropdown<number>
                        ariaLabel="Напоминать до начала пары"
                        value={settings.remindMinutesBefore}
                        options={[
                          { value: 5, label: 'За 5 мин' },
                          { value: 10, label: 'За 10 мин' },
                          { value: 15, label: 'За 15 мин' },
                          { value: 20, label: 'За 20 мин' },
                          { value: 30, label: 'За 30 мин' },
                        ]}
                        onChange={(v) =>
                          updateNotificationSettings({
                            ...settings,
                            remindMinutesBefore: v,
                          })
                        }
                      />
                    </div>
                  }
                />

                <NotifToggleRow
                  title="Изменение аудитории"
                  checked={settings.notifyRoomChange}
                  onToggle={(v) =>
                    updateNotificationSettings({
                      ...settings,
                      notifyRoomChange: v,
                    })
                  }
                />
                <NotifToggleRow
                  title="Изменение времени"
                  checked={settings.notifyTimeChange}
                  onToggle={(v) =>
                    updateNotificationSettings({
                      ...settings,
                      notifyTimeChange: v,
                    })
                  }
                />
                <NotifToggleRow
                  title="Изменение предмета"
                  checked={settings.notifySubjectChange}
                  onToggle={(v) =>
                    updateNotificationSettings({
                      ...settings,
                      notifySubjectChange: v,
                    })
                  }
                />
                <NotifToggleRow
                  title="Изменение преподавателя"
                  checked={settings.notifyTeachersChange}
                  onToggle={(v) =>
                    updateNotificationSettings({
                      ...settings,
                      notifyTeachersChange: v,
                    })
                  }
                />
                <NotifToggleRow
                  title="Добавленное занятие"
                  checked={settings.notifyAdded}
                  onToggle={(v) =>
                    updateNotificationSettings({ ...settings, notifyAdded: v })
                  }
                />
                <NotifToggleRow
                  title="Отмена занятия"
                  checked={settings.notifyRemoved}
                  onToggle={(v) =>
                    updateNotificationSettings({
                      ...settings,
                      notifyRemoved: v,
                    })
                  }
                />
              </>
            )}
          </LinearSurface>

          <SectionTitle title="Оформление" />
          <LinearSurface margin="4px var(--margin-h, 16px)" padding={0} animItem>
            <SettingsRow
              icon={
                settings.themeOption === 'light' ? (
                  <Sun size={15.5} />
                ) : settings.themeOption === 'dark' ? (
                  <Moon size={15.5} />
                ) : (
                  <Monitor size={15.5} />
                )
              }
              title="Тема интерфейса"
              subtitle="Палитра поверхностей и контраста"
              trailing={
                <LinearDropdown<ThemeOption>
                  ariaLabel="Тема интерфейса"
                  value={settings.themeOption}
                  options={[
                    {
                      value: 'dark',
                      label: 'Тёмная',
                      icon: <Moon size={14} />,
                    },
                    {
                      value: 'light',
                      label: 'Светлая',
                      icon: <Sun size={14} />,
                    },
                    {
                      value: 'system',
                      label: 'Системная',
                      icon: <Monitor size={14} />,
                    },
                  ]}
                  onChange={setThemeOption}
                />
              }
            />
          </LinearSurface>

          <SectionTitle title="Данные и справка" />
          <LinearSurface margin="4px var(--margin-h, 16px)" padding={0} animItem>
            <SettingsRow
              icon={<History size={15.5} />}
              title="История изменений расписания"
              onClick={openChangesModal}
              trailing={
                <ChevronRight size={14} style={{ color: 'var(--text-tertiary)' }} />
              }
            />
            <div className="row-divider" />
            <SettingsRow
              icon={<Database size={15.5} />}
              title="Экспорт базы данных"
              subtitle="Сохранить копию локального кеша расписания"
              onClick={() => void handleExportDb()}
              trailing={
                <Share2 size={14} style={{ color: 'var(--text-tertiary)' }} />
              }
            />
            <div className="row-divider" />
            <SettingsRow
              icon={<Globe size={15.5} />}
              title="Официальный сайт расписания"
              subtitle={AppConstants.scheduleDisplayHost}
              onClick={() =>
                window.open(
                  `${AppConstants.scheduleBaseUrl}/`,
                  '_blank',
                  'noopener,noreferrer',
                )
              }
              trailing={
                <ExternalLink size={14} style={{ color: 'var(--text-tertiary)' }} />
              }
            />
            <div className="row-divider" />
            <a
              href="https://t.me/schedulenhtk"
              target="_blank"
              rel="noopener noreferrer"
              style={{ display: 'block', color: 'inherit', textDecoration: 'none' }}
            >
              <SettingsRow
                icon={<Send size={15.5} />}
                title="Telegram-канал"
                subtitle="@schedulenhtk"
                trailing={<ExternalLink size={14} style={{ color: 'var(--text-tertiary)' }} />}
              />
            </a>
            <div className="row-divider" />
            <SettingsRow
              icon={<Info size={15.5} />}
              title="О приложении"
              subtitle={`Версия ${AppConstants.appVersionName}`}
              onClick={() => setAboutOpen(true)}
              trailing={
                <ChevronRight size={14} style={{ color: 'var(--text-tertiary)' }} />
              }
            />
          </LinearSurface>
        </div>
      </div>

      {/* Диалог «О приложении» */}
      <LinearDialog
        open={aboutOpen}
        onClose={() => setAboutOpen(false)}
        title="Расписание НХТК"
        subtitle={`Версия ${AppConstants.appVersion} · Progressive Web App`}
        actions={
          <button
            type="button"
            className="btn-text"
            onClick={() => setAboutOpen(false)}
          >
            Закрыть
          </button>
        }
      >
        <div>
          <div style={{ fontSize: '13px', color: 'var(--text-secondary)' }}>
            Полноценное веб-приложение (PWA) расписания занятий НХТК им. Д. И.
            Менделеева с таймерами пар и перемен, архивом учебных недель,
            установкой на главный экран и локальным офлайн-кешем IndexedDB +
            Service Worker.
          </div>

          <div
            style={{
              marginTop: '12px',
              padding: '10px',
              borderRadius: '6px',
              background: 'var(--elevated)',
              border: '1px solid var(--border-subtle)',
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
            }}
          >
            <Globe size={14} style={{ color: 'var(--accent)', flexShrink: 0 }} />
            <span style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>
              Источник данных: {AppConstants.scheduleDisplayHost} (работает через
              любой Wi-Fi и мобильную сеть).
            </span>
          </div>
        </div>
      </LinearDialog>
    </>
  );
}

function SectionTitle({ title }: { title: string }) {
  return (
    <div
      style={{
        padding: '14px calc(var(--margin-h, 16px) + 2px) 5px',
        fontSize: '12px',
        fontWeight: 600,
        color: 'var(--text-secondary)',
      }}
    >
      {title}
    </div>
  );
}

function SettingsRow({
  icon,
  title,
  subtitle,
  trailing,
  onClick,
  compact = false,
}: {
  icon?: ReactNode;
  title: string;
  subtitle?: string;
  trailing?: ReactNode;
  onClick?: () => void;
  compact?: boolean;
}) {
  const interactive = Boolean(onClick);
  return (
    <div
      className={`settings-row ${compact ? 'compact' : ''} ${
        interactive ? 'interactive' : ''
      }`}
      onClick={onClick}
      role={interactive ? 'button' : undefined}
      tabIndex={interactive ? 0 : undefined}
      onKeyDown={
        interactive
          ? (e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                onClick?.();
              }
            }
          : undefined
      }
    >
      {icon && (
        <span
          style={{
            width: '18px',
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: 'var(--text-secondary)',
            flexShrink: 0,
          }}
        >
          {icon}
        </span>
      )}
      <div style={{ flex: 1, minWidth: 0 }}>
        <div
          style={{
            fontSize: '13px',
            fontWeight: 500,
            color: 'var(--text-primary)',
          }}
        >
          {title}
        </div>
        {subtitle && (
          <div
            style={{
              fontSize: '12px',
              color: 'var(--text-secondary)',
              marginTop: '1.5px',
              whiteSpace: 'pre-line',
            }}
          >
            {subtitle}
          </div>
        )}
      </div>
      {trailing && <div style={{ flexShrink: 0 }}>{trailing}</div>}
    </div>
  );
}

function NotifToggleRow({
  title,
  checked,
  onToggle,
}: {
  title: string;
  checked: boolean;
  onToggle: (v: boolean) => void;
}) {
  const _unused: AppSettingsData | undefined = undefined;
  void _unused;
  return (
    <>
      <div className="row-divider" />
      <SettingsRow
        compact
        title={title}
        onClick={() => onToggle(!checked)}
        trailing={
          <LinearSwitch
            ariaLabel={title}
            checked={checked}
            onChange={onToggle}
          />
        }
      />
    </>
  );
}

function StudyAssistant() {
  const [question, setQuestion] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState('');

  async function ask() {
    if (busy || !question.trim()) return;
    setBusy(true);
    setResult('Думаю…');
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 25000);
    try {
      const response = await fetch('/api/assistant', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question: question.trim() }),
        signal: controller.signal,
      });
      const data = await response.json();
      const message = response.ok ? data.answer : data.error;
      setResult(typeof message === 'string' ? message : 'Нет ответа.');
    } catch {
      setResult('Не удалось получить ответ. Проверьте соединение.');
    } finally {
      clearTimeout(timer);
      setBusy(false);
    }
  }

  return (
    <LinearSurface margin="4px var(--margin-h, 16px)" padding={16} animItem>
      <details>
        <summary style={{ cursor: 'pointer' }}>НХТК AI · Помощь с учёбой</summary>
        <p>Каждый вопрос отправляется отдельно в Groq. Не указывай личные данные. ИИ может ошибаться и не видит расписание.</p>
        <textarea aria-label="Вопрос по учёбе" rows={3} maxLength={600}
          style={{ width: '100%', boxSizing: 'border-box', fontSize: 16, padding: 8 }}
          placeholder="Объясни интегралы простыми словами"
          value={question} disabled={busy} onChange={e => setQuestion(e.target.value)} />
        <button type="button" className="btn-outlined" disabled={busy || !question.trim()}
          onClick={ask}>Спросить</button>
        <div role="status" style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{result}</div>
      </details>
    </LinearSurface>
  );
}
