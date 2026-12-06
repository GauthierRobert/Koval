import { describe, expect, it } from 'vitest';
import { isAppleMobile, KnownDevices, unsupportedBluetoothKey } from './known-devices.util';

function memoryStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
  };
}

const nav = (userAgent: string, maxTouchPoints = 0) =>
  ({ userAgent, maxTouchPoints }) as unknown as Navigator;

describe('KnownDevices', () => {
  it('remembers and forgets a device per role', () => {
    const store = new KnownDevices(memoryStorage());
    store.remember('trainer', { id: 'abc', name: 'KICKR' });
    store.remember('heartRate', { id: 'hr1' });
    expect(store.all()).toEqual({
      trainer: { id: 'abc', name: 'KICKR' },
      heartRate: { id: 'hr1' },
    });

    store.forget('trainer');
    expect(store.all()).toEqual({ heartRate: { id: 'hr1' } });
  });

  it('survives corrupt or missing storage', () => {
    expect(
      new KnownDevices(memoryStorage({ 'koval.bluetooth.knownDevices': '{oops' })).all(),
    ).toEqual({});
    const none = new KnownDevices(null);
    none.remember('trainer', { id: 'x' });
    expect(none.all()).toEqual({});
  });
});

describe('unsupportedBluetoothKey', () => {
  it('points iPhone and iPad users to iOS workarounds', () => {
    const iphone = nav(
      'Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X) AppleWebKit/605.1.15',
    );
    const ipad = nav('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15', 5);
    expect(isAppleMobile(iphone)).toBe(true);
    expect(isAppleMobile(ipad)).toBe(true);
    expect(unsupportedBluetoothKey(iphone)).toBe('DEVICE_MANAGER.UNSUPPORTED_IOS');
  });

  it('gives other browsers the generic message', () => {
    const mac = nav('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Gecko/20100101 Firefox/140.0');
    expect(isAppleMobile(mac)).toBe(false);
    expect(unsupportedBluetoothKey(mac)).toBe('DEVICE_MANAGER.UNSUPPORTED_BROWSER');
  });
});
