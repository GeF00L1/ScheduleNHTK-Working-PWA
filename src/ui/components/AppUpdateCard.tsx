import { CircleAlert, ExternalLink, Package, PackageCheck, RefreshCw, Sparkles } from 'lucide-react';
import { AppConstants } from '../../core/constants';
import { pwaController } from '../../pwa/pwaController';
import { useApp } from '../../state/AppContext';
import type { ReleaseCheck } from '../useReleaseCheck';
import { LinearSurface } from './LinearUi';

function formatPublishedAt(raw: string | null): string | null {
  if (!raw) return null;
  const date = new Date(raw);
  return Number.isNaN(date.getTime()) ? null : new Intl.DateTimeFormat('ru-RU', { dateStyle: 'medium' }).format(date);
}

export function AppUpdateCard({ updates }: { updates: ReleaseCheck }) {
  const { pwaStatus } = useApp();
  const { result, checking, failed, check } = updates;
  const latestRelease = result?.latestRelease;
  const hasNewerRelease = result?.hasNewerRelease;
  const hasUpdate = pwaStatus.swUpdateReady || hasNewerRelease;
  const phase = checking ? 'checking' : failed ? 'error' : result ? 'upToDate' : 'idle';

  const publishedAt = formatPublishedAt(latestRelease?.publishedAt ?? null);
  return (
    <LinearSurface
      margin="4px var(--margin-h, 16px)"
      padding="14px"
      borderColor={hasUpdate ? 'var(--accent-border)' : undefined}
      leftStripeColor={hasUpdate ? 'var(--accent)' : undefined}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        {phase === 'checking' ? <span className="spinner" /> : hasUpdate ? <Sparkles size={18} style={{ color: 'var(--accent)' }} /> : phase === 'upToDate' ? <PackageCheck size={18} style={{ color: 'var(--status-live)' }} /> : phase === 'error' ? <CircleAlert size={18} style={{ color: 'var(--status-danger)' }} /> : <Package size={18} style={{ color: 'var(--text-secondary)' }} />}
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: 13, fontWeight: 600 }}>Обновление приложения</div>
          <div className="tabular" style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 1 }}>
            PWA {AppConstants.appVersionName} (сборка {AppConstants.appBuildNumber})
          </div>
        </div>
      </div>

      <div style={{ marginTop: 10, fontSize: 12 }}>
        {pwaStatus.swUpdateReady ? (
          <span style={{ color: 'var(--accent)', fontWeight: 600 }}>
            Доступно обновление веб-приложения.
          </span>
        ) : phase === 'error' ? (
          <span role="alert">Не удалось проверить версию. Повторите позже.</span>
        ) : phase === 'checking' ? (
          <span style={{ color: 'var(--text-secondary)' }}>Проверяем стабильный релиз основного приложения…</span>
        ) : hasNewerRelease && latestRelease ? (
          <span style={{ color: 'var(--accent)', fontWeight: 600 }}>Новая версия мобильного приложения {latestRelease.version.humanLabel}</span>
        ) : phase === 'upToDate' ? (
          <span style={{ color: 'var(--status-live)' }}>Новой стабильной версии пока нет.</span>
        ) : (
          <span style={{ color: 'var(--text-secondary)' }}>Версии сайта и мобильного приложения проверяются автоматически.</span>
        )}
      </div>

      {latestRelease && hasNewerRelease && (
        <div style={{ marginTop: 8, padding: 10, borderRadius: 6, background: 'var(--elevated)', border: '1px solid var(--border-subtle)', color: 'var(--text-secondary)', fontSize: 12 }}>
          <div>Опубликован: {publishedAt ?? 'дата не указана'}</div>
          {latestRelease.notes && (
            <details style={{ marginTop: 6 }}>
              <summary style={{ cursor: 'pointer' }}>Что нового</summary>
              <div style={{ whiteSpace: 'pre-line', overflowWrap: 'anywhere' }}>
                {latestRelease.notes.replace(/^#{1,6}\s+/gm, '')}
              </div>
            </details>
          )}
        </div>
      )}

      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, marginTop: 12 }}>
        {pwaStatus.swUpdateReady && (
          <button type="button" className="btn-filled" onClick={() => pwaController.applySwUpdate()}>
            <RefreshCw size={14} /><span>Обновить веб-приложение</span>
          </button>
        )}
        <button type="button" className="btn-outlined" disabled={phase === 'checking'} onClick={() => void check(true)}>
          {phase === 'checking' ? <span className="spinner" style={{ width: 13, height: 13 }} /> : <RefreshCw size={13.5} />}
          <span>Проверить версию</span>
        </button>
        {hasNewerRelease && latestRelease && (
          <a className="btn-text" href={latestRelease.htmlUrl} target="_blank" rel="noopener noreferrer">
            <ExternalLink size={13.5} /><span>Открыть релиз {latestRelease.version.humanLabel}</span>
          </a>
        )}
      </div>
    </LinearSurface>
  );
}
