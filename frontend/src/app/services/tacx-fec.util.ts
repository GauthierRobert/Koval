import { BluetoothRemoteGATTCharacteristic, SensorReading } from '../models/bluetooth-types.model';
import { TrainerController } from './erg-driver';

/**
 * ANT+ FE-C carried over Bluetooth LE: the Tacx proprietary service (Nordic UART layout).
 * Older Tacx trainers (NEO 1, early NEO 2/2T firmware) expose only this for control; newer
 * Garmin Tacx trainers expose standard FTMS as well, which the app prefers.
 *
 * Every write and notification is one ANT message:
 *   [0xA4 sync, 0x09 length, 0x4E broadcast/ack data, 0x05 channel, 8-byte page, XOR checksum]
 */
export const TACX_FEC = {
  service: '6e40fec1-b5a3-f393-e0a9-e50e24dcca9e',
  /** Trainer → app notifications (FE-C data pages). */
  rx: '6e40fec2-b5a3-f393-e0a9-e50e24dcca9e',
  /** App → trainer writes (FE-C control pages). */
  tx: '6e40fec3-b5a3-f393-e0a9-e50e24dcca9e',
} as const;

const SYNC = 0xa4;
const MSG_LENGTH = 0x09;
const MSG_DATA = 0x4e;
const CHANNEL = 0x05;

export const FecPage = {
  GeneralFe: 0x10,
  SpecificTrainer: 0x19,
  TargetPower: 0x31,
  TrackResistance: 0x33,
} as const;

/** Wraps an 8-byte FE-C page in an ANT message with its checksum. */
export function encodeFecMessage(page: Uint8Array): Uint8Array {
  if (page.length !== 8) throw new RangeError('An FE-C page is 8 bytes');
  const msg = new Uint8Array(13);
  msg.set([SYNC, MSG_LENGTH, MSG_DATA, CHANNEL]);
  msg.set(page, 4);
  msg[12] = msg.slice(0, 12).reduce((acc, b) => acc ^ b, 0);
  return msg;
}

/** Returns the 8-byte page of a well-formed ANT message, or null (bad sync, length, checksum). */
export function decodeFecMessage(data: DataView): Uint8Array | null {
  if (data.byteLength < 13 || data.getUint8(0) !== SYNC) return null;
  const length = data.getUint8(1);
  if (length < 9 || data.byteLength < length + 4) return null;
  const bytes = new Uint8Array(data.buffer, data.byteOffset, length + 4);
  const checksum = bytes.slice(0, length + 3).reduce((acc, b) => acc ^ b, 0);
  if (checksum !== bytes[length + 3]) return null;
  return bytes.slice(4, 12);
}

/** Page 49 (0x31): target power in 0.25 W units (ERG). */
export function encodeFecTargetPower(watts: number): Uint8Array {
  const quarterWatts = Math.min(0xfffe, Math.max(0, Math.round(watts * 4)));
  return encodeFecMessage(
    new Uint8Array([
      FecPage.TargetPower,
      0xff,
      0xff,
      0xff,
      0xff,
      0xff,
      quarterWatts & 0xff,
      quarterWatts >> 8,
    ]),
  );
}

/**
 * Page 51 (0x33): track resistance (simulation). Grade in % (offset by 200, 0.01 % units),
 * rolling resistance coefficient in 5e-5 units. Flat road with Crr 0.004 releases ERG.
 */
export function encodeFecTrackResistance(gradePercent = 0, crr = 0.004): Uint8Array {
  const grade = Math.round((Math.min(200, Math.max(-200, gradePercent)) + 200) * 100);
  const crrRaw = Math.min(0xfe, Math.max(0, Math.round(crr / 5e-5)));
  return encodeFecMessage(
    new Uint8Array([
      FecPage.TrackResistance,
      0xff,
      0xff,
      0xff,
      0xff,
      grade & 0xff,
      grade >> 8,
      crrRaw,
    ]),
  );
}

/**
 * Decodes the FE-C data pages a trainer broadcasts:
 * - page 16 (general FE data): speed in 0.001 m/s at bytes 4-5, heart rate at byte 6;
 * - page 25 (specific trainer data): cadence at byte 2, 12-bit instantaneous power at 5-6.
 * Other pages (calibration, capabilities, command status) carry no live metrics.
 */
export function parseFecData(data: DataView): SensorReading {
  const page = decodeFecMessage(data);
  if (!page) return {};
  if (page[0] === FecPage.GeneralFe) {
    const out: SensorReading = {};
    const speed = page[4] | (page[5] << 8);
    if (speed !== 0xffff) out.speed = (speed / 1000) * 3.6;
    const hr = page[6];
    if (hr !== 0xff && hr > 0) out.heartRate = hr;
    return out;
  }
  if (page[0] === FecPage.SpecificTrainer) {
    const out: SensorReading = {};
    if (page[2] !== 0xff) out.cadence = page[2];
    const power = page[5] | ((page[6] & 0x0f) << 8);
    if (power !== 0xfff) out.power = power;
    return out;
  }
  return {};
}

/**
 * ERG control over FE-C. FE-C writes are fire-and-forget (no response indication), so the only
 * ordering we need is one GATT write at a time.
 */
export class FecController implements TrainerController {
  /** FE-C trainers always accept target power and track resistance. */
  readonly capabilities = {
    controllable: true,
    powerTarget: true,
    simulation: true,
    minPower: 0,
    maxPower: 2000,
  };
  private queue: Promise<unknown> = Promise.resolve();
  private withoutResponse = false;

  constructor(private readonly tx: BluetoothRemoteGATTCharacteristic) {}

  async init(): Promise<void> {
    // Nothing to negotiate: FE-C has no control ownership.
  }

  dispose(): void {
    this.queue = Promise.resolve();
  }

  forgetControl(): void {
    // FE-C has no control ownership to lose.
  }

  setTargetPower(watts: number): Promise<void> {
    const { minPower, maxPower } = this.capabilities;
    return this.write(encodeFecTargetPower(Math.min(Math.max(watts, minPower), maxPower)));
  }

  /** Page 51 track resistance at the rider's slope (SIM mode). */
  setSimulation(gradePercent: number): Promise<void> {
    return this.write(encodeFecTrackResistance(gradePercent));
  }

  release(): Promise<void> {
    return this.write(encodeFecTrackResistance(0));
  }

  private write(payload: Uint8Array): Promise<void> {
    const buffer = payload.slice().buffer;
    const run = this.queue.then(() => this.send(buffer));
    this.queue = run.catch(() => undefined);
    return run;
  }

  /** Acknowledged write when the characteristic allows it, else a plain write without response. */
  private async send(buffer: ArrayBuffer): Promise<void> {
    const tx = this.tx;
    if (tx.writeValueWithResponse && !this.withoutResponse) {
      try {
        await tx.writeValueWithResponse(buffer);
        return;
      } catch (err) {
        if (
          !tx.writeValueWithoutResponse ||
          (err as { name?: string })?.name !== 'NotSupportedError'
        )
          throw err;
        this.withoutResponse = true;
      }
    }
    if (tx.writeValueWithoutResponse) await tx.writeValueWithoutResponse(buffer);
    else await tx.writeValue?.(buffer);
  }
}
