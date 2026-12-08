import type { AppSettings, MaskCard } from '../types/models';
import { computeCountsForMaskCards } from './fsrs';

export type NotificationPermissionStatus = 'granted' | 'denied' | 'default' | 'unsupported';

const PILEUP_COOLDOWN_MS = 4 * 60 * 60 * 1000; // Prevent repeated alerts within 4 hours

export function getNotificationPermission(): NotificationPermissionStatus {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  return Notification.permission;
}

export async function requestNotificationPermission(): Promise<NotificationPermissionStatus> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  if (Notification.permission === 'granted') return 'granted';
  try {
    const result = await Notification.requestPermission();
    return result;
  } catch {
    return Notification.permission;
  }
}

export async function showSecondQuestNotification(options: {
  title: string;
  body: string;
  tag?: string;
}): Promise<boolean> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return false;
  }
  if (Notification.permission !== 'granted') {
    return false;
  }

  const notificationData = {
    body: options.body,
    icon: './pwa-192x192.png',
    badge: './pwa-192x192.png',
    tag: options.tag ?? 'second-quest-pileup',
    renotify: true,
    data: { url: './' },
  };

  // Prefer Service Worker showNotification (required on Android Chrome / Samsung Internet PWAs)
  if ('serviceWorker' in navigator) {
    try {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg && typeof reg.showNotification === 'function') {
        await reg.showNotification(options.title, notificationData);
        return true;
      }
      if (navigator.serviceWorker.controller) {
        navigator.serviceWorker.controller.postMessage({
          type: 'SHOW_PILEUP_NOTIFICATION',
          title: options.title,
          options: notificationData,
        });
        return true;
      }
    } catch {
      // Fall back to direct window Notification below
    }
  }

  try {
    new Notification(options.title, {
      body: options.body,
      icon: './pwa-192x192.png',
      tag: options.tag ?? 'second-quest-pileup',
    });
    return true;
  } catch {
    return false;
  }
}

/**
 * Evaluates pending cards (Red Learning/Wrong + Green Due + Blue New) against the user's
 * pile-up threshold and triggers an Android/browser Service Worker notification when exceeded.
 */
export async function checkAndTriggerPileUpNotification(
  maskCards: MaskCard[],
  settings: AppSettings,
  options: { force?: boolean; onNotified?: (timestamp: number) => void } = {}
): Promise<{
  sent: boolean;
  pendingCount: number;
  reason?: string;
}> {
  const counts = computeCountsForMaskCards(maskCards, Date.now());
  const pendingCount = counts.learningCount + counts.dueCount + counts.newCount;

  if (!options.force && settings.freezeModeActive) {
    return { sent: false, pendingCount, reason: 'freeze-mode' };
  }

  if (!options.force && !settings.pileUpAlertEnabled) {
    return { sent: false, pendingCount, reason: 'disabled' };
  }

  if (getNotificationPermission() !== 'granted') {
    return { sent: false, pendingCount, reason: 'permission-not-granted' };
  }

  if (!options.force && pendingCount <= settings.pileUpThreshold) {
    return { sent: false, pendingCount, reason: 'below-threshold' };
  }

  const now = Date.now();
  if (
    !options.force &&
    settings.lastPileUpNotifiedAt &&
    now - settings.lastPileUpNotifiedAt < PILEUP_COOLDOWN_MS
  ) {
    return { sent: false, pendingCount, reason: 'cooldown' };
  }

  const parts: string[] = [];
  if (counts.learningCount > 0) parts.push(`${counts.learningCount} Wrong/Learning`);
  if (counts.dueCount > 0) parts.push(`${counts.dueCount} Due`);
  if (counts.newCount > 0) parts.push(`${counts.newCount} New`);

  const title = options.force
    ? 'Second Quest · Reminder Test'
    : `Second Quest · ${pendingCount} Pending Cards`;
  const body =
    parts.length > 0
      ? `Cards are piling up (${parts.join(' · ')}). Tap to clear your queue before memory fades.`
      : `Your pile-up alert is active (threshold: ${settings.pileUpThreshold} cards). You are currently caught up!`;

  const sent = await showSecondQuestNotification({
    title,
    body,
    tag: options.force ? 'second-quest-test' : 'second-quest-pileup',
  });

  if (sent && !options.force) {
    options.onNotified?.(now);
  }

  return { sent, pendingCount };
}
