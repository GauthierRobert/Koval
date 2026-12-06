import {
  BluetoothRemoteGATTCharacteristic,
  TrainerCapabilities,
} from '../models/bluetooth-types.model';
import { TrainerController } from './erg-driver';

/** FTMS GATT identifiers (16-bit aliases). */
export const FTMS = {
  service: 0x1826,
  indoorBikeData: 0x2ad2,
  feature: 0x2acc,
  supportedPowerRange: 0x2ad8,
  controlPoint: 0x2ad9,
  machineStatus: 0x2ada,
} as const;

/** FTMS control point op codes (FTMS spec §4.16). */
export const FtmsOp = {
  RequestControl: 0x00,
  Reset: 0x01,
  SetTargetPower: 0x05,
  StartOrResume: 0x07,
  SetSimulation: 0x11,
  Response: 0x80,
} as const;

export const FtmsResult = {
  Success: 0x01,
  NotSupported: 0x02,
  InvalidParameter: 0x03,
  Failed: 0x04,
  ControlNotPermitted: 0x05,
} as const;

export class FtmsControlError extends Error {
  constructor(
    readonly opCode: number,
    readonly result: number,
  ) {
    super(`FTMS op 0x${opCode.toString(16)} failed with result ${result}`);
  }
}

export function encodeRequestControl(): Uint8Array {
  return new Uint8Array([FtmsOp.RequestControl]);
}

export function encodeStart(): Uint8Array {
  return new Uint8Array([FtmsOp.StartOrResume]);
}

export function encodeReset(): Uint8Array {
  return new Uint8Array([FtmsOp.Reset]);
}

export function encodeTargetPower(watts: number): Uint8Array {
  const buf = new DataView(new ArrayBuffer(3));
  buf.setUint8(0, FtmsOp.SetTargetPower);
  buf.setInt16(1, Math.round(watts), true);
  return new Uint8Array(buf.buffer);
}

/**
 * Indoor Bike Simulation (op 0x11): a road at `gradePercent` with no wind, Crr 0.004 and
 * Cw 0.51 kg/m. The trainer computes the resistance from the rider's speed (SIM mode).
 */
export function encodeSimulation(gradePercent: number): Uint8Array {
  const grade = Math.round(Math.min(Math.max(gradePercent, -327), 327) * 100);
  const buf = new DataView(new ArrayBuffer(7));
  buf.setUint8(0, FtmsOp.SetSimulation);
  buf.setInt16(1, 0, true); // wind speed, 0.001 m/s
  buf.setInt16(3, grade, true); // grade, 0.01 %
  buf.setUint8(5, 40); // rolling resistance coefficient, 0.0001 → 0.004
  buf.setUint8(6, 51); // wind resistance coefficient, 0.01 kg/m → 0.51
  return new Uint8Array(buf.buffer);
}

/** Flat-road simulation: lets the rider pedal freely (FREE blocks, ERG off). */
export function encodeFlatSimulation(): Uint8Array {
  return encodeSimulation(0);
}

/** Fitness Machine Status (0x2ADA): the op code is the first byte. */
export function parseMachineStatus(data: DataView): number | null {
  return data.byteLength >= 1 ? data.getUint8(0) : null;
}

export interface FtmsResponse {
  requestOp: number;
  result: number;
}

export function parseControlPointResponse(data: DataView): FtmsResponse | null {
  if (data.byteLength < 3 || data.getUint8(0) !== FtmsOp.Response) return null;
  return { requestOp: data.getUint8(1), result: data.getUint8(2) };
}

/** Reads the Fitness Machine Feature value: target-setting bits live in the second uint32. */
export function parseCapabilities(
  feature: DataView | null,
  powerRange: DataView | null,
): TrainerCapabilities {
  const targetFlags = feature && feature.byteLength >= 8 ? feature.getUint32(4, true) : 0;
  const powerTarget = (targetFlags & (1 << 3)) !== 0;
  const simulation = (targetFlags & (1 << 13)) !== 0;
  let minPower = 0;
  let maxPower = 2000;
  if (powerRange && powerRange.byteLength >= 4) {
    minPower = Math.max(0, powerRange.getInt16(0, true));
    maxPower = powerRange.getInt16(2, true) || maxPower;
  }
  return { controllable: powerTarget || simulation, powerTarget, simulation, minPower, maxPower };
}

const RESPONSE_TIMEOUT_MS = 3000;

/**
 * Drives the FTMS control point. GATT allows one operation at a time per connection, and the
 * trainer answers each write with an indication, so every command goes through one queue and
 * waits for its response before the next is sent.
 */
export class FtmsController implements TrainerController {
  private queue: Promise<unknown> = Promise.resolve();
  private pending: { op: number; resolve: (r: number) => void } | null = null;
  private hasControl = false;
  private readonly onIndication = (event: Event) => {
    const value = (event.target as unknown as { value?: DataView }).value;
    const response = value ? parseControlPointResponse(value) : null;
    if (response && this.pending && response.requestOp === this.pending.op) {
      this.pending.resolve(response.result);
      this.pending = null;
    }
  };

  constructor(
    private readonly controlPoint: BluetoothRemoteGATTCharacteristic,
    readonly capabilities: TrainerCapabilities,
  ) {}

  /** Subscribes to control point indications; required before any write. */
  async init(): Promise<void> {
    this.controlPoint.addEventListener('characteristicvaluechanged', this.onIndication);
    await this.controlPoint.startNotifications();
  }

  dispose(): void {
    this.controlPoint.removeEventListener('characteristicvaluechanged', this.onIndication);
    this.pending = null;
    this.hasControl = false;
  }

  /** Called after a reconnect: the trainer forgot who controls it. */
  forgetControl(): void {
    this.hasControl = false;
  }

  setTargetPower(watts: number): Promise<void> {
    const { minPower, maxPower } = this.capabilities;
    const clamped = Math.min(Math.max(watts, minPower), maxPower);
    return this.command(encodeTargetPower(clamped));
  }

  setSimulation(gradePercent: number): Promise<void> {
    if (!this.capabilities.simulation) {
      return Promise.reject(new FtmsControlError(FtmsOp.SetSimulation, FtmsResult.NotSupported));
    }
    return this.command(encodeSimulation(gradePercent));
  }

  /** Releases resistance: flat-road simulation when supported, otherwise a reset. */
  release(): Promise<void> {
    if (this.capabilities.simulation) return this.command(encodeFlatSimulation());
    return this.enqueue(async () => {
      await this.send(encodeReset());
      this.hasControl = false;
    });
  }

  private command(payload: Uint8Array): Promise<void> {
    return this.enqueue(async () => {
      await this.ensureControl();
      const result = await this.send(payload);
      if (result === FtmsResult.ControlNotPermitted) {
        // Another app (or a trainer reboot) took control: ask again once.
        this.hasControl = false;
        await this.ensureControl();
        await this.expectSuccess(payload);
        return;
      }
      if (result !== FtmsResult.Success) throw new FtmsControlError(payload[0], result);
    });
  }

  private async ensureControl(): Promise<void> {
    if (this.hasControl) return;
    await this.expectSuccess(encodeRequestControl());
    // Start is optional on most trainers; ignore a "not supported" answer.
    await this.send(encodeStart());
    this.hasControl = true;
  }

  private async expectSuccess(payload: Uint8Array): Promise<void> {
    const result = await this.send(payload);
    if (result !== FtmsResult.Success) throw new FtmsControlError(payload[0], result);
  }

  private enqueue<T>(task: () => Promise<T>): Promise<T> {
    const run = this.queue.then(task, task);
    this.queue = run.catch(() => undefined);
    return run;
  }

  private send(payload: Uint8Array): Promise<number> {
    const op = payload[0];
    return new Promise<number>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending = null;
        reject(new FtmsControlError(op, FtmsResult.Failed));
      }, RESPONSE_TIMEOUT_MS);
      this.pending = {
        op,
        resolve: (r) => {
          clearTimeout(timer);
          resolve(r);
        },
      };
      const cp = this.controlPoint;
      const buffer = payload.slice().buffer;
      const write = cp.writeValueWithResponse
        ? cp.writeValueWithResponse(buffer)
        : cp.writeValue?.(buffer);
      Promise.resolve(write).catch((err: unknown) => {
        clearTimeout(timer);
        this.pending = null;
        reject(err);
      });
    });
  }
}
