/**
 * Карточка обновлений приложения в стиле Linear (веб-эквивалент `lib/ui/widgets/app_update_card.dart`):
 * проверяет как обновления Service Worker самой PWA, так и релизы в GitHub Releases
 * (включая прямые ссылки на Android APK и iOS IPA).
 */

import { useState } from 'react';
import {
  CircleAlert,
  Download,
  ExternalLink,
  Package,
  PackageCheck,
  RefreshCw,
  Sparkles,
} from 'lucide-react';
import { AppConstants } from '../../core/constants';
import { pwaController } from '../../pwa/pwaController';
import { useApp } from '../../state/AppContext';
import {
  checkAllUpdates,
  type ReleaseAssetSummary,
} from '../../update/updateService';
import { LinearSurface } from './LinearUi';

export function AppUpdateCard() {
  const { pwaStatus } = useApp();
  const [phase, setPhase] = useState<'idle' | 'checking' | 'upToDate' | 'updateAvailable' | 'error'>(
    pwaStatus.swUpdateReady ? 'updateAvailable' : 'idle',
  );
  const [latestRelease, setLatestRelease] = useState<ReleaseAssetSummary | null>(null);
  const [hasNewerRelease, setHasNewerRelease] = useState(false);

  const hasUpdate = pwaStatus.swUpdateReady || hasNewerRelease;

  async function handleCheck() {
    setPhase('checking');
    try {
      const res = await checkAllUpdates();
      setLatestRelease(res.latestRelease);
      setHasNewerRelease(res.hasNewerRelease);
      if (res.swUpdateReady || res.hasNewerRelease) {
        setPhase('updateAvailable');
      } else {
        setPhase('upToDate');
      }
    } catch {
      setPhase('error');
    }
  }

  return (
    <LinearSurface
      margin="4px var(--margin-h, 16px)"
      padding="14px"
      borderColor={hasUpdate ? 'var(--accent-border)' : undefined}
      leftStripeColor={hasUpdate ? 'var(--accent)' : undefined}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
        {phase === 'checking' ? (
          <span className="spinner" />
        ) : hasUpdate ? (
          <Sparkles size={18} style={{ color: 'var(--accent)', flexShrink: 0 }} />
        ) : phase === 'upToDate' ? (
          <PackageCheck
            size={18}
            style={{ color: 'var(--status-live)', flexShrink: 0 }}
          />
        ) : phase === 'error' ? (
          <CircleAlert
            size={18}
            style={{ color: 'var(--status-danger)', flexShrink: 0 }}
          />
        ) : (
          <Package
            size={18}
            style={{ color: 'var(--text-secondary)', flexShrink: 0 }}
          />
        )}

        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: '13px', fontWeight: 600 }}>
            Обновление приложения
          </div>
          <div
            className="tabular"
            style={{
              fontSize: '12px',
              color: 'var(--text-secondary)',
              marginTop: '1px',
            }}
          >
            Установлена версия {AppConstants.appVersionName} (сборка{' '}
            {AppConstants.appBuildNumber})
          </div>
        </div>
      </div>

      <div style={{ marginTop: '10px', fontSize: '12px' }}>
        {pwaStatus.swUpdateReady ? (
          <span style={{ color: 'var(--accent)', fontWeight: 600 }}>
            Загружена новая веб-версия PWA — нажмите «Обновить сейчас», чтобы
            применить изменения без потери сохранённого расписания.
          </span>
        ) : phase === 'checking' ? (
          <span style={{ color: 'var(--text-secondary)' }}>
            Проверяем обновления Service Worker и GitHub Releases…
          </span>
        ) : hasNewerRelease && latestRelease ? (
          <span style={{ color: 'var(--accent)', fontWeight: 600 }}>
            Доступна новая сборка {latestRelease.version.humanLabel}
          </span>
        ) : phase === 'upToDate' ? (
          <span style={{ color: 'var(--status-live)', fontWeight: 500 }}>
            У вас установлена актуальная последняя версия приложения.
          </span>
        ) : phase === 'error' ? (
          <span style={{ color: 'var(--status-danger)' }}>
            Не удалось проверить сервер обновлений. Проверьте интернет-соединение.
          </span>
        ) : (
          <span style={{ color: 'var(--text-secondary)' }}>
            Проверьте выход новой версии PWA и свежих пакетов в один клик.
          </span>
        )}
      </div>

      {latestRelease?.notes && (
        <div
          style={{
            marginTop: '8px',
            padding: '10px',
            borderRadius: '6px',
            background: 'var(--elevated)',
            border: '1px solid var(--border-subtle)',
            color: 'var(--text-secondary)',
            fontSize: '12px',
            whiteSpace: 'pre-line',
            maxHeight: '110px',
            overflowY: 'auto',
          }}
        >
          {latestRelease.notes}
        </div>
      )}

      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          gap: '8px',
          marginTop: '12px',
        }}
      >
        {pwaStatus.swUpdateReady && (
          <button
            type="button"
            className="btn-filled"
            onClick={() => pwaController.applySwUpdate()}
          >
            <Download size={14} />
            <span>Обновить сейчас</span>
          </button>
        )}

        <button
          type="button"
          className="btn-outlined"
          disabled={phase === 'checking'}
          onClick={() => void handleCheck()}
        >
          {phase === 'checking' ? (
            <span className="spinner" style={{ width: '13px', height: '13px' }} />
          ) : (
            <RefreshCw size={13.5} />
          )}
          <span>Проверить обновления</span>
        </button>

        {latestRelease?.apkUrl && (
          <a
            className="btn-text"
            href={latestRelease.apkUrl}
            target="_blank"
            rel="noopener noreferrer"
          >
            <ExternalLink size={13.5} />
            <span>
              Android APK
              {latestRelease.apkSizeLabel ? ` (${latestRelease.apkSizeLabel})` : ''}
            </span>
          </a>
        )}

        {latestRelease?.ipaUrl && (
          <a
            className="btn-text"
            href={latestRelease.ipaUrl}
            target="_blank"
            rel="noopener noreferrer"
          >
            <ExternalLink size={13.5} />
            <span>
              iOS IPA
              {latestRelease.ipaSizeLabel ? ` (${latestRelease.ipaSizeLabel})` : ''}
            </span>
          </a>
        )}
      </div>
    </LinearSurface>
  );
}
