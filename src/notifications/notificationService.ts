/**
 * Веб-аналог `NotificationService` (`lib/notifications/notification_service.dart`):
 * использует стандартный Web Notifications API и Service Worker `showNotification`
 * для напоминаний до начала пары и уведомлений об изменениях расписания.
 */

import { hhmm } from '../core/ruDates';
import { collegeTime } from '../core/tz';
import { changeKindTitle, type ChangeRecord, type Lesson } from '../schedule/models';
import type { AppSettingsData } from '../storage/settings';

export type BrowserNotificationSupport =
  | 'granted'
  | 'default'
  | 'denied'
  | 'unsupported';

class WebNotificationService {
  private timers: ReturnType<typeof setTimeout>[] = [];

  getSupportState(): BrowserNotificationSupport {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      return 'unsupported';
    }
    return Notification.permission;
  }

  async requestPermission(): Promise<BrowserNotificationSupport> {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      return 'unsupported';
    }
    try {
      const result = await Notification.requestPermission();
      return result;
    } catch {
      return Notification.permission;
    }
  }

  async showNotification(
    title: string,
    body: string,
    tag?: string,
  ): Promise<boolean> {
    if (this.getSupportState() !== 'granted') return false;

    try {
      if ('serviceWorker' in navigator) {
        const reg = await navigator.serviceWorker.getRegistration();
        if (reg?.showNotification) {
          await reg.showNotification(title, {
            body,
            tag: tag ?? `nhtk-${Date.now()}`,
            icon: './icons/icon-192.png',
            badge: './icons/icon-192.png',
          });
          return true;
        }
      }
      new Notification(title, {
        body,
        tag: tag ?? `nhtk-${Date.now()}`,
        icon: './icons/icon-192.png',
      });
      return true;
    } catch {
      return false;
    }
  }

  cancelAll(): void {
    for (const timer of this.timers) {
      clearTimeout(timer);
    }
    this.timers = [];
  }

  /** Планирует напоминания о предстоящих занятиях в пределах текущих 24 часов работы приложения. */
  refreshReminders(params: {
    upcoming: Lesson[];
    remindMinutesBefore: number;
    nowMs: number;
  }): void {
    this.cancelAll();
    if (this.getSupportState() !== 'granted') return;

    const { upcoming, remindMinutesBefore, nowMs } = params;
    const maxHorizonMs = 24 * 3600_000;

    for (const lesson of upcoming) {
      const fireMs = lesson.startMs - remindMinutesBefore * 60_000;
      const delayMs = fireMs - nowMs;
      if (delayMs <= 0 || delayMs > maxHorizonMs) continue;

      const start = collegeTime(lesson.startMs);
      const timeStr = hhmm(start.hour, start.minute);
      const rooms = lesson.roomsText ? `, ауд. ${lesson.roomsText}` : '';
      const body = `${lesson.subject}${rooms} — начало в ${timeStr}`;

      const timer = setTimeout(() => {
        void this.showNotification(
          'Скоро занятие',
          body,
          `lesson-${lesson.startMs}`,
        );
      }, delayMs);
      this.timers.push(timer);
    }
  }

  /** Отправляет уведомления об изменениях расписания с учётом пользовательских фильтров. */
  async notifyChanges(
    changes: ChangeRecord[],
    settings: AppSettingsData,
  ): Promise<void> {
    if (!settings.notificationsEnabled || this.getSupportState() !== 'granted') {
      return;
    }

    const allowed = changes.filter((c) => {
      switch (c.kind) {
        case 'roomChanged':
          return settings.notifyRoomChange;
        case 'timeChanged':
          return settings.notifyTimeChange;
        case 'subjectChanged':
          return settings.notifySubjectChange;
        case 'teachersChanged':
          return settings.notifyTeachersChange;
        case 'added':
          return settings.notifyAdded;
        case 'removed':
          return settings.notifyRemoved;
      }
    });

    for (const c of allowed) {
      const body = c.oldText ? `${c.oldText}\n→ ${c.newText}` : c.newText;
      await this.showNotification(
        changeKindTitle(c.kind),
        body,
        `change-${c.detectedMs}-${c.lessonStartMs}`,
      );
    }
  }
}

export const notificationService = new WebNotificationService();
