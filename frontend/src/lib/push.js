import { get, post } from './api';

export const isPushSupported = () =>
  typeof navigator !== 'undefined' &&
  'serviceWorker' in navigator &&
  typeof window !== 'undefined' &&
  'PushManager' in window;

const urlBase64ToUint8Array = (base64) => {
  const padded = `${base64}${'='.repeat((4 - (base64.length % 4)) % 4)}`
    .replace(/-/g, '+')
    .replace(/_/g, '/');
  return Uint8Array.from(atob(padded), (c) => c.charCodeAt(0));
};

/** Registers the service worker, subscribes to web-push and sends the subscription to the API. */
export async function enablePush() {
  if (!isPushSupported()) throw new Error('Push notifications are not supported in this browser');
  const { publicKey } = await get('/notifications/push/public-key');
  if (!publicKey) throw new Error('Push is not configured on the server yet');
  if ((await Notification.requestPermission()) !== 'granted')
    throw new Error('Notification permission was denied');

  const registration = await navigator.serviceWorker.register('/sw.js');
  const subscription = await registration.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: urlBase64ToUint8Array(publicKey),
  });
  await post('/notifications/push/subscribe', subscription.toJSON());
  return true;
}
