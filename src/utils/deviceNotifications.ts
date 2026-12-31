// Real device notifications (Boss 2026-12-31): the bell list already
// generates low-stock / expiry / due alerts; this layer also delivers
// new critical+warning alerts as actual phone/browser notifications
// once the user grants permission. Deduped per device so an alert
// never buzzes twice; capped so a big backlog cannot spam.
import type { AppNotification } from '../types';

export const DEVICE_NOTIF_SEEN_KEY = 'biz_device_notif_seen';
export const MAX_DEVICE_NOTIFICATIONS_PER_BATCH = 3;

export type DeviceNotifPermission = 'granted' | 'denied' | 'default' | 'unsupported';

export function deviceNotificationPermission(): DeviceNotifPermission {
  if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported';
  return Notification.permission as DeviceNotifPermission;
}

export async function requestDeviceNotificationPermission(): Promise<DeviceNotifPermission> {
  if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported';
  try {
    return (await Notification.requestPermission()) as DeviceNotifPermission;
  } catch {
    return deviceNotificationPermission();
  }
}

/** Alerts worth buzzing the phone for: unread, critical or warning. */
export function selectDeviceAlerts(
  notifications: AppNotification[],
  seenIds: Iterable<string>,
): AppNotification[] {
  const seen = new Set(seenIds);
  return notifications
    .filter((n) => !n.read && (n.priority === 'critical' || n.priority === 'warning') && !seen.has(n.id))
    .slice(0, MAX_DEVICE_NOTIFICATIONS_PER_BATCH);
}

export function loadSeenDeviceNotifIds(): string[] {
  try {
    const raw = localStorage.getItem(DEVICE_NOTIF_SEEN_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((x) => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export function rememberDeviceNotifIds(ids: string[]): void {
  try {
    const merged = Array.from(new Set([...loadSeenDeviceNotifIds(), ...ids])).slice(-300);
    localStorage.setItem(DEVICE_NOTIF_SEEN_KEY, JSON.stringify(merged));
  } catch { /* storage full/blocked: bell list still works */ }
}

/** Show one system notification, via the service worker when present
 *  (required on Android Chrome), else the Notification constructor. */
export async function showDeviceNotification(title: string, body: string, tag: string): Promise<boolean> {
  if (deviceNotificationPermission() !== 'granted') return false;
  const options: NotificationOptions = {
    body,
    tag,
    icon: '/icons/icon-192.png',
    badge: '/icons/icon-192.png',
  };
  try {
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg) {
        await reg.showNotification(title, options);
        return true;
      }
    }
    new Notification(title, options);
    return true;
  } catch {
    return false;
  }
}
