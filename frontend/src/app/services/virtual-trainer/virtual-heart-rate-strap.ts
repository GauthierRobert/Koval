import { VirtualCharacteristic, VirtualDevice } from './virtual-gatt';

/** A chest strap on the GATT level: Heart Rate service (0x180D), one measurement per second. */
export class VirtualHeartRateStrap {
  readonly device: VirtualDevice;
  private readonly measurement: VirtualCharacteristic;
  private timer: ReturnType<typeof setInterval> | null = null;

  /** `bpm` is read at each notification (e.g. the virtual trainer's rider model). */
  constructor(
    private readonly bpm: () => number,
    options: { id?: string; name?: string } = {},
  ) {
    this.device = new VirtualDevice(
      options.id ?? 'virtual-hrm',
      options.name ?? 'Koval Virtual HRM',
    );
    this.measurement = this.device.addService(0x180d).add(0x2a37);
    this.device.onLinkChange((up) => {
      if (this.timer) clearInterval(this.timer);
      this.timer = up ? setInterval(() => this.send(), 1000) : null;
    });
  }

  dispose(): void {
    this.device.unreachable = true;
    this.device.dropLink();
  }

  private send(): void {
    // Flags: uint8 value, sensor contact supported (bit 2) and detected (bit 1).
    const hr = Math.max(0, Math.min(255, Math.round(this.bpm())));
    this.measurement.notify(new Uint8Array([0x06, hr]));
  }
}
