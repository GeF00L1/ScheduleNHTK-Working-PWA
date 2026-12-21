/**
 * Корневой компонент PWA (`NhtkScheduleApp` + `RootGate` + `MainShell` из `lib/ui/app.dart`):
 *  - компактная боковая панель `_LinearSidebar` на широких экранах (>= 700px);
 *  - лаконичная нижняя панель `_LinearBottomBar` на смартфонах (< 700px) с поддержкой Safe Areas;
 *  - плавные 140ms переходы между разделами через Anime.js (`useScreenTransition`).
 */

import { useRef, type ReactNode } from 'react';
import {
  Calendar,
  Sparkles,
  CalendarDays,
  CircleAlert,
  History,
  GraduationCap,
  RefreshCw,
  SlidersHorizontal,
  WifiOff,
} from 'lucide-react';
import {
  AppProvider,
  useApp,
  type NavTab,
} from '../state/AppContext';
import { LinearBadge, LinearSurface } from './components/LinearUi';
import { AnnouncementBanner } from './components/AnnouncementBanner';
import { useReleaseCheck } from './useReleaseCheck';
import { useScreenTransition } from './motion';
import { ChangesModal } from './screens/ChangesModal';
import { GroupPickScreen } from './screens/GroupPickScreen';
import { HomeScreen } from './screens/HomeScreen';
import { AssistantScreen } from './screens/AssistantScreen';
import { InstallTutorialScreen } from './screens/InstallTutorialScreen';
import { ScheduleScreen } from './screens/ScheduleScreen';
import { SettingsScreen } from './screens/SettingsScreen';
import { TeacherFlow } from './screens/TeacherScreens';

const NAV_ITEMS: readonly {
  id: NavTab;
  label: string;
  shortLabel: string;
  icon: (size: number) => ReactNode;
}[] = [
  {
    id: 'schedule',
    label: 'Расписание',
    shortLabel: 'Расписание',
    icon: (s) => <Calendar size={s} />,
  },
  {
    id: 'changes',
    label: 'Изменения',
    shortLabel: 'Изменения',
    icon: (s) => <History size={s} />,
  },
  {
    id: 'teachers',
    label: 'Педагоги',
    shortLabel: 'Педагоги',
    icon: (s) => <GraduationCap size={s} />,
  },
  {
    id: 'ai', label: 'НХТК AI', shortLabel: 'AI', icon: (s) => <Sparkles size={s} />,
  },
  {
    id: 'settings',
    label: 'Настройки',
    shortLabel: 'Настройки',
    icon: (s) => <SlidersHorizontal size={s} />,
  },
];

export function NhtkSchedulePwaApp() {
  return (
    <AppProvider>
      <RootGate />
    </AppProvider>
  );
}

function RootGate() {
  const {
    booting,
    bootError,
    retryBoot,
    group,
    activeTab,
    setActiveTab,
    groupPickerModalOpen,
    closeGroupPickerModal,
    changesModalOpen,
    closeChangesModal,
    toastMessage,
  } = useApp();

  if (booting) {
    return (
      <div
        style={{
          height: '100dvh',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          gap: '14px',
          background: 'var(--bg)',
        }}
      >
        <div
          style={{
            width: '40px',
            height: '40px',
            borderRadius: '8px',
            background: 'var(--surface)',
            border: '1px solid var(--border-strong)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: 'var(--accent)',
          }}
        >
          <CalendarDays size={19} />
        </div>
        <div style={{ fontSize: '14px', fontWeight: 600 }}>Расписание НХТК</div>
        <span className="spinner" />
      </div>
    );
  }

  if (bootError) {
    return (
      <div
        style={{
          height: '100dvh',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '24px',
        }}
      >
        <div style={{ maxWidth: '320px', width: '100%' }}>
          <LinearSurface padding="20px">
            <div style={{ textAlign: 'center' }}>
              <CircleAlert
                size={22}
                style={{ color: 'var(--status-danger)', marginBottom: '10px' }}
              />
              <div style={{ fontSize: '14px', fontWeight: 600 }}>
                Не удалось запустить приложение
              </div>
              <div
                style={{
                  fontSize: '12px',
                  color: 'var(--text-secondary)',
                  marginTop: '4px',
                }}
              >
                {bootError}
              </div>
              <div style={{ marginTop: '14px' }}>
                <button
                  type="button"
                  className="btn-filled"
                  onClick={retryBoot}
                >
                  <RefreshCw size={14} />
                  <span>Повторить</span>
                </button>
              </div>
            </div>
          </LinearSurface>
        </div>
      </div>
    );
  }

  return (
    <>
      {group ? <MainShell /> : activeTab === 'teachers' ? (
        <div className="app-shell"><main className="shell-main">
          <TeacherFlow onBack={() => setActiveTab('schedule')} />
        </main></div>
      ) : <GroupPickScreen />}

      {groupPickerModalOpen && (
        <GroupPickScreen fromSettings onClose={closeGroupPickerModal} />
      )}

      <ChangesModal open={changesModalOpen} onClose={closeChangesModal} />
      <AnnouncementBanner />

      {toastMessage && (
        <div className="linear-toast" role="status" aria-live="polite">
          <span>{toastMessage}</span>
        </div>
      )}
    </>
  );
}

function MainShell() {
  const {
    activeTab,
    setActiveTab,
    group,
    openGroupPickerModal,
    online,
    pwaStatus,
  } = useApp();

  const updates = useReleaseCheck();
  const updateAvailable = pwaStatus.swUpdateReady || updates.result?.hasNewerRelease;
  const mainRef = useRef<HTMLElement | null>(null);
  useScreenTransition(mainRef, activeTab);

  return (
    <div className="app-shell">
      {/* Боковая панель Linear на широких экранах (>= 700px) */}
      <aside className="linear-sidebar" aria-label="Основная навигация">
        <div className="sidebar-brand">
          <span className="brand-mark">
            <CalendarDays size={12.5} />
          </span>
          <span className="brand-title">НХТК</span>
          {group && (
            <LinearBadge
              label={group}
              tabularFigures
              title="Сменить учебную группу"
              onClick={openGroupPickerModal}
            />
          )}
        </div>

        <div className="sidebar-divider" />

        <nav className="sidebar-nav">
          {NAV_ITEMS.map((item) => {
            const active = item.id === activeTab;
            return (
              <button
                key={item.id}
                type="button"
                className={`sidebar-tile ${active ? 'active' : ''}`}
                onClick={() => setActiveTab(item.id)}
              >
                <span className="tile-icon">{item.icon(15)}</span>
                <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  {item.label}
                </span>
                {item.id === 'settings' && updateAvailable && (
                  <span
                    style={{
                      width: '6px',
                      height: '6px',
                      borderRadius: '50%',
                      background: 'var(--accent)',
                    }}
                  />
                )}
              </button>
            );
          })}
        </nav>

        <div className="sidebar-footer">
          {!online && (
            <LinearBadge
              icon={<WifiOff size={11} />}
              label="Офлайн-режим"
              foregroundColor="var(--status-warning)"
            />
          )}
        </div>
      </aside>

      {/* Активный экран */}
      <main className="shell-main" ref={mainRef}>
        {activeTab === 'changes' && <ChangesModal open />}
        {activeTab === 'home' && <HomeScreen />}
        {activeTab === 'schedule' && <ScheduleScreen />}
        {activeTab === 'teachers' && <TeacherFlow onBack={() => setActiveTab('schedule')} />}
        {activeTab === 'install' && <InstallTutorialScreen />}
        {activeTab === 'ai' && <AssistantScreen />}
        {activeTab === 'settings' && <SettingsScreen updates={updates} />}
      </main>

      {/* Компактная нижняя панель навигации на смартфонах (< 700px) */}
      <nav className="linear-bottom-bar" aria-label="Нижняя навигация">
        <div className="bottom-bar-inner">
          {NAV_ITEMS.map((item) => {
            const active = item.id === activeTab;
            return (
              <button
                key={item.id}
                type="button"
                aria-current={active ? "page" : undefined}
                aria-label={item.shortLabel}
                className={`bottom-bar-item ${active ? 'active' : ''}`}
                onClick={() => setActiveTab(item.id)}
              >
                <span className="bar-icon">
                  {item.icon(23)}
                  {item.id === 'settings' && updateAvailable && (
                    <span className="update-dot" title="Доступно обновление" />
                  )}
                </span>
                <span className="bottom-bar-label">{item.shortLabel}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
