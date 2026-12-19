import { api } from './api';

type PushConfig = { enabled: boolean; publicKey: string | null };

function applicationServerKey(value: string): ArrayBuffer {
  const padded = value + '='.repeat((4 - value.length % 4) % 4);
  const raw = window.atob(padded.replace(/-/g, '+').replace(/_/g, '/'));
  const bytes = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  return bytes.buffer;
}

export async function enablePushNotifications(): Promise<void> {
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
    throw new Error('هذا المتصفح لا يدعم إشعارات الويب. على الآيفون أضف الموقع للشاشة الرئيسية وافتحه من الأيقونة.');
  }
  const config = await api<PushConfig>('/api/teachers?resource=notifications&config=push');
  if (!config.enabled || !config.publicKey) throw new Error('إشعارات الجهاز غير مهيأة على هذه النسخة حالياً.');
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') throw new Error('ما تم السماح بالإشعارات. فعّلها من إعدادات المتصفح أو الجهاز.');
  const registration = await navigator.serviceWorker.ready;
  const existing = await registration.pushManager.getSubscription();
  const subscription = existing || await registration.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: applicationServerKey(config.publicKey),
  });
  await api('/api/teachers?resource=notifications', {
    method: 'POST',
    body: { action: 'subscribe', subscription: subscription.toJSON() },
  });
}
