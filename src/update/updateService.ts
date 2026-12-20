/** Проверка стабильного релиза основного приложения и обновления Service Worker PWA. */

import { AppConstants } from '../core/constants';
import { pwaController } from '../pwa/pwaController';
import { appDb } from '../storage/db';

export const RELEASE_CHECK_INTERVAL_MS = 60 * 60_000;
const RELEASE_CACHE_KEY = 'github-release:main-app:cache:v1';
const RELEASE_ETAG_KEY = 'github-release:main-app:etag:v1';
const RELEASE_CHECKED_KEY = 'github-release:main-app:checkedAt:v1';

export interface ParsedVersion {
  major: number;
  minor: number;
  patch: number;
  build: number;
  semver: string;
  humanLabel: string;
}

export function parseVersion(raw: string): ParsedVersion | null {
  const m = raw.trim().match(/^v?(\d+)\.(\d+)\.(\d+)(?:\+(\d+))?$/i);
  if (!m) return null;
  const major = Number(m[1]);
  const minor = Number(m[2]);
  const patch = Number(m[3]);
  const build = m[4] ? Number(m[4]) : 0;
  const semver = `${major}.${minor}.${patch}`;
  const humanLabel = m[4] ? `${semver} (сборка ${build})` : semver;
  return { major, minor, patch, build, semver, humanLabel };
}

export function compareVersions(a: ParsedVersion, b: ParsedVersion): number {
  return a.major - b.major || a.minor - b.minor || a.patch - b.patch || a.build - b.build;
}

export interface ReleaseAssetSummary {
  version: ParsedVersion;
  htmlUrl: string;
  publishedAt: string | null;
  notes?: string;
}

export function parseStableRelease(value: unknown): ReleaseAssetSummary | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const item = value as Record<string, unknown>;
  if (item.draft === true || item.prerelease === true) return null;
  const version = parseVersion(String(item.tag_name ?? ''));
  const htmlUrl = typeof item.html_url === 'string' ? item.html_url : '';
  const url = (() => {
    try { return new URL(htmlUrl); } catch { return null; }
  })();
  if (!version || !url || url.protocol !== 'https:' || url.hostname !== 'github.com') return null;
  const publishedAt = typeof item.published_at === 'string' && Number.isFinite(Date.parse(item.published_at))
    ? item.published_at
    : null;
  return {
    version,
    htmlUrl: url.toString(),
    publishedAt,
    notes: typeof item.body === 'string' && item.body.trim() ? item.body.trim() : undefined,
  };
}

export interface ReleaseCheckResult {
  installedVersion: ParsedVersion;
  swUpdateReady: boolean;
  latestRelease: ReleaseAssetSummary | null;
  hasNewerRelease: boolean;
  checkedAt: number;
  fromCache: boolean;
}

function installedVersion(): ParsedVersion {
  return parseVersion(AppConstants.appVersion) ?? {
    major: 1,
    minor: 5,
    patch: 0,
    build: 7,
    semver: '1.5.0',
    humanLabel: '1.5.0 (сборка 7)',
  };
}

async function fetchLatestRelease(force: boolean): Promise<{ release: ReleaseAssetSummary | null; checkedAt: number; fromCache: boolean }> {
  const now = Date.now();
  const [cacheRaw, checkedAtRaw, etag] = await Promise.all([
    appDb.getSyncValue(RELEASE_CACHE_KEY),
    appDb.getSyncValue(RELEASE_CHECKED_KEY),
    appDb.getSyncValue(RELEASE_ETAG_KEY),
  ]);
  let cached: ReleaseAssetSummary | null = null;
  try { if (cacheRaw && cacheRaw !== 'null') cached = parseStableRelease(JSON.parse(cacheRaw)); } catch { cached = null; }
  const checkedAt = Number(checkedAtRaw ?? 0);
  if (!force && now - checkedAt < RELEASE_CHECK_INTERVAL_MS) {
    return { release: cached, checkedAt, fromCache: true };
  }
  try {
    const headers = new Headers({ Accept: 'application/vnd.github+json' });
    if (etag) headers.set('If-None-Match', etag);
    const response = await fetch(
      `${AppConstants.githubApiBaseUrl}/repos/${AppConstants.githubOwner}/${AppConstants.githubRepo}/releases/latest`,
      { headers },
    );
    if (response.status === 304) {
      await appDb.setSyncValue(RELEASE_CHECKED_KEY, String(now));
      return { release: cached, checkedAt: now, fromCache: false };
    }
    if (response.status === 404) {
      await appDb.setSyncValue(RELEASE_CHECKED_KEY, String(now));
      await appDb.setSyncValue(RELEASE_CACHE_KEY, 'null');
      return { release: null, checkedAt: now, fromCache: false };
    }
    if (!response.ok) throw new Error(`GitHub API ${response.status}`);
    const raw = await response.json();
    const release = parseStableRelease(raw);
    await Promise.all([
      appDb.setSyncValue(RELEASE_CACHE_KEY, JSON.stringify(raw)),
      appDb.setSyncValue(RELEASE_ETAG_KEY, response.headers.get('etag') ?? ''),
      appDb.setSyncValue(RELEASE_CHECKED_KEY, String(now)),
    ]);
    return { release, checkedAt: now, fromCache: false };
  } catch {
    // Сеть/API недоступны: отдать последний сохранённый релиз без навязчивой ошибки.
    await appDb.setSyncValue(RELEASE_CHECKED_KEY, String(now));
    return { release: cached, checkedAt: now, fromCache: true };
  }
}

export async function checkAllUpdates(force = false): Promise<ReleaseCheckResult> {
  const current = installedVersion();
  const releaseResult = await fetchLatestRelease(force);
  let swUpdateReady = false;
  try {
    swUpdateReady = await pwaController.checkForSwUpdate();
  } catch {
    swUpdateReady = pwaController.getStatus().swUpdateReady;
  }
  return {
    installedVersion: current,
    swUpdateReady: swUpdateReady || pwaController.getStatus().swUpdateReady,
    latestRelease: releaseResult.release,
    hasNewerRelease: Boolean(releaseResult.release && compareVersions(releaseResult.release.version, current) > 0),
    checkedAt: releaseResult.checkedAt,
    fromCache: releaseResult.fromCache,
  };
}
