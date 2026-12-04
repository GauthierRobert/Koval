import { SensorReading } from '../models/bluetooth-types.model';

/**
 * Decoders for the Bluetooth SIG GATT characteristics used by the home-trainer integration.
 * All parsers are pure and tolerate truncated packets: a field that does not fit in the
 * payload is dropped instead of throwing a RangeError.
 */

/** Little-endian cursor over a DataView that refuses to read past the end. */
class Reader {
  offset: number;
  constructor(
    private readonly data: DataView,
    start: number,
  ) {
    this.offset = start;
  }

  private fits(size: number): boolean {
    return this.offset + size <= this.data.byteLength;
  }

  uint8(): number | undefined {
    if (!this.fits(1)) return undefined;
    const v = this.data.getUint8(this.offset);
    this.offset += 1;
    return v;
  }

  uint16(): number | undefined {
    if (!this.fits(2)) return undefined;
    const v = this.data.getUint16(this.offset, true);
    this.offset += 2;
    return v;
  }

  int16(): number | undefined {
    if (!this.fits(2)) return undefined;
    const v = this.data.getInt16(this.offset, true);
    this.offset += 2;
    return v;
  }

  uint32(): number | undefined {
    if (!this.fits(4)) return undefined;
    const v = this.data.getUint32(this.offset, true);
    this.offset += 4;
    return v;
  }

  skip(size: number): void {
    this.offset += size;
  }
}

/** Indoor Bike Data (0x2AD2, FTMS). Fields appear in flag order; see FTMS spec §4.9. */
export function parseIndoorBikeData(data: DataView): SensorReading {
  if (data.byteLength < 2) return {};
  const flags = data.getUint16(0, true);
  const r = new Reader(data, 2);
  const out: SensorReading = {};

  // Bit 0 is "More Data": instantaneous speed is present when it is CLEAR.
  if (!(flags & 0x0001)) {
    const speed = r.uint16();
    if (speed !== undefined) out.speed = speed / 100; // 0.01 km/h
  }
  if (flags & 0x0002) r.skip(2); // average speed
  if (flags & 0x0004) {
    const cadence = r.uint16();
    if (cadence !== undefined) out.cadence = cadence / 2; // 0.5 rpm
  }
  if (flags & 0x0008) r.skip(2); // average cadence
  if (flags & 0x0010) r.skip(3); // total distance (uint24)
  if (flags & 0x0020) r.skip(2); // resistance level
  if (flags & 0x0040) {
    const power = r.int16();
    if (power !== undefined) out.power = Math.max(0, power);
  }
  if (flags & 0x0080) r.skip(2); // average power
  if (flags & 0x0100) r.skip(5); // expended energy (total, per hour, per minute)
  if (flags & 0x0200) {
    const hr = r.uint8();
    if (hr) out.heartRate = hr;
  }
  return out;
}

/** Heart Rate Measurement (0x2A37). */
export function parseHeartRate(data: DataView): SensorReading {
  if (data.byteLength < 2) return {};
  const flags = data.getUint8(0);
  // Bits 1-2: contact supported (bit 2) but not detected (bit 1 clear) → reading is meaningless.
  if ((flags & 0x06) === 0x04) return {};
  const r = new Reader(data, 1);
  const hr = flags & 0x01 ? r.uint16() : r.uint8();
  return hr ? { heartRate: hr } : {};
}

/** Cumulative revolution counter + last event time, as sent by CSC and Cycling Power sensors. */
export interface RevolutionData {
  revolutions: number;
  eventTime: number;
}

export interface CyclingPowerMeasurement {
  power: number;
  crank?: RevolutionData;
}

/** Cycling Power Measurement (0x2A63). Crank data (bit 5) lets us derive cadence. */
export function parseCyclingPower(data: DataView): CyclingPowerMeasurement | null {
  if (data.byteLength < 4) return null;
  const flags = data.getUint16(0, true);
  const power = Math.max(0, data.getInt16(2, true));
  const r = new Reader(data, 4);
  if (flags & 0x0001) r.skip(1); // pedal power balance
  if (flags & 0x0004) r.skip(2); // accumulated torque
  if (flags & 0x0010) r.skip(6); // wheel revolution data (uint32 + uint16)
  if (flags & 0x0020) {
    const revolutions = r.uint16();
    const eventTime = r.uint16();
    if (revolutions !== undefined && eventTime !== undefined) {
      return { power, crank: { revolutions, eventTime } };
    }
  }
  return { power };
}

export interface CscMeasurement {
  wheel?: RevolutionData;
  crank?: RevolutionData;
}

/** CSC Measurement (0x2A5B). */
export function parseCsc(data: DataView): CscMeasurement {
  if (data.byteLength < 1) return {};
  const flags = data.getUint8(0);
  const r = new Reader(data, 1);
  const out: CscMeasurement = {};
  if (flags & 0x01) {
    const revolutions = r.uint32();
    const eventTime = r.uint16();
    if (revolutions !== undefined && eventTime !== undefined) {
      out.wheel = { revolutions, eventTime };
    }
  }
  if (flags & 0x02) {
    const revolutions = r.uint16();
    const eventTime = r.uint16();
    if (revolutions !== undefined && eventTime !== undefined) {
      out.crank = { revolutions, eventTime };
    }
  }
  return out;
}

/**
 * Turns cumulative revolution counters into a rate (revolutions per minute).
 *
 * Sensors repeat the last event when nothing moved, so a rate only changes when the event time
 * advances; if no new event arrives for `stopAfterMs` the rate drops to 0 (rider stopped).
 * Both counters wrap around, which the modular deltas handle.
 */
export class RevolutionRateCalculator {
  private last: RevolutionData | null = null;
  private lastEventAt = 0;
  private lastRpm = 0;

  constructor(
    private readonly revolutionModulo: number,
    private readonly ticksPerSecond = 1024,
    private readonly maxRpm = 250,
    private readonly stopAfterMs = 3000,
  ) {}

  /** Returns the current rate in rpm, or undefined until two samples have been seen. */
  update(sample: RevolutionData, now: number): number | undefined {
    const previous = this.last;
    if (!previous) {
      this.last = sample;
      this.lastEventAt = now;
      return undefined;
    }

    const dTicks = (sample.eventTime - previous.eventTime + 0x10000) % 0x10000;
    const dRevs =
      (sample.revolutions - previous.revolutions + this.revolutionModulo) % this.revolutionModulo;

    if (dTicks === 0 || dRevs === 0) {
      // No new revolution: keep the last rate briefly, then report a stop.
      if (now - this.lastEventAt >= this.stopAfterMs) this.lastRpm = 0;
      if (dTicks !== 0) this.last = sample;
      return this.lastRpm;
    }

    this.last = sample;
    this.lastEventAt = now;
    const rpm = (dRevs * 60 * this.ticksPerSecond) / dTicks;
    // A reconnect or a sensor reset can produce a nonsense jump: ignore it, keep the last rate.
    if (rpm <= this.maxRpm) this.lastRpm = rpm;
    return this.lastRpm;
  }

  reset(): void {
    this.last = null;
    this.lastRpm = 0;
  }
}

/** Default road wheel circumference (700x25c), in metres. */
export const DEFAULT_WHEEL_CIRCUMFERENCE_M = 2.105;

/** Stateful decoder for a CSC sensor: cadence from crank data, speed from wheel data. */
export class CscDecoder {
  private readonly crank = new RevolutionRateCalculator(0x10000);
  // Wheel rpm is uncapped in practice (a 2.1 m wheel at 60 km/h is ~475 rpm).
  private readonly wheel = new RevolutionRateCalculator(0x100000000, 1024, 3000);

  constructor(private readonly wheelCircumferenceM = DEFAULT_WHEEL_CIRCUMFERENCE_M) {}

  decode(data: DataView, now: number): SensorReading {
    const m = parseCsc(data);
    const out: SensorReading = {};
    if (m.crank) {
      const rpm = this.crank.update(m.crank, now);
      if (rpm !== undefined) out.cadence = Math.round(rpm);
    }
    if (m.wheel) {
      const rpm = this.wheel.update(m.wheel, now);
      if (rpm !== undefined) out.speed = (rpm * this.wheelCircumferenceM * 60) / 1000;
    }
    return out;
  }

  reset(): void {
    this.crank.reset();
    this.wheel.reset();
  }
}

/** Stateful decoder for a power meter: power, plus cadence when crank data is sent. */
export class CyclingPowerDecoder {
  private readonly crank = new RevolutionRateCalculator(0x10000);

  decode(data: DataView, now: number): SensorReading {
    const m = parseCyclingPower(data);
    if (!m) return {};
    const out: SensorReading = { power: m.power };
    if (m.crank) {
      const rpm = this.crank.update(m.crank, now);
      if (rpm !== undefined) out.cadence = Math.round(rpm);
    }
    return out;
  }

  reset(): void {
    this.crank.reset();
  }
}
