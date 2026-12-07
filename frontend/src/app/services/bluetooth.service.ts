import { DestroyRef, inject, Injectable } from '@angular/core';
import { BehaviorSubject, interval, Subscription } from 'rxjs';
import {
  BluetoothDevice,
  BluetoothRemoteGATTServer,
  BluetoothRemoteGATTService,
  DEVICE_ROLES,
  DeviceConnectionState,
  DeviceRole,
  ErgState,
  NavigatorWithBluetooth,
  ResistanceMode,
  SensorReading,
  TrainerCapabilities,
  TrainerProtocol,
} from '../models/bluetooth-types.model';
import {
  CscDecoder,
  CyclingPowerDecoder,
  parseHeartRate,
  parseIndoorBikeData,
} from './bluetooth-parsers.util';
import { SensorConnection, SensorProfile, SensorProtocol } from './bluetooth-connection';
import { BluetoothDiagnostics, describeError, toHex } from './bluetooth-diagnostics';
import { ErgDriver, TrainerController } from './erg-driver';
import { FTMS, FtmsController, parseCapabilities, parseMachineStatus } from './ftms-control.util';
import { LiveMetrics, SensorFusion } from './sensor-fusion.util';
import { FecController, parseFecData, TACX_FEC } from './tacx-fec.util';
import { KnownDevices, unsupportedBluetoothKey } from './known-devices.util';
import type { VirtualSensors } from './virtual-trainer/virtual-sensors';

export type { LiveMetrics } from './sensor-fusion.util';

const HEART_RATE = 0x180d;
const CYCLING_POWER = 0x1818;
const CSC = 0x1816;
const DEVICE_INFORMATION = 0x180a;

const PROFILES: Record<DeviceRole, SensorProfile> = {
  trainer: {
    // Filtering on FTMS alone hides older Tacx units (FE-C over BLE only) from the chooser.
    request: {
      filters: [{ services: [FTMS.service] }, { services: [TACX_FEC.service] }],
      optionalServices: [FTMS.service, TACX_FEC.service, CYCLING_POWER, CSC, DEVICE_INFORMATION],
    },
    protocols: [
      {
        id: 'ftms' satisfies TrainerProtocol,
        service: FTMS.service,
        characteristic: FTMS.indoorBikeData,
        createDecoder: () => (data) => parseIndoorBikeData(data),
      },
      {
        id: 'tacx-fec' satisfies TrainerProtocol,
        service: TACX_FEC.service,
        characteristic: TACX_FEC.rx,
        createDecoder: () => (data) => parseFecData(data),
      },
    ],
  },
  heartRate: {
    request: { filters: [{ services: [HEART_RATE] }] },
    protocols: [
      {
        id: 'heart-rate',
        service: HEART_RATE,
        characteristic: 0x2a37,
        createDecoder: () => (data) => parseHeartRate(data),
      },
    ],
  },
  powerMeter: {
    request: { filters: [{ services: [CYCLING_POWER] }] },
    protocols: [
      {
        id: 'cycling-power',
        service: CYCLING_POWER,
        characteristic: 0x2a63,
        createDecoder: () => {
          const decoder = new CyclingPowerDecoder();
          return (data, now) => decoder.decode(data, now);
        },
      },
    ],
  },
  cadence: {
    request: { filters: [{ services: [CSC] }] },
    protocols: [
      {
        id: 'csc',
        service: CSC,
        characteristic: 0x2a5b,
        createDecoder: () => {
          const decoder = new CscDecoder();
          return (data, now) => decoder.decode(data, now);
        },
      },
    ],
  },
};

/** A trainer that streams data but takes no commands (ERG shows as unavailable). */
function readOnlyTrainer(capabilities: TrainerCapabilities): TrainerController {
  const refuse = () => Promise.reject(new Error('Trainer is not controllable'));
  return {
    capabilities,
    setTargetPower: refuse,
    setSimulation: refuse,
    release: refuse,
    forgetControl: () => undefined,
    dispose: () => undefined,
  };
}

/** Seconds since each role's last packet; null when none arrived since it connected. */
export type DataAge = Record<DeviceRole, number | null>;

/** True inside a click (or when the browser does not tell): the chooser needs a user gesture. */
function hasUserActivation(): boolean {
  const activation = (
    globalThis.navigator as { userActivation?: { isActive: boolean } } | undefined
  )?.userActivation;
  return activation?.isActive ?? true;
}

/** Roles the simulator fills with virtual devices. */
const SIMULATED_ROLES: readonly DeviceRole[] = ['trainer', 'heartRate'];

/**
 * Home-trainer and sensor hub over Web Bluetooth: pairs one device per role, merges their data
 * into one live metrics stream, and drives the trainer's resistance (ERG mode) over FTMS.
 */
@Injectable({ providedIn: 'root' })
export class BluetoothService {
  private readonly bluetooth = (globalThis.navigator as NavigatorWithBluetooth | undefined)
    ?.bluetooth;
  /** Web Bluetooth needs a supporting browser (Chromium) and a secure context. */
  readonly isSupported = !!this.bluetooth && globalThis.isSecureContext !== false;
  /** i18n key telling the user why devices are unavailable (iOS gets its own workarounds). */
  readonly unsupportedKey = unsupportedBluetoothKey();

  private readonly fusion = new SensorFusion();
  private readonly diagnostics = new BluetoothDiagnostics();
  private readonly metricsSubject = new BehaviorSubject<LiveMetrics>(
    this.fusion.snapshot(Date.now()),
  );
  readonly metrics$ = this.metricsSubject.asObservable();

  private readonly devicesSubject = new BehaviorSubject<Record<DeviceRole, DeviceConnectionState>>(
    Object.fromEntries(
      DEVICE_ROLES.map((role) => [role, { role, status: 'disconnected' }]),
    ) as Record<DeviceRole, DeviceConnectionState>,
  );
  readonly devices$ = this.devicesSubject.asObservable();

  private readonly simulatingSubject = new BehaviorSubject<boolean>(false);
  readonly simulating$ = this.simulatingSubject.asObservable();

  private readonly erg = new ErgDriver((state) => this.ergSubject.next(state));
  private readonly ergSubject = new BehaviorSubject<ErgState>(this.erg.current);
  readonly ergState$ = this.ergSubject.asObservable();

  private readonly showDeviceManagerSubject = new BehaviorSubject<boolean>(false);
  readonly showDeviceManager$ = this.showDeviceManagerSubject.asObservable();

  /** When each role last delivered a packet (any packet, zeros included), since it connected. */
  private readonly lastDataAt: Partial<Record<DeviceRole, number>> = {};
  private readonly dataAgeSubject = new BehaviorSubject<DataAge>(this.dataAges(Date.now()));
  /**
   * Seconds since each role's last packet, null when nothing arrived since it connected: tells
   * "the trainer reports 0 W" apart from "nothing is coming in". Refreshed once a second.
   */
  readonly dataAge$ = this.dataAgeSubject.asObservable();

  private readonly connections: Record<DeviceRole, SensorConnection>;
  private heartbeat: Subscription | null = null;
  /** Virtual devices behind the "simulate" switch, and the roles they currently fill. */
  private virtual: VirtualSensors | null = null;
  private readonly simulatedRoles = new Set<DeviceRole>();
  /** Bumped on every simulation toggle so a slow toggle cannot undo a newer one. */
  private simulationGeneration = 0;
  /** Real devices paired before, reconnected without the chooser on the next visit. */
  private readonly knownDevices = new KnownDevices();
  private restoring: Promise<void> | null = null;

  constructor() {
    this.connections = Object.fromEntries(
      DEVICE_ROLES.map((role) => [role, this.createConnection(role)]),
    ) as Record<DeviceRole, SensorConnection>;

    inject(DestroyRef).onDestroy(() => this.disconnectAll());
  }

  /** Copyable trace of pairing, protocols and raw packets, for "connected but no data" reports. */
  diagnosticsReport(): string {
    const m = this.currentMetrics;
    const devices = this.devicesSubject.value;
    const states = DEVICE_ROLES.map((r) => `${r}=${devices[r].status}`).join(' ');
    const erg = this.currentErgState;
    return [
      this.diagnostics.report(),
      `devices: ${states}`,
      `simulating: ${this.isSimulating}`,
      `erg: ${JSON.stringify(erg)}`,
      `metrics: power=${m.power} cadence=${m.cadence} speed=${m.speed} hr=${m.heartRate ?? '-'}`,
    ].join('\n');
  }

  get currentMetrics(): LiveMetrics {
    return this.metricsSubject.value;
  }

  get isSimulating(): boolean {
    return this.simulatingSubject.value;
  }

  toggleDeviceManager(show?: boolean): void {
    const visible = show ?? !this.showDeviceManagerSubject.value;
    this.showDeviceManagerSubject.next(visible);
    if (visible) void this.restoreKnownDevices();
  }

  /**
   * Reconnects the devices paired on an earlier visit, without the browser chooser, when the
   * browser still grants them (`getDevices()`, Chromium). Roles already linked are left alone;
   * devices that are off or out of range stay "not connected" quietly.
   */
  restoreKnownDevices(): Promise<void> {
    this.restoring ??= this.restore().finally(() => (this.restoring = null));
    return this.restoring;
  }

  private async restore(): Promise<void> {
    const known = this.knownDevices.all();
    if (!this.bluetooth?.getDevices || !this.isSupported || Object.keys(known).length === 0) return;
    let granted: BluetoothDevice[];
    try {
      granted = await this.bluetooth.getDevices();
    } catch {
      return; // permission backend disabled: the chooser still works
    }
    const devices = this.devicesSubject.value;
    await Promise.all(
      DEVICE_ROLES.map((role) => {
        const device = granted.find((d) => d.id === known[role]?.id);
        if (!device || devices[role].status !== 'disconnected') return undefined;
        return this.connections[role].restore(device);
      }),
    );
  }

  /**
   * Called when a ride starts, from its click: brings back the trainer used last time. Where the
   * browser cannot reconnect silently (no `getDevices()`, the default in Chrome), it opens the
   * chooser filtered on that trainer's name, so one tap reconnects it. Returns true when a
   * reconnection is under way (no need to open the device manager); on cancel or failure the
   * device manager opens instead.
   */
  reconnectLastTrainer(): boolean {
    if (!this.bluetooth || !this.isSupported || this.hasLiveSource) return false;
    // With getDevices() the device manager reconnects silently as it opens.
    if (this.bluetooth.getDevices) return false;
    const name = this.knownDevices.all().trainer?.name;
    // The chooser only opens inside a user gesture: elsewhere it would just fail with an error.
    if (!name || !hasUserActivation()) return false;
    this.diagnostics.log('trainer', `reconnecting last trainer "${name}" through the chooser`);
    void this.connections.trainer.pair(this.bluetooth, [{ name }]).then(() => {
      if (this.devicesSubject.value.trainer.status !== 'connected') this.toggleDeviceManager(true);
    });
    return true;
  }

  /** True when something (real or simulated) feeds live data: no need to pair first. */
  get hasLiveSource(): boolean {
    const devices = this.devicesSubject.value;
    return this.isSimulating || DEVICE_ROLES.some((r) => devices[r].status !== 'disconnected');
  }

  /** Opens the browser device chooser for this role. Call from a click handler. */
  async pair(role: DeviceRole): Promise<void> {
    if (!this.bluetooth || !this.isSupported) {
      this.setDeviceState({
        role,
        status: 'error',
        errorKey: 'DEVICE_MANAGER.ERROR_UNSUPPORTED_BROWSER',
      });
      return;
    }
    this.releaseSimulatedRole(role);
    await this.connections[role].pair(this.bluetooth);
  }

  /** Disconnects the device on purpose: it will not be reconnected on the next visit either. */
  forget(role: DeviceRole): void {
    this.releaseSimulatedRole(role);
    this.knownDevices.forget(role);
    this.connections[role].forget();
  }

  disconnectAll(): void {
    void this.toggleSimulation(false);
    DEVICE_ROLES.forEach((role) => this.connections[role].forget());
  }

  /**
   * Simulation pairs a virtual smart trainer and heart-rate strap that speak the real GATT
   * protocols (FTMS, Heart Rate), so the whole stack runs as with hardware: pairing,
   * notifications, decoding, ERG commands. Roles with a real device keep it.
   */
  async toggleSimulation(active: boolean): Promise<void> {
    const generation = ++this.simulationGeneration;
    for (const role of [...this.simulatedRoles]) {
      this.simulatedRoles.delete(role);
      this.connections[role].forget();
    }
    this.virtual?.dispose();
    this.virtual = null;
    this.simulatingSubject.next(active);
    if (!active) return;

    const { VirtualSensors } = await import('./virtual-trainer/virtual-sensors');
    if (generation !== this.simulationGeneration) return;
    const virtual = new VirtualSensors();
    this.virtual = virtual;
    const devices = this.devicesSubject.value;
    for (const role of SIMULATED_ROLES) {
      if (devices[role].status !== 'disconnected') continue; // a real device wins
      this.simulatedRoles.add(role);
      await this.connections[role].pair(virtual.bluetooth);
      if (generation !== this.simulationGeneration) return;
    }
  }

  /** Turns ERG mode on or off; when off the trainer behaves like a flat road. */
  setErgEnabled(enabled: boolean): void {
    this.erg.setEnabled(enabled);
  }

  /** Sets the power the trainer should hold (watts), or null for no target. */
  setTargetPower(watts: number | null): void {
    this.erg.setTarget(watts);
  }

  /** ERG (the trainer holds the workout target) or SIM (resistance from a slope the rider sets). */
  setResistanceMode(mode: ResistanceMode): void {
    this.erg.setMode(mode);
  }

  /** Slope for SIM mode, in %. */
  setGrade(percent: number): void {
    this.erg.setGrade(percent);
  }

  get currentErgState(): ErgState {
    return this.ergSubject.value;
  }

  /** Pairing a real device into a simulated role ends the simulation for that role. */
  private releaseSimulatedRole(role: DeviceRole): void {
    if (!this.simulatedRoles.delete(role)) return;
    this.connections[role].forget();
    if (this.simulatedRoles.size === 0) {
      this.virtual?.dispose();
      this.virtual = null;
      this.simulatingSubject.next(false);
    }
  }

  private createConnection(role: DeviceRole): SensorConnection {
    return new SensorConnection(
      role,
      PROFILES[role],
      {
        onReading: (reading) => this.ingest(role, reading),
        onState: (state) => this.setDeviceState(state),
        onDisconnected: () => {
          delete this.lastDataAt[role];
          this.fusion.clear(role);
          if (role === 'trainer') this.erg.detach();
          this.publish();
        },
        onConnected:
          role === 'trainer'
            ? (server, protocol) => this.setupTrainerControl(server, protocol)
            : undefined,
      },
      this.diagnostics,
    );
  }

  private ingest(source: DeviceRole, reading: SensorReading): void {
    const now = Date.now();
    const first = this.lastDataAt[source] === undefined;
    this.lastDataAt[source] = now;
    if (first) this.dataAgeSubject.next(this.dataAges(now));
    this.fusion.update(source, reading, now);
    if (reading.cadence !== undefined) this.erg.onCadence(this.fusion.snapshot(now).cadence);
    this.publish();
  }

  private publish(): void {
    this.metricsSubject.next(this.fusion.snapshot(Date.now()));
  }

  private dataAges(now: number): DataAge {
    return Object.fromEntries(
      DEVICE_ROLES.map((role) => {
        const at = this.lastDataAt?.[role];
        return [role, at === undefined ? null : Math.max(0, Math.floor((now - at) / 1000))];
      }),
    ) as DataAge;
  }

  private setDeviceState(state: DeviceConnectionState): void {
    const id = this.connections[state.role].deviceId;
    if (state.status === 'connected' && id && !this.simulatedRoles.has(state.role)) {
      this.knownDevices.remember(state.role, { id, name: state.deviceName });
    }
    this.devicesSubject.next({ ...this.devicesSubject.value, [state.role]: state });
    this.refreshHeartbeat();
  }

  /** Re-publishes once a second while anything is live, so dropped sensors decay to zero. */
  private refreshHeartbeat(): void {
    const devices = this.devicesSubject.value;
    const live = DEVICE_ROLES.some((r) => devices[r].status !== 'disconnected');
    if (live && !this.heartbeat) {
      this.heartbeat = interval(1000).subscribe(() => {
        this.publish();
        this.dataAgeSubject.next(this.dataAges(Date.now()));
      });
    } else if (!live && this.heartbeat) {
      this.heartbeat.unsubscribe();
      this.heartbeat = null;
      this.publish();
      this.dataAgeSubject.next(this.dataAges(Date.now()));
    }
  }

  // ── Trainer control (ERG) ─────────────────────────────────────────────────

  private async setupTrainerControl(
    server: BluetoothRemoteGATTServer,
    protocol: SensorProtocol,
  ): Promise<void> {
    this.erg.detach();
    const trace = (message: string) => this.diagnostics.log('trainer', message);
    if (protocol.id === 'tacx-fec') {
      const service = await server.getPrimaryService(TACX_FEC.service);
      this.erg.attach(new FecController(await service.getCharacteristic(TACX_FEC.tx)));
      trace('control: Tacx FE-C attached');
      return;
    }

    const service = await server.getPrimaryService(FTMS.service);
    const readOptional = async (uuid: number) => {
      try {
        const value = await (await service.getCharacteristic(uuid)).readValue();
        trace(`read 0x${uuid.toString(16)}: ${toHex(value)}`);
        return value;
      } catch (err) {
        trace(`read 0x${uuid.toString(16)} failed: ${describeError(err)}`);
        return null;
      }
    };
    const capabilities = parseCapabilities(
      await readOptional(FTMS.feature),
      await readOptional(FTMS.supportedPowerRange),
    );
    trace(`capabilities: ${JSON.stringify(capabilities)}`);
    if (!capabilities.controllable) {
      this.erg.attach(readOnlyTrainer(capabilities));
      return;
    }
    const controller = new FtmsController(
      await service.getCharacteristic(FTMS.controlPoint),
      capabilities,
    );
    await controller.init();
    await this.watchMachineStatus(service);
    this.erg.attach(controller);
    trace('control: FTMS control point ready');
  }

  /** Optional characteristic: tells us when another app takes control of the trainer. */
  private async watchMachineStatus(service: BluetoothRemoteGATTService): Promise<void> {
    try {
      const status = await service.getCharacteristic(FTMS.machineStatus);
      status.addEventListener('characteristicvaluechanged', (event) => {
        const value = (event.target as unknown as { value?: DataView }).value;
        const op = value ? parseMachineStatus(value) : null;
        if (op !== null) this.erg.onMachineStatus(op);
      });
      await status.startNotifications();
    } catch {
      // Not every trainer exposes it; control loss is still caught by "control not permitted".
    }
  }
}
