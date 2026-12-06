import {
  BluetoothDevice,
  BluetoothDeviceEvent,
  BluetoothPlugin,
  BluetoothRemoteGATTCharacteristic,
  BluetoothRemoteGATTServer,
  BluetoothRemoteGATTService,
  BluetoothRequestDeviceOptions,
  BluetoothUuid,
} from '../../models/bluetooth-types.model';

/**
 * In-memory Web Bluetooth peripherals. They follow the browser's rules closely enough that the
 * app's real Bluetooth code runs unchanged against them:
 *
 * - only services named in the chooser `filters` / `optionalServices` can be opened (else
 *   SecurityError), a missing service or characteristic is a NotFoundError;
 * - a write that needs indications fails until notifications are started;
 * - a second write on a characteristic while one is in flight fails ("GATT operation already
 *   in progress"), as in Chromium;
 * - a dropped link stops every notification and forgets every subscription.
 *
 * Used by the in-app simulator (no hardware) and by the unit and end-to-end tests.
 */

/** Canonical 128-bit form of a 16-bit alias or a full UUID. */
export function canonicalUuid(uuid: BluetoothUuid): string {
  if (typeof uuid === 'number') {
    return `0000${uuid.toString(16).padStart(4, '0')}-0000-1000-8000-00805f9b34fb`;
  }
  return uuid.toLowerCase();
}

type Listener = (event: Event) => void;

export interface CharacteristicBehaviour {
  /** Value returned by reads. */
  read?: () => Uint8Array;
  /** Handles a write; throw a DOMException to fail it. */
  write?: (bytes: Uint8Array) => void;
  /** Writes are refused until notifications/indications are on (FTMS control point). */
  writeNeedsSubscription?: boolean;
  /** Writes without response are allowed (Tacx FE-C TX). */
  writeWithoutResponse?: boolean;
}

/** One GATT characteristic of a virtual peripheral. */
export class VirtualCharacteristic implements BluetoothRemoteGATTCharacteristic {
  readonly uuid: string;
  value?: DataView;
  subscribed = false;
  private readonly listeners = new Set<Listener>();
  private writing = false;

  constructor(
    uuid: BluetoothUuid,
    private readonly device: VirtualDevice,
    private readonly behaviour: CharacteristicBehaviour = {},
  ) {
    this.uuid = canonicalUuid(uuid);
  }

  async startNotifications(): Promise<BluetoothRemoteGATTCharacteristic> {
    this.device.assertConnected();
    this.subscribed = true;
    return this;
  }

  async stopNotifications(): Promise<BluetoothRemoteGATTCharacteristic> {
    this.subscribed = false;
    return this;
  }

  async readValue(): Promise<DataView> {
    this.device.assertConnected();
    if (!this.behaviour.read) throw new DOMException('Not readable', 'NotSupportedError');
    this.value = toView(this.behaviour.read());
    return this.value;
  }

  writeValueWithResponse(value: BufferSource): Promise<void> {
    return this.doWrite(value);
  }

  writeValueWithoutResponse(value: BufferSource): Promise<void> {
    if (!this.behaviour.writeWithoutResponse) {
      return Promise.reject(new DOMException('Write without response', 'NotSupportedError'));
    }
    return this.doWrite(value);
  }

  writeValue(value: BufferSource): Promise<void> {
    return this.doWrite(value);
  }

  addEventListener(_type: 'characteristicvaluechanged', listener: Listener): void {
    this.listeners.add(listener);
  }

  removeEventListener(_type: 'characteristicvaluechanged', listener: Listener): void {
    this.listeners.delete(listener);
  }

  /** Sends a notification/indication, if the app subscribed and the link is up. */
  notify(bytes: Uint8Array): void {
    if (!this.subscribed || !this.device.isConnected) return;
    this.value = toView(bytes);
    const event = { type: 'characteristicvaluechanged', target: this } as unknown as Event;
    this.listeners.forEach((listener) => listener(event));
  }

  /** Link lost: the peripheral forgets the client's subscription. */
  reset(): void {
    this.subscribed = false;
    this.writing = false;
  }

  private async doWrite(value: BufferSource): Promise<void> {
    this.device.assertConnected();
    if (!this.behaviour.write) throw new DOMException('Not writable', 'NotSupportedError');
    if (this.behaviour.writeNeedsSubscription && !this.subscribed) {
      // ATT error 0xFD: Client Characteristic Configuration Descriptor improperly configured.
      throw new DOMException('GATT Error: CCCD improperly configured', 'NetworkError');
    }
    if (this.writing) throw new DOMException('GATT operation already in progress', 'NetworkError');
    this.writing = true;
    try {
      await delay(this.device.latencyMs);
      this.device.assertConnected();
      this.behaviour.write(toBytes(value));
    } finally {
      this.writing = false;
    }
  }
}

export class VirtualService implements BluetoothRemoteGATTService {
  readonly uuid: string;
  private readonly characteristics = new Map<string, VirtualCharacteristic>();

  constructor(
    uuid: BluetoothUuid,
    private readonly device: VirtualDevice,
  ) {
    this.uuid = canonicalUuid(uuid);
  }

  add(uuid: BluetoothUuid, behaviour?: CharacteristicBehaviour): VirtualCharacteristic {
    const characteristic = new VirtualCharacteristic(uuid, this.device, behaviour);
    this.characteristics.set(characteristic.uuid, characteristic);
    return characteristic;
  }

  async getCharacteristic(uuid: BluetoothUuid): Promise<VirtualCharacteristic> {
    this.device.assertConnected();
    const characteristic = this.characteristics.get(canonicalUuid(uuid));
    if (!characteristic) throw new DOMException(`No characteristic ${uuid}`, 'NotFoundError');
    return characteristic;
  }

  all(): VirtualCharacteristic[] {
    return [...this.characteristics.values()];
  }
}

/** A virtual peripheral: a name, GATT services and a link that can be dropped on purpose. */
export class VirtualDevice implements BluetoothDevice {
  readonly gatt: BluetoothRemoteGATTServer;
  /** Simulated radio latency for connects and writes. */
  latencyMs = 5;
  /** While true, connection attempts fail (out of range, powered off). */
  unreachable = false;
  isConnected = false;
  /** Services the page may open: set by the chooser from filters + optionalServices. */
  allowedServices: Set<string> | null = null;
  readonly connectCount = { value: 0 };
  private readonly services = new Map<string, VirtualService>();
  private readonly disconnectListeners = new Set<Listener>();
  private readonly advertisementListeners = new Set<Listener>();
  private readonly linkListeners = new Set<(connected: boolean) => void>();

  constructor(
    readonly id: string,
    readonly name: string,
  ) {
    // eslint-disable-next-line @typescript-eslint/no-this-alias
    const self = this;
    const server: BluetoothRemoteGATTServer = {
      connect: () => self.connect().then(() => server),
      disconnect: () => self.linkDown(),
      get connected() {
        return self.isConnected;
      },
      getPrimaryService: async (uuid: BluetoothUuid) => self.service(uuid),
    };
    this.gatt = server;
  }

  addService(uuid: BluetoothUuid): VirtualService {
    const service = new VirtualService(uuid, this);
    this.services.set(service.uuid, service);
    return service;
  }

  get serviceUuids(): string[] {
    return [...this.services.keys()];
  }

  /** Called with true on connect, false on any disconnect (drop or app-initiated). */
  onLinkChange(listener: (connected: boolean) => void): void {
    this.linkListeners.add(listener);
  }

  addEventListener(type: BluetoothDeviceEvent, listener: Listener): void {
    this.listenersFor(type).add(listener);
  }

  removeEventListener(type: BluetoothDeviceEvent, listener: Listener): void {
    this.listenersFor(type).delete(listener);
  }

  /**
   * Like Chromium: advertises every 100 ms while watched and reachable, until the signal aborts.
   * A device the page got from `getDevices()` is connected after its first advertisement.
   */
  async watchAdvertisements(options: { signal?: AbortSignal } = {}): Promise<void> {
    if (options.signal?.aborted) throw new DOMException('Aborted', 'AbortError');
    const timer = setInterval(() => {
      if (this.unreachable) return;
      const event = { type: 'advertisementreceived', target: this } as unknown as Event;
      this.advertisementListeners.forEach((l) => l(event));
    }, 100);
    options.signal?.addEventListener('abort', () => clearInterval(timer), { once: true });
  }

  private listenersFor(type: BluetoothDeviceEvent): Set<Listener> {
    return type === 'advertisementreceived'
      ? this.advertisementListeners
      : this.disconnectListeners;
  }

  assertConnected(): void {
    if (!this.isConnected) throw new DOMException('GATT Server is disconnected', 'NetworkError');
  }

  /** Simulates an unexpected link loss (interference, trainer power blip). */
  dropLink(): void {
    this.linkDown();
  }

  private async connect(): Promise<void> {
    await delay(this.latencyMs);
    if (this.unreachable) throw new DOMException('Connection failed', 'NetworkError');
    if (this.isConnected) return;
    this.isConnected = true;
    this.connectCount.value++;
    this.linkListeners.forEach((l) => l(true));
  }

  private service(uuid: BluetoothUuid): VirtualService {
    this.assertConnected();
    const key = canonicalUuid(uuid);
    if (this.allowedServices && !this.allowedServices.has(key)) {
      throw new DOMException(`Origin is not allowed to access ${uuid}`, 'SecurityError');
    }
    const service = this.services.get(key);
    if (!service) throw new DOMException(`No service ${uuid}`, 'NotFoundError');
    return service;
  }

  private linkDown(): void {
    if (!this.isConnected) return;
    this.isConnected = false;
    this.services.forEach((s) => s.all().forEach((c) => c.reset()));
    this.linkListeners.forEach((l) => l(false));
    // Chromium fires gattserverdisconnected for drops and for gatt.disconnect() alike.
    const event = { type: 'gattserverdisconnected', target: this } as unknown as Event;
    this.disconnectListeners.forEach((l) => l(event));
  }
}

/**
 * `navigator.bluetooth` stand-in. `requestDevice` plays the user picking the first device that
 * matches the filters; with none it rejects like a closed chooser (NotFoundError).
 */
export class VirtualBluetooth implements BluetoothPlugin {
  readonly requests: BluetoothRequestDeviceOptions[] = [];
  /** Device the "user" picks next, when several match (by id). */
  pick: string | null = null;

  constructor(readonly devices: VirtualDevice[]) {}

  async getAvailability(): Promise<boolean> {
    return true;
  }

  async getDevices(): Promise<VirtualDevice[]> {
    return this.devices.filter((d) => d.allowedServices !== null);
  }

  async requestDevice(options: BluetoothRequestDeviceOptions): Promise<VirtualDevice> {
    this.requests.push(options);
    const matches = this.devices.filter((d) => matchesRequest(d, options));
    const device = matches.find((d) => d.id === this.pick) ?? matches[0];
    this.pick = null;
    if (!device)
      throw new DOMException('User cancelled the requestDevice() chooser.', 'NotFoundError');
    const allowed = new Set<string>();
    for (const filter of options.filters ?? [])
      filter.services?.forEach((s) => allowed.add(canonicalUuid(s)));
    options.optionalServices?.forEach((s) => allowed.add(canonicalUuid(s)));
    device.allowedServices = allowed;
    return device;
  }
}

function matchesRequest(device: VirtualDevice, options: BluetoothRequestDeviceOptions): boolean {
  if (options.acceptAllDevices) return true;
  const offered = new Set(device.serviceUuids);
  return (options.filters ?? []).some(
    (f) =>
      (!f.services || f.services.every((s) => offered.has(canonicalUuid(s)))) &&
      (!f.name || f.name === device.name) &&
      (!f.namePrefix || device.name.startsWith(f.namePrefix)),
  );
}

function toBytes(value: BufferSource): Uint8Array {
  if (value instanceof ArrayBuffer) return new Uint8Array(value.slice(0));
  const view = value as ArrayBufferView;
  return new Uint8Array(view.buffer.slice(view.byteOffset, view.byteOffset + view.byteLength));
}

function toView(bytes: Uint8Array): DataView {
  return new DataView(bytes.slice().buffer);
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
