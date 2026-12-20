/**
 * Контроллер жизненного цикла PWA:
 *  - захват события `beforeinstallprompt` для кнопки «Установить приложение»;
 *  - определение режима запуска (`standalone` / установлено / мобильная платформа);
 *  - регистрация и горячее обновление Service Worker (`SKIP_WAITING`).
 */

export interface BeforeInstallPromptEvent extends Event {
  readonly platforms: string[];
  readonly userChoice: Promise<{
    outcome: 'accepted' | 'dismissed';
    platform: string;
  }>;
  prompt(): Promise<void>;
}

export type DevicePlatform = 'android' | 'ios' | 'desktop';

export interface PwaStatus {
  isStandalone: boolean;
  canPromptInstall: boolean;
  installedJustNow: boolean;
  detectedPlatform: DevicePlatform;
  swRegistered: boolean;
  swUpdateReady: boolean;
  checkingSwUpdate: boolean;
}

export function detectDevicePlatform(): DevicePlatform {
  if (typeof navigator === 'undefined') return 'desktop';
  const ua = navigator.userAgent || '';
  const isIOS =
    /iPad|iPhone|iPod/i.test(ua) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  if (isIOS) return 'ios';
  if (/Android/i.test(ua)) return 'android';
  return 'desktop';
}

export function isRunningStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  const navStandalone = (navigator as Navigator & { standalone?: boolean }).standalone === true;
  const mediaStandalone =
    window.matchMedia?.('(display-mode: standalone)').matches ||
    window.matchMedia?.('(display-mode: fullscreen)').matches ||
    window.matchMedia?.('(display-mode: minimal-ui)').matches;
  return Boolean(navStandalone || mediaStandalone);
}

class PwaController {
  private deferredPrompt: BeforeInstallPromptEvent | null = null;
  private registration: ServiceWorkerRegistration | null = null;
  private waitingWorker: ServiceWorker | null = null;
  private listeners = new Set<() => void>();
  private initialized = false;

  private state: PwaStatus = {
    isStandalone: isRunningStandalone(),
    canPromptInstall: false,
    installedJustNow: false,
    detectedPlatform: detectDevicePlatform(),
    swRegistered: false,
    swUpdateReady: false,
    checkingSwUpdate: false,
  };

  init(): void {
    if (this.initialized || typeof window === 'undefined') return;
    this.initialized = true;

    this.state.isStandalone = isRunningStandalone();
    this.state.detectedPlatform = detectDevicePlatform();

    const mq = window.matchMedia?.('(display-mode: standalone)');
    mq?.addEventListener?.('change', (e) => {
      this.update({ isStandalone: e.matches });
    });

    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      this.deferredPrompt = e as BeforeInstallPromptEvent;
      this.update({ canPromptInstall: true });
    });

    window.addEventListener('appinstalled', () => {
      this.deferredPrompt = null;
      this.update({
        isStandalone: true,
        canPromptInstall: false,
        installedJustNow: true,
      });
    });

    this.registerServiceWorker();
  }

  private registerServiceWorker(): void {
    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) {
      return;
    }

    let controlled = Boolean(navigator.serviceWorker.controller);
    let refreshing = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!controlled) {
        controlled = true;
        return;
      }
      if (refreshing) return;
      refreshing = true;
      window.location.reload();
    });

    const register = () => {
      navigator.serviceWorker
        .register('./sw.js', { scope: './' })
        .then((reg) => {
          this.registration = reg;
          this.update({ swRegistered: true });

          if (reg.waiting) {
            this.waitingWorker = reg.waiting;
            this.update({ swUpdateReady: true });
          }

          reg.addEventListener('updatefound', () => {
            const installing = reg.installing;
            if (!installing) return;
            installing.addEventListener('statechange', () => {
              if (
                installing.state === 'installed' &&
                navigator.serviceWorker.controller
              ) {
                this.waitingWorker = installing;
                this.update({ swUpdateReady: true });
              }
            });
          });
        })
        .catch(() => {
          // В dev-среде без HTTPS или в тестах регистрация SW может быть недоступна.
        });
    };
    if (document.readyState === 'complete') register();
    else window.addEventListener('load', register, { once: true });
  }

  getStatus(): PwaStatus {
    return this.state;
  }

  subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  }

  private update(patch: Partial<PwaStatus>): void {
    this.state = { ...this.state, ...patch };
    for (const fn of this.listeners) {
      fn();
    }
  }

  async promptInstall(): Promise<'accepted' | 'dismissed' | 'unavailable'> {
    if (!this.deferredPrompt) return 'unavailable';
    try {
      await this.deferredPrompt.prompt();
      const choice = await this.deferredPrompt.userChoice;
      if (choice.outcome === 'accepted') {
        this.deferredPrompt = null;
        this.update({ canPromptInstall: false, installedJustNow: true });
      }
      return choice.outcome;
    } catch {
      return 'unavailable';
    }
  }

  async checkForSwUpdate(): Promise<boolean> {
    if (!this.registration) return false;
    this.update({ checkingSwUpdate: true });
    try {
      await this.registration.update();
      const hasWaiting = Boolean(this.registration.waiting);
      if (this.registration.waiting) {
        this.waitingWorker = this.registration.waiting;
      }
      this.update({ checkingSwUpdate: false, swUpdateReady: hasWaiting });
      return hasWaiting;
    } catch {
      this.update({ checkingSwUpdate: false });
      return false;
    }
  }

  applySwUpdate(): void {
    const worker = this.waitingWorker ?? this.registration?.waiting;
    if (worker) {
      worker.postMessage({ type: 'SKIP_WAITING' });
    } else {
      window.location.reload();
    }
  }
}

export const pwaController = new PwaController();
