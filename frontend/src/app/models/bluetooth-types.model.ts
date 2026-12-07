/**
 * Web Bluetooth types used by the home-trainer integration.
 * Self-contained (the standard DOM lib does not ship Web Bluetooth typings).
 */

/** A GATT UUID: a 16-bit alias as a number (0x2ad2), a full UUID string, or a registry name. */
export type BluetoothUuid = number | string;

export interface BluetoothRemoteGATTCharacteristic {
  uuid: string;
  value?: DataView;
  startNotifications(): Promise<BluetoothRemoteGATTCharacteristic>;
  stopNotifications?(): Promise<BluetoothRemoteGATTCharacteristic>;
  readValue(): Promise<DataView>;
  writeValue?(value: BufferSource): Promise<void>;
  writeValueWithResponse?(value: BufferSource): Promise<void>;
  writeValueWithoutResponse?(value: BufferSource): Promise<void>;
  addEventListener(type: 'characteristicvaluechanged', listener: (event: Event) => void): void;
  removeEventListener(type: 'characteristicvaluechanged', listener: (event: Event) => void): void;
}

export interface BluetoothRemoteGATTService {
  uuid?: string;
  getCharacteristic(uuid: BluetoothUuid): Promise<BluetoothRemoteGATTCharacteristic>;
}

export interface BluetoothRemoteGATTServer {
  connect(): Promise<BluetoothRemoteGATTServer>;
  disconnect(): void;
  connected: boolean;
  getPrimaryService(uuid: BluetoothUuid): Promise<BluetoothRemoteGATTService>;
  getPrimaryServices?(): Promise<BluetoothRemoteGATTService[]>;
}

export interface BluetoothDevice {
  id: string;
  name?: string;
  gatt?: BluetoothRemoteGATTServer;
  /**
   * Starts listening for the device's advertisements (Chromium). A device returned by
   * `getDevices()` can only be connected once it has been heard advertising.
   */
  watchAdvertisements?(options?: { signal?: AbortSignal }): Promise<void>;
  addEventListener(type: BluetoothDeviceEvent, listener: (event: Event) => void): void;
  removeEventListener(type: BluetoothDeviceEvent, listener: (event: Event) => void): void;
}

export type BluetoothDeviceEvent = 'gattserverdisconnected' | 'advertisementreceived';

export interface BluetoothRequestDeviceOptions {
  filters?: ReadonlyArray<{ services?: BluetoothUuid[]; name?: string; namePrefix?: string }>;
  optionalServices?: BluetoothUuid[];
  acceptAllDevices?: boolean;
}

export interface BluetoothPlugin {
  requestDevice(options: BluetoothRequestDeviceOptions): Promise<BluetoothDevice>;
  getAvailability?(): Promise<boolean>;
  /** Devices the site was already granted (reconnect without the chooser). Chromium only. */
  getDevices?(): Promise<BluetoothDevice[]>;
}

/** Web Bluetooth lives off `navigator.bluetooth`; not in the standard DOM lib. */
export type NavigatorWithBluetooth = Navigator & { bluetooth?: BluetoothPlugin };

/** Sensor roles the app can pair. One device per role. */
export type DeviceRole = 'trainer' | 'heartRate' | 'powerMeter' | 'cadence';

export const DEVICE_ROLES: readonly DeviceRole[] = [
  'trainer',
  'heartRate',
  'powerMeter',
  'cadence',
];

export type ConnectionStatus =
  'disconnected' | 'scanning' | 'connecting' | 'connected' | 'reconnecting' | 'error';

export interface DeviceConnectionState {
  role: DeviceRole;
  status: ConnectionStatus;
  deviceName?: string;
  /** i18n key (DEVICE_MANAGER.ERROR_*) describing the last failure, when status is `error`. */
  errorKey?: string;
}

/** A partial reading decoded from one notification. Absent fields were not in the packet. */
export interface SensorReading {
  power?: number;
  cadence?: number;
  /** km/h */
  speed?: number;
  heartRate?: number;
}

/** What the trainer lets us control, read from the FTMS feature characteristic. */
export interface TrainerCapabilities {
  controllable: boolean;
  powerTarget: boolean;
  simulation: boolean;
  minPower: number;
  maxPower: number;
}

/** `suspended`: load released while the rider's cadence is too low to hold the target. */
export type ErgStatus = 'off' | 'unavailable' | 'starting' | 'active' | 'suspended' | 'error';

/** How the app talks to the paired trainer. */
export type TrainerProtocol = 'ftms' | 'tacx-fec';

export interface ErgState {
  enabled: boolean;
  status: ErgStatus;
  /** Last target sent to the trainer, in watts; null while resistance is released. */
  targetWatts: number | null;
  mode: ResistanceMode;
  /** Slope the rider asked for in `sim` mode, in %. */
  gradePercent: number;
  /** The paired trainer accepts slope (simulation) commands. */
  simulationSupported: boolean;
}

/**
 * How the trainer resistance is driven: `erg` holds the workout target power, `sim` simulates a
 * road whose slope the rider sets (FTMS Indoor Bike Simulation, FE-C page 51 track resistance).
 */
export type ResistanceMode = 'erg' | 'sim';
