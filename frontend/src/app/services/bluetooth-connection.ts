import {
  BluetoothDevice,
  BluetoothPlugin,
  BluetoothRemoteGATTCharacteristic,
  BluetoothRemoteGATTServer,
  BluetoothRequestDeviceOptions,
  BluetoothUuid,
  DeviceConnectionState,
  DeviceRole,
  SensorReading,
} from '../models/bluetooth-types.model';
import { BluetoothDiagnostics, describeError } from './bluetooth-diagnostics';

/** One way of reading a sensor: a service and the characteristic that notifies its data. */
export interface SensorProtocol {
  id: string;
  service: BluetoothUuid;
  characteristic: BluetoothUuid;
  /** Builds a fresh (possibly stateful) decoder; called again after every reconnect. */
  createDecoder(): (data: DataView, now: number) => SensorReading;
}

/** How to find and talk to one kind of sensor. */
export interface SensorProfile {
  /** Chooser filters; every service used later must be listed here or in optionalServices. */
  request: BluetoothRequestDeviceOptions;
  /** Supported protocols, best first: the first one the device exposes is used. */
  protocols: readonly SensorProtocol[];
}

export interface SensorConnectionHooks {
  onReading(reading: SensorReading): void;
  onState(state: DeviceConnectionState): void;
  /** Extra setup once notifications run (e.g. FTMS control point). Failures are not fatal. */
  onConnected?(server: BluetoothRemoteGATTServer, protocol: SensorProtocol): Promise<void>;
  /** Link lost or device forgotten: drop anything derived from this device. */
  onDisconnected?(): void;
}

/** How long a remembered device may take to show up (advertise) after a page load. */
export const RESTORE_TIMEOUT_MS = 10_000;

/** Back-off between reconnect attempts after an unexpected drop (~2 minutes in total). */
export const RECONNECT_DELAYS_MS = [1000, 2000, 4000, 8000, 15000, 30000, 30000, 30000];

/**
 * One paired sensor: pairing, notifications, and automatic reconnection when the link drops
 * mid-workout (trainers and straps routinely drop for a second or two).
 */
export class SensorConnection {
  private device: BluetoothDevice | null = null;
  private characteristic: BluetoothRemoteGATTCharacteristic | null = null;
  private decode: ((data: DataView, now: number) => SensorReading) | null = null;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private attempt = 0;
  /** Bumped on every forget/pair so stale async work can tell it was superseded. */
  private generation = 0;

  private readonly onValue = (event: Event) => {
    const value = (event.target as unknown as { value?: DataView }).value;
    if (!value || !this.decode) return;
    const reading = this.decode(value, Date.now());
    this.diagnostics?.packet(this.role, value, reading);
    this.hooks.onReading(reading);
  };

  private readonly onGattDisconnected = () => {
    this.trace('GATT disconnected');
    this.detachCharacteristic();
    this.hooks.onDisconnected?.();
    this.scheduleReconnect();
  };

  constructor(
    readonly role: DeviceRole,
    private readonly profile: SensorProfile,
    private readonly hooks: SensorConnectionHooks,
    private readonly diagnostics?: BluetoothDiagnostics,
  ) {}

  private trace(message: string): void {
    this.diagnostics?.log(this.role, message);
  }

  get deviceName(): string | undefined {
    return this.device?.name;
  }

  /** Browser id of the paired device: stable per site while the permission is kept. */
  get deviceId(): string | undefined {
    return this.device?.id;
  }

  /**
   * Opens the browser's device chooser, then connects. Must run from a user gesture.
   * `filters` narrows the chooser (e.g. to a remembered device's name); the profile's services
   * stay allowed.
   */
  async pair(
    bluetooth: BluetoothPlugin,
    filters?: BluetoothRequestDeviceOptions['filters'],
  ): Promise<void> {
    this.forget();
    const generation = this.generation;
    this.emit('scanning');
    let device: BluetoothDevice;
    try {
      device = await bluetooth.requestDevice(
        filters ? { ...this.profile.request, filters } : this.profile.request,
      );
    } catch (err) {
      this.trace(`chooser: ${describeError(err)}`);
      if (generation !== this.generation) return;
      // NotFoundError here means the user closed the chooser: not an error worth showing.
      if (errorName(err) === 'NotFoundError') this.emit('disconnected');
      else this.emit('error', errorKeyFor(err));
      return;
    }
    if (generation !== this.generation) return;
    this.trace(`picked "${device.name ?? '?'}"`);
    try {
      await this.attach(device, generation);
    } catch (err) {
      this.trace(`connect failed: ${describeError(err)}`);
      if (generation !== this.generation) return;
      // The chooser filtered on the service, so a missing characteristic means an unusual device.
      const key =
        errorName(err) === 'NotFoundError'
          ? 'DEVICE_MANAGER.ERROR_UNSUPPORTED_DEVICE'
          : errorKeyFor(err);
      this.teardown();
      this.emit('error', key);
    }
  }

  /**
   * Reconnects, without the chooser, to a device the site was granted earlier (from
   * `getDevices()`), e.g. after a page reload. Waits for the device to advertise when the browser
   * requires it. Quiet on failure: a trainer that is off is not an error, the user can still pair.
   * Resolves true when connected.
   */
  async restore(device: BluetoothDevice, timeoutMs = RESTORE_TIMEOUT_MS): Promise<boolean> {
    this.forget();
    const generation = this.generation;
    this.device = device;
    this.emit('connecting');
    try {
      await waitForAdvertisement(device, timeoutMs);
      if (generation !== this.generation) return false;
      await this.attach(device, generation);
      return generation === this.generation;
    } catch (err) {
      this.trace(`restore failed: ${describeError(err)}`);
      if (generation !== this.generation) return false;
      this.teardown();
      this.emit('disconnected');
      return false;
    }
  }

  private async attach(device: BluetoothDevice, generation: number): Promise<void> {
    this.device = device;
    device.addEventListener('gattserverdisconnected', this.onGattDisconnected);
    await this.connect(generation, 'connecting');
  }

  /** Disconnects on purpose: no reconnect. */
  forget(): void {
    this.generation++;
    const hadDevice = !!this.device;
    this.teardown();
    if (hadDevice) this.hooks.onDisconnected?.();
    this.emit('disconnected');
  }

  private async connect(generation: number, status: 'connecting' | 'reconnecting'): Promise<void> {
    const gatt = this.device?.gatt;
    if (!gatt) throw new DOMException('No GATT server', 'NotSupportedError');
    this.emit(status);
    const server = await gatt.connect();
    this.trace(`GATT ${status === 'connecting' ? 'connected' : 'reconnected'}`);
    await this.traceServices(server);
    const { protocol, characteristic } = await this.resolve(server);
    if (generation !== this.generation) return;
    this.trace(`protocol ${protocol.id}, notifying characteristic ${characteristic.uuid}`);
    this.diagnostics?.resetPackets(this.role);

    this.decode = protocol.createDecoder();
    this.characteristic = characteristic;
    characteristic.addEventListener('characteristicvaluechanged', this.onValue);
    await characteristic.startNotifications();
    this.trace('notifications started');
    if (generation !== this.generation) return;

    this.attempt = 0;
    this.emit('connected');
    if (this.hooks.onConnected) {
      // Control features are a bonus: a failure here must not cost us the data stream.
      await this.hooks.onConnected(server, protocol).catch((err) => {
        this.trace(`extra setup failed: ${describeError(err)}`);
        console.warn(`[bluetooth] ${this.role} extra setup failed`, err);
      });
    }
  }

  /** Picks the first protocol the device exposes (e.g. FTMS before Tacx FE-C). */
  private async resolve(server: BluetoothRemoteGATTServer) {
    let lastError: unknown = new DOMException('No supported service', 'NotFoundError');
    for (const protocol of this.profile.protocols) {
      try {
        const service = await server.getPrimaryService(protocol.service);
        const characteristic = await service.getCharacteristic(protocol.characteristic);
        return { protocol, characteristic };
      } catch (err) {
        this.trace(`protocol ${protocol.id} unavailable: ${describeError(err)}`);
        lastError = err;
      }
    }
    throw lastError;
  }

  /** Lists the services the browser lets us see (only those in the request's filters/options). */
  private async traceServices(server: BluetoothRemoteGATTServer): Promise<void> {
    if (!this.diagnostics || !server.getPrimaryServices) return;
    try {
      const services = await server.getPrimaryServices();
      this.trace(`services: ${services.map((s) => s.uuid ?? '?').join(', ') || 'none'}`);
    } catch (err) {
      this.trace(`services: ${describeError(err)}`);
    }
  }

  private scheduleReconnect(): void {
    if (!this.device) return;
    if (this.attempt >= RECONNECT_DELAYS_MS.length) {
      this.emit('error', 'DEVICE_MANAGER.ERROR_LOST');
      return;
    }
    const generation = this.generation;
    const delay = RECONNECT_DELAYS_MS[this.attempt++];
    this.emit('reconnecting');
    this.trace(`reconnect attempt ${this.attempt} in ${delay} ms`);
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      if (generation !== this.generation) return;
      this.connect(generation, 'reconnecting').catch(() => {
        if (generation !== this.generation) return;
        this.detachCharacteristic();
        this.scheduleReconnect();
      });
    }, delay);
  }

  private detachCharacteristic(): void {
    this.characteristic?.removeEventListener('characteristicvaluechanged', this.onValue);
    this.characteristic = null;
    this.decode = null;
  }

  private teardown(): void {
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    this.reconnectTimer = null;
    this.attempt = 0;
    this.detachCharacteristic();
    if (this.device) {
      this.device.removeEventListener('gattserverdisconnected', this.onGattDisconnected);
      if (this.device.gatt?.connected) this.device.gatt.disconnect();
    }
    this.device = null;
  }

  private emit(status: DeviceConnectionState['status'], errorKey?: string): void {
    this.hooks.onState({
      role: this.role,
      status,
      deviceName: this.device?.name,
      ...(errorKey ? { errorKey } : {}),
    });
  }
}

/**
 * Chromium only connects to a `getDevices()` device once it has heard it advertise, so watch
 * for one advertisement first. Browsers without `watchAdvertisements` connect directly.
 */
async function waitForAdvertisement(device: BluetoothDevice, timeoutMs: number): Promise<void> {
  if (!device.watchAdvertisements) return;
  const abort = new AbortController();
  let onAdvert: (() => void) | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await new Promise<void>((resolve, reject) => {
      onAdvert = () => resolve();
      device.addEventListener('advertisementreceived', onAdvert);
      timer = setTimeout(
        () => reject(new DOMException('Device not advertising', 'NetworkError')),
        timeoutMs,
      );
      device.watchAdvertisements!({ signal: abort.signal }).catch(reject);
    });
  } finally {
    clearTimeout(timer);
    if (onAdvert) device.removeEventListener('advertisementreceived', onAdvert);
    abort.abort(); // stops the scan: it drains the battery and is no longer needed
  }
}

function errorName(err: unknown): string | undefined {
  return typeof err === 'object' && err !== null && 'name' in err
    ? String((err as { name: unknown }).name)
    : undefined;
}

function errorKeyFor(err: unknown): string {
  switch (errorName(err)) {
    case 'SecurityError':
    case 'NotAllowedError':
      return 'DEVICE_MANAGER.ERROR_PERMISSION';
    case 'NotFoundError':
      return 'DEVICE_MANAGER.ERROR_UNSUPPORTED_DEVICE';
    default:
      return 'DEVICE_MANAGER.ERROR_CONNECT';
  }
}
