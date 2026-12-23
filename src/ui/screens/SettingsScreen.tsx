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
import { PageHeading } from '../components/PageHeading';
import { DesignIcon } from '../components/DesignIcon';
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
      <div className="screen-scroll campus-page settings-page" ref={scrollRef}>
        <div className="responsive-body">
          <PageHeading caption="Расписание НХТК" title="Настройки" action={
            <button className="round-action" aria-label="История изменений расписания" onClick={openChangesModal}>
              <History size={21}/>
            </button>
          }/>
          <section className="settings-group">
            <div className="settings-line">
              <span className="now-tag"><Users size={16}/>Моя группа</span>
              <button type="button" onClick={openGroupPickerModal}>
                Сменить <DesignIcon name="arrow" size={18}/>
              </button>
            </div>
            <strong>{group ?? 'Не выбрана'}</strong>
            <div className="settings-line sync-line">
              {lastSync.ok ? <Cloud size={21}/> : <CloudOff size={21}/>}
              <div>Расписание и объявления<small>{lastSyncSubtitle}</small></div>
              <button type="button" disabled={syncRunning} aria-label="Обновить расписание и объявления" onClick={() => {
                window.dispatchEvent(new Event('nhtk:refresh-notices'));
                void runSync({ force: true });
              }}>
                {syncRunning ? <span className="spinner"/> : <RefreshCw size={20}/>}
              </button>
            </div>
          </section>
          <SectionTitle title="Основные" />
          <LinearSurface margin="4px var(--margin-h, 16px)" padding={0} animItem>
            <SettingsRow
              icon={<Clock size={15.5} />}
              title="Расписание"
              subtitle="Автообновление"
              trailing={
                <LinearDropdown<SyncInterval>
                  ariaLabel="Периодичность проверки расписания"
                  value={settings.syncInterval}
                  options={SYNC_INTERVAL_OPTIONS.map((o) => ({
                    value: o.value,
                    label: o.title,
                    selectedLabel: o.minutes === null ? 'При запуске' : o.minutes + ' мин',
                    subtitle: o.subtitle,
                  }))}
                  onChange={setSyncInterval}
                />
              }
            />
          </LinearSurface>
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
              title="Оформление"
              subtitle="Тема интерфейса"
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
              title="Все уведомления"
              subtitle="Объявления и изменения"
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
                  title="Напоминание"
                  subtitle={
                    notifPerm === 'granted'
                      ? 'Разрешение браузера предоставлено'
                      : notifPerm === 'denied'
                        ? 'Доступ к уведомлениям заблокирован в браузере'
                        : notifPerm === 'unsupported'
                          ? 'Для push-уведомлений на iOS добавьте сайт на экран «Домой»'
                          : 'Разрешите показ уведомлений в браузере'
                  }
                  trailing={
                    <div className="notification-controls">
                      {notifPerm === 'default' && (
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
  return <h2 className="settings-section">{title}</h2>;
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
      {icon && <span className="settings-icon">{icon}</span>}
      <div className="settings-text">
        {title}
        {subtitle && <small>{subtitle}</small>}
      </div>
      {trailing && <div className="settings-trailing">{trailing}</div>}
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
