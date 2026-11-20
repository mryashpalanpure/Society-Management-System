import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('../src/lib/api', async () => {
  const { mockApiModule } = await import('./mockApi');
  return mockApiModule();
});
import * as api from '../src/lib/api';
import { enablePush, isPushSupported } from '../src/lib/push';

const setSupport = (supported) => {
  if (supported) {
    Object.defineProperty(navigator, 'serviceWorker', {
      value: { register: vi.fn() },
      configurable: true,
    });
    window.PushManager = function PushManager() {};
  } else {
    delete window.PushManager;
    Object.defineProperty(navigator, 'serviceWorker', { value: undefined, configurable: true });
    delete navigator.serviceWorker;
  }
};

afterEach(() => {
  setSupport(false);
  vi.restoreAllMocks();
});

describe('web push', () => {
  it('reports support', () => {
    setSupport(false);
    expect(isPushSupported()).toBe(false);
    setSupport(true);
    expect(isPushSupported()).toBe(true);
  });

  it('fails clearly when unsupported, unconfigured or denied', async () => {
    setSupport(false);
    await expect(enablePush()).rejects.toThrow(/not supported/);
    setSupport(true);
    api.get.mockResolvedValueOnce({ publicKey: null });
    await expect(enablePush()).rejects.toThrow(/not configured/);
    api.get.mockResolvedValueOnce({ publicKey: 'BEl6' });
    window.Notification = { requestPermission: vi.fn().mockResolvedValue('denied') };
    await expect(enablePush()).rejects.toThrow(/denied/);
  });

  it('subscribes and sends the subscription to the API', async () => {
    setSupport(true);
    api.get.mockResolvedValue({ publicKey: 'BEl6-_Zg' });
    window.Notification = { requestPermission: vi.fn().mockResolvedValue('granted') };
    const subscription = {
      toJSON: () => ({ endpoint: 'https://push/1', keys: { p256dh: 'a', auth: 'b' } }),
    };
    const subscribe = vi.fn().mockResolvedValue(subscription);
    navigator.serviceWorker.register.mockResolvedValue({ pushManager: { subscribe } });
    expect(await enablePush()).toBe(true);
    expect(subscribe).toHaveBeenCalledWith(expect.objectContaining({ userVisibleOnly: true }));
    expect(api.post).toHaveBeenCalledWith('/notifications/push/subscribe', {
      endpoint: 'https://push/1',
      keys: { p256dh: 'a', auth: 'b' },
    });
  });
});
