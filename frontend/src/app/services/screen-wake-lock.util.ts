interface WakeLockSentinelLike {
  released: boolean;
  release(): Promise<void>;
}

type NavigatorWithWakeLock = Navigator & {
  wakeLock?: { request(type: 'screen'): Promise<WakeLockSentinelLike> };
};

/**
 * Keeps the screen awake during a ride (an asleep laptop drops its Bluetooth links).
 * Browsers release the lock when the tab is hidden, so it is re-acquired on return.
 */
export class ScreenWakeLock {
  private sentinel: WakeLockSentinelLike | null = null;
  private wanted = false;
  private readonly onVisibility = () => {
    if (this.wanted && document.visibilityState === 'visible') void this.acquire();
  };

  constructor() {
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', this.onVisibility);
    }
  }

  enable(): void {
    this.wanted = true;
    void this.acquire();
  }

  disable(): void {
    this.wanted = false;
    const sentinel = this.sentinel;
    this.sentinel = null;
    if (sentinel && !sentinel.released) sentinel.release().catch(() => undefined);
  }

  dispose(): void {
    this.disable();
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this.onVisibility);
    }
  }

  private async acquire(): Promise<void> {
    const wakeLock = (globalThis.navigator as NavigatorWithWakeLock | undefined)?.wakeLock;
    if (!wakeLock || (this.sentinel && !this.sentinel.released)) return;
    try {
      const sentinel = await wakeLock.request('screen');
      if (this.wanted) this.sentinel = sentinel;
      else sentinel.release().catch(() => undefined);
    } catch {
      // Denied (battery saver, hidden tab): best effort only.
    }
  }
}
