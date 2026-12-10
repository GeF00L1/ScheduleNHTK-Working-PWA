/**
 * Проверка обновлений PWA и мобильных сборок на GitHub Releases.
 * Порт `lib/update/app_version.dart` и `lib/update/update_service.dart`.
 */

import { AppConstants } from '../core/constants';
import { pwaController } from '../pwa/pwaController';

export interface ParsedVersion {
  major: number;
  minor: number;
  patch: number;
  build: number;
  semver: string;
  humanLabel: string;
}

export function parseVersion(raw: string): ParsedVersion | null {
  const m = raw.match(/v?(\d+)\.(\d+)\.(\d+)(?:\+(\d+))?/i);
  if (!m) return null;
  const major = Number(m[1]);
  const minor = Number(m[2]);
  const patch = Number(m[3]);
  const build = m[4] ? Number(m[4]) : 0;
  const semver = `${major}.${minor}.${patch}`;
  const humanLabel = build > 0 ? `${semver} (сборка ${build})` : semver;
  return { major, minor, patch, build, semver, humanLabel };
}

export function compareVersions(a: ParsedVersion, b: ParsedVersion): number {
  if (a.major !== b.major) return a.major - b.major;
  if (a.minor !== b.minor) return a.minor - b.minor;
  if (a.patch !== b.patch) return a.patch - b.patch;
  return a.build - b.build;
}

export interface ReleaseAssetSummary {
  version: ParsedVersion;
  htmlUrl: string;
  apkUrl?: string;
  apkSizeLabel?: string;
  ipaUrl?: string;
  ipaSizeLabel?: string;
  notes?: string;
}

function formatSizeMb(bytes: unknown): string | undefined {
  if (typeof bytes !== 'number' || bytes <= 0) return undefined;
  return `${(bytes / (1024 * 1024)).toFixed(1)} МБ`;
}

export async function checkAllUpdates(): Promise<{
  installedVersion: ParsedVersion;
  swUpdateReady: boolean;
  latestRelease: ReleaseAssetSummary | null;
  hasNewerRelease: boolean;
}> {
  const installedVersion =
    parseVersion(AppConstants.appVersion) ?? {
      major: 1,
      minor: 5,
      patch: 0,
      build: 7,
      semver: '1.5.0',
      humanLabel: '1.5.0 (сборка 7)',
    };

  const swUpdateReady = await pwaController.checkForSwUpdate();

  let latestRelease: ReleaseAssetSummary | null = null;
  try {
    const res = await fetch(
      `${AppConstants.githubApiBaseUrl}/repos/${AppConstants.githubOwner}/${AppConstants.githubRepo}/releases?per_page=5`,
      {
        headers: { Accept: 'application/vnd.github+json' },
      },
    );
    if (res.ok) {
      const data = (await res.json()) as unknown;
      if (Array.isArray(data)) {
        for (const item of data) {
          if (!item || typeof item !== 'object') continue;
          const rec = item as Record<string, unknown>;
          if (rec.draft === true) continue;
          const v =
            parseVersion(String(rec.tag_name ?? '')) ??
            parseVersion(String(rec.name ?? ''));
          if (!v) continue;

          let apkUrl: string | undefined;
          let apkSizeLabel: string | undefined;
          let ipaUrl: string | undefined;
          let ipaSizeLabel: string | undefined;
          if (Array.isArray(rec.assets)) {
            for (const a of rec.assets) {
              if (!a || typeof a !== 'object') continue;
              const asset = a as Record<string, unknown>;
              const name = String(asset.name ?? '').toLowerCase();
              const url = String(asset.browser_download_url ?? '');
              if (name.endsWith('.apk') && url) {
                apkUrl = url;
                apkSizeLabel = formatSizeMb(asset.size);
              } else if (name.endsWith('.ipa') && url) {
                ipaUrl = url;
                ipaSizeLabel = formatSizeMb(asset.size);
              }
            }
          }

          const candidate: ReleaseAssetSummary = {
            version: v,
            htmlUrl: String(rec.html_url ?? AppConstants.githubWebRepoUrl),
            apkUrl,
            apkSizeLabel,
            ipaUrl,
            ipaSizeLabel,
            notes:
              typeof rec.body === 'string' && rec.body.trim()
                ? rec.body.trim()
                : undefined,
          };

          if (
            !latestRelease ||
            compareVersions(candidate.version, latestRelease.version) > 0
          ) {
            latestRelease = candidate;
          }
        }
      }
    }
  } catch {
    // Отсутствие доступа к GitHub API не мешает работе PWA и Service Worker.
  }

  const hasNewerRelease = Boolean(
    latestRelease && compareVersions(latestRelease.version, installedVersion) > 0,
  );

  return {
    installedVersion,
    swUpdateReady: swUpdateReady || pwaController.getStatus().swUpdateReady,
    latestRelease,
    hasNewerRelease,
  };
}
