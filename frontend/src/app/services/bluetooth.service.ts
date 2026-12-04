import { DestroyRef, inject, Injectable } from '@angular/core';
import { BehaviorSubject, interval, Subscription } from 'rxjs';
import {
  BluetoothRemoteGATTServer,
  DEVICE_ROLES,
  DeviceConnectionState,
  DeviceRole,
  ErgState,
  NavigatorWithBluetooth,
  SensorReading,
} from '../models/bluetooth-types.model';
import {
  CscDecoder,
  CyclingPowerDecoder,
  parseHeartRate,
  parseIndoorBikeData,
} from './bluetooth-parsers.util';
import { SensorConnection, SensorProfile } from './bluetooth-connection';
import { FTMS, FtmsController, parseCapabilities } from './ftms-control.util';
import { LiveMetrics, SensorFusion, SensorSource } from './sensor-fusion.util';

export type { LiveMetrics } from './sensor-fusion.util';

const PROFILES: Record<DeviceRole, SensorProfile> = {
  trainer: {
    service: FTMS.service,
    characteristic: FTMS.indoorBikeData,
    createDecoder: () => (data) => parseIndoorBikeData(data),
  },
  heartRate: {
    service: 0x180d,
    characteristic: 0x2a37,
    createDecoder: () => (data) => parseHeartRate(data),
  },
  powerMeter: {
    service: 0x1818,
    characteristic: 0x2a63,
    createDecoder: () => {
      const decoder = new CyclingPowerDecoder();
      return (data, now) => decoder.decode(data, now);
    },
  },
  cadence: {
    service: 0x1816,
    characteristic: 0x2a5b,
    createDecoder: () => {
      const decoder = new CscDecoder();
      return (data, now) => decoder.decode(data, now);
    },
  },
};

/** After a failed ERG command, wait this long before trying again. */
const ERG_RETRY_MS = 5000;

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

  private readonly fusion = new SensorFusion();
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

  private readonly ergSubject = new BehaviorSubject<ErgState>({
    enabled: true,
    status: 'off',
    targetWatts: null,
  });
  readonly ergState$ = this.ergSubject.asObservable();

  private readonly showDeviceManagerSubject = new BehaviorSubject<boolean>(false);
  readonly showDeviceManager$ = this.showDeviceManagerSubject.asObservable();

  private readonly connections: Record<DeviceRole, SensorConnection>;
  private heartbeat: Subscription | null = null;
  private simulation: Subscription | null = null;

  private trainerControl: FtmsController | null = null;
  /** Target the workout wants right now (null = no target, pedal freely). */
  private desiredTarget: number | null = null;
  /** What the trainer was last told: a wattage, 'released', or null when unknown. */
  private appliedTarget: number | 'released' | null = null;
  private ergBusy = false;
  private ergRetryAt = 0;

  constructor() {
    this.connections = Object.fromEntries(
      DEVICE_ROLES.map((role) => [role, this.createConnection(role)]),
    ) as Record<DeviceRole, SensorConnection>;

    inject(DestroyRef).onDestroy(() => this.disconnectAll());
  }

  get currentMetrics(): LiveMetrics {
    return this.metricsSubject.value;
  }

  get isSimulating(): boolean {
    return this.simulatingSubject.value;
  }

  toggleDeviceManager(show?: boolean): void {
    this.showDeviceManagerSubject.next(show ?? !this.showDeviceManagerSubject.value);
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
    await this.connections[role].pair(this.bluetooth);
  }

  forget(role: DeviceRole): void {
    this.connections[role].forget();
  }

  disconnectAll(): void {
    DEVICE_ROLES.forEach((role) => this.connections[role].forget());
    this.toggleSimulation(false);
  }

  toggleSimulation(active: boolean): void {
    this.simulation?.unsubscribe();
    this.simulation = null;
    this.simulatingSubject.next(active);
    if (active) {
      this.simulation = interval(1000).subscribe(() => this.ingest('simulation', this.simulate()));
    } else {
      this.fusion.clear('simulation');
    }
    this.refreshHeartbeat();
    this.publish();
  }

  /** Turns ERG mode on or off; when off the trainer behaves like a flat road. */
  setErgEnabled(enabled: boolean): void {
    this.patchErg({ enabled });
    this.appliedTarget = null;
    this.applyErg();
  }

  /** Sets the power the trainer should hold (watts), or null for no target. */
  setTargetPower(watts: number | null): void {
    this.desiredTarget = watts === null ? null : Math.round(watts);
    this.applyErg();
  }

  private createConnection(role: DeviceRole): SensorConnection {
    return new SensorConnection(role, PROFILES[role], {
      onReading: (reading) => this.ingest(role, reading),
      onState: (state) => this.setDeviceState(state),
      onDisconnected: () => {
        this.fusion.clear(role);
        if (role === 'trainer') this.dropTrainerControl();
        this.publish();
      },
      onConnected: role === 'trainer' ? (server) => this.setupTrainerControl(server) : undefined,
    });
  }

  private ingest(source: SensorSource, reading: SensorReading): void {
    this.fusion.update(source, reading, Date.now());
    this.publish();
  }

  private publish(): void {
    this.metricsSubject.next(this.fusion.snapshot(Date.now()));
  }

  private setDeviceState(state: DeviceConnectionState): void {
    this.devicesSubject.next({ ...this.devicesSubject.value, [state.role]: state });
    this.refreshHeartbeat();
  }

  /** Re-publishes once a second while anything is live, so dropped sensors decay to zero. */
  private refreshHeartbeat(): void {
    const devices = this.devicesSubject.value;
    const live =
      this.isSimulating || DEVICE_ROLES.some((r) => devices[r].status !== 'disconnected');
    if (live && !this.heartbeat) {
      this.heartbeat = interval(1000).subscribe(() => this.publish());
    } else if (!live && this.heartbeat) {
      this.heartbeat.unsubscribe();
      this.heartbeat = null;
      this.publish();
    }
  }

  // ── ERG / FTMS control ─────────────────────────────────────────────────────

  private async setupTrainerControl(server: BluetoothRemoteGATTServer): Promise<void> {
    this.dropTrainerControl();
    const service = await server.getPrimaryService(FTMS.service);
    const readOptional = async (uuid: number) => {
      try {
        return await (await service.getCharacteristic(uuid)).readValue();
      } catch {
        return null;
      }
    };
    const capabilities = parseCapabilities(
      await readOptional(FTMS.feature),
      await readOptional(FTMS.supportedPowerRange),
    );
    if (!capabilities.controllable) {
      this.patchErg({ status: 'unavailable' });
      return;
    }
    const controller = new FtmsController(
      await service.getCharacteristic(FTMS.controlPoint),
      capabilities,
    );
    await controller.init();
    this.trainerControl = controller;
    this.appliedTarget = null;
    this.ergRetryAt = 0;
    this.applyErg();
  }

  private dropTrainerControl(): void {
    this.trainerControl?.dispose();
    this.trainerControl = null;
    this.appliedTarget = null;
    this.ergBusy = false;
    this.patchErg({ status: 'off', targetWatts: null });
  }

  /** Brings the trainer in line with the desired target; one command in flight at a time. */
  private applyErg(): void {
    const control = this.trainerControl;
    if (!control || this.ergBusy || Date.now() < this.ergRetryAt) return;

    const { enabled } = this.ergSubject.value;
    const wanted: number | 'released' =
      enabled && control.capabilities.powerTarget && this.desiredTarget !== null
        ? this.desiredTarget
        : 'released';
    if (wanted === this.appliedTarget) return;

    this.ergBusy = true;
    if (this.appliedTarget === null) this.patchErg({ status: 'starting' });
    const command = wanted === 'released' ? control.release() : control.setTargetPower(wanted);
    command
      .then(() => {
        if (this.trainerControl !== control) return;
        this.appliedTarget = wanted;
        this.patchErg({
          status: !control.capabilities.powerTarget ? 'unavailable' : enabled ? 'active' : 'off',
          targetWatts: wanted === 'released' ? null : wanted,
        });
      })
      .catch((err) => {
        if (this.trainerControl !== control) return;
        console.warn('[bluetooth] ERG command failed', err);
        this.appliedTarget = null;
        this.ergRetryAt = Date.now() + ERG_RETRY_MS;
        this.patchErg({ status: 'error' });
      })
      .finally(() => {
        if (this.trainerControl !== control) return;
        this.ergBusy = false;
        // The target may have moved while we waited (ramps change every second).
        this.applyErg();
      });
  }

  private patchErg(patch: Partial<ErgState>): void {
    this.ergSubject.next({ ...this.ergSubject.value, ...patch });
  }

  /** Plausible rider data for demos and testing without hardware; follows the ERG target. */
  private simulate(): SensorReading {
    const target =
      this.ergSubject.value.enabled && this.desiredTarget !== null ? this.desiredTarget : 200;
    const jitter = (spread: number) => Math.random() * spread * 2 - spread;
    const power = Math.max(0, Math.round(target + jitter(8)));
    return {
      power,
      cadence: Math.round(88 + jitter(3)),
      speed: Math.round((20 + power / 12 + jitter(0.5)) * 10) / 10,
      heartRate: Math.round(95 + power / 4 + jitter(2)),
    };
  }
}
