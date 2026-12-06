import { DeviceRole } from '../models/bluetooth-types.model';

/** A real device the user paired, remembered so the next visit reconnects without the chooser. */
export interface KnownDevice {
  id: string;
  name?: string;
}

const STORAGE_KEY = 'koval.bluetooth.knownDevices';

/**
 * Remembers which device fills each role (by its browser id, which Chromium keeps stable per
 * site while the Bluetooth permission is granted). Only ids are stored: no data about the rider.
 */
export class KnownDevices {
  constructor(
    private readonly storage: Pick<Storage, 'getItem' | 'setItem'> | null = safeStorage(),
  ) {}

  all(): Partial<Record<DeviceRole, KnownDevice>> {
    try {
      const raw = this.storage?.getItem(STORAGE_KEY);
      const parsed: unknown = raw ? JSON.parse(raw) : {};
      return parsed && typeof parsed === 'object'
        ? (parsed as Record<DeviceRole, KnownDevice>)
        : {};
    } catch {
      return {};
    }
  }

  remember(role: DeviceRole, device: KnownDevice): void {
    const current = this.all()[role];
    if (current?.id === device.id && current.name === device.name) return;
    this.write({ ...this.all(), [role]: device });
  }

  forget(role: DeviceRole): void {
    const all = this.all();
    if (!all[role]) return;
    delete all[role];
    this.write(all);
  }

  private write(value: Partial<Record<DeviceRole, KnownDevice>>): void {
    try {
      this.storage?.setItem(STORAGE_KEY, JSON.stringify(value));
    } catch {
      // Storage full or blocked (private mode): the user just pairs again next time.
    }
  }
}

function safeStorage(): Storage | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

/**
 * i18n key explaining why Bluetooth devices are unavailable here. iPhone and iPad get their own
 * message: no iOS browser engine has Web Bluetooth, so "use Chrome" would not help there.
 */
export function unsupportedBluetoothKey(nav: Navigator | undefined = globalThis.navigator): string {
  return isAppleMobile(nav)
    ? 'DEVICE_MANAGER.UNSUPPORTED_IOS'
    : 'DEVICE_MANAGER.UNSUPPORTED_BROWSER';
}

export function isAppleMobile(nav: Navigator | undefined): boolean {
  if (!nav) return false;
  const ua = nav.userAgent ?? '';
  // iPadOS 13+ reports itself as a Mac: tell it apart by its touch screen.
  return /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && (nav.maxTouchPoints ?? 0) > 1);
}
