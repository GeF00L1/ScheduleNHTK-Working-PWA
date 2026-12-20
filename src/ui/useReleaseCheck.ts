import { useCallback, useEffect, useRef, useState } from 'react';
import {
  checkAllUpdates,
  RELEASE_CHECK_INTERVAL_MS,
  type ReleaseCheckResult,
} from '../update/updateService';

/** Одна проверка для индикатора настроек и карточки версии. */
export function useReleaseCheck() {
  const [result, setResult] = useState<ReleaseCheckResult | null>(null);
  const [checking, setChecking] = useState(false);
  const [failed, setFailed] = useState(false);
  const mounted = useRef(false);
  const running = useRef(false);

  const check = useCallback(async (force = false) => {
    if (running.current) return;
    running.current = true;
    setChecking(true);
    try {
      const next = await checkAllUpdates(force);
      if (!mounted.current) return;
      setResult(next);
      setFailed(!next.latestRelease || (force && next.fromCache));
    } catch {
      if (mounted.current) setFailed(true);
    } finally {
      running.current = false;
      if (mounted.current) setChecking(false);
    }
  }, []);

  useEffect(() => {
    mounted.current = true;
    const onVisible = () => {
      if (document.visibilityState === 'visible') void check();
    };
    void check();
    const timer = window.setInterval(onVisible, RELEASE_CHECK_INTERVAL_MS);
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('online', onVisible);
    return () => {
      mounted.current = false;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('online', onVisible);
    };
  }, [check]);

  return { result, checking, failed, check };
}

export type ReleaseCheck = ReturnType<typeof useReleaseCheck>;
