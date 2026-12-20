import { useCallback, useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { appDb } from '../../storage/db';
import { checkAllUpdates, RELEASE_CHECK_INTERVAL_MS, type ReleaseAssetSummary } from '../../update/updateService';
import { LinearSurface } from './LinearUi';

const DISMISSED_KEY = 'github-release:dismissed:v1';
const LAST_INSTALLED_KEY = 'github-release:lastInstalledVersion:v1';

function publishedDate(value: string | null): string {
  if (!value) return 'дата не указана';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'дата не указана' : new Intl.DateTimeFormat('ru-RU', { dateStyle: 'medium' }).format(date);
}

export function ReleaseNoticeBanner() {
  const [release, setRelease] = useState<ReleaseAssetSummary | null>(null);
  const [updatedLabel, setUpdatedLabel] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    const result = await checkAllUpdates();
    const current = result.installedVersion.semver + (result.installedVersion.build ? `+${result.installedVersion.build}` : '');
    const previous = await appDb.getSyncValue(LAST_INSTALLED_KEY);
    if (previous && previous !== current) {
      const priorDismissed = await appDb.getSyncValue(DISMISSED_KEY);
      const updateNotice = `updated:${current}`;
      if (priorDismissed !== updateNotice) {
        setUpdatedLabel(current);
      }
    }
    await appDb.setSyncValue(LAST_INSTALLED_KEY, current);

    if (result.hasNewerRelease && result.latestRelease) {
      const key = `release:${result.latestRelease.version.semver}+${result.latestRelease.version.build}`;
      const dismissed = await appDb.getSyncValue(DISMISSED_KEY);
      if (dismissed !== key) setRelease(result.latestRelease);
      else setRelease(null);
    } else {
      setRelease(null);
    }
  }, []);

  useEffect(() => {
    void refresh();
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') void refresh();
    }, RELEASE_CHECK_INTERVAL_MS);
    const onVisible = () => {
      if (document.visibilityState === 'visible') void refresh();
    };
    window.addEventListener('focus', onVisible);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', onVisible);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [refresh]);

  const dismiss = async (key: string) => {
    await appDb.setSyncValue(DISMISSED_KEY, key);
    if (key.startsWith('updated:')) setUpdatedLabel(null);
    else setRelease(null);
  };

  if (!release && !updatedLabel) return null;
  const releaseKey = release ? `release:${release.version.semver}+${release.version.build}` : '';
  return (
    <div style={{ position: 'fixed', zIndex: 999, bottom: 'calc(82px + env(safe-area-inset-bottom, 0px))', maxHeight: '35dvh', overflowY: 'auto', right: 12, width: 'min(440px, calc(100vw - 24px))', display: 'grid', gap: 8 }}>
      {updatedLabel && (
        <LinearSurface padding="12px 14px" style={{ borderLeft: '3px solid var(--status-live)' }}>
          <div style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>
            <div style={{ flex: 1, fontSize: 13 }}><strong>Приложение обновлено до {updatedLabel}</strong><div style={{ marginTop: 3, color: 'var(--text-secondary)', fontSize: 12 }}>Версия изменилась относительно сохранённой предыдущей сборки.</div></div>
            <button type="button" className="icon-btn" aria-label="Закрыть уведомление об обновлении" onClick={() => void dismiss(`updated:${updatedLabel}`)}><X size={15} /></button>
          </div>
        </LinearSurface>
      )}
      {release && (
        <LinearSurface padding="12px 14px" style={{ borderLeft: '3px solid var(--accent)' }}>
          <div style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 13, fontWeight: 650 }}>Новая версия мобильного приложения {release.version.humanLabel}</div>
              <div style={{ marginTop: 3, color: 'var(--text-secondary)', fontSize: 12 }}>Опубликована {publishedDate(release.publishedAt)}</div>
              {release.notes && <div style={{ marginTop: 6, color: 'var(--text-secondary)', fontSize: 12, whiteSpace: 'pre-wrap', maxHeight: 120, overflow: 'auto' }}>{release.notes}</div>}
              <a href={release.htmlUrl} target="_blank" rel="noopener noreferrer" style={{ display: 'inline-block', marginTop: 7, fontSize: 12 }}>Открыть релиз на GitHub</a>
            </div>
            <button type="button" className="icon-btn" aria-label="Скрыть уведомление о версии" onClick={() => void dismiss(releaseKey)}><X size={15} /></button>
          </div>
        </LinearSurface>
      )}
    </div>
  );
}
