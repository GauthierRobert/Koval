import { FTMS, FtmsOp, FtmsResult } from '../ftms-control.util';
import { decodeFecMessage, encodeFecMessage, FecPage, TACX_FEC } from '../tacx-fec.util';
import { RiderSettings, TrainerPhysics } from './trainer-physics';
import { VirtualCharacteristic, VirtualDevice } from './virtual-gatt';

/** FTMS Fitness Machine Status op codes (0x2ADA). */
export const StatusOp = {
  Reset: 0x01,
  StoppedByUser: 0x02,
  StartedByUser: 0x04,
  TargetPowerChanged: 0x08,
  SimulationChanged: 0x12,
  ControlPermissionLost: 0xff,
} as const;

export type VirtualTrainerProtocol = 'ftms' | 'tacx-fec';

export interface VirtualTrainerOptions {
  id?: string;
  name?: string;
  /**
   * Control protocols, as on real units: current Garmin Tacx, Wahoo, Elite trainers expose
   * FTMS; older Tacx units (NEO 1, early NEO 2) only ANT+ FE-C over BLE.
   */
  protocols?: VirtualTrainerProtocol[];
  /** Data notification period. Real trainers send 1 to 4 per second. */
  notifyMs?: number;
  /** Indoor Bike Data split over two notifications using the "More Data" flag. */
  splitPackets?: boolean;
  /** FTMS feature bits: target power (ERG) and indoor bike simulation. */
  supportsErg?: boolean;
  supportsSimulation?: boolean;
  powerRange?: [number, number];
  rider?: Partial<RiderSettings>;
  seed?: number;
}

/** One control command the trainer received, for assertions and the simulator's debug view. */
export interface ControlRecord {
  protocol: VirtualTrainerProtocol;
  op: number;
  bytes: number[];
  result?: number;
  at: number;
}

/**
 * A smart trainer on the GATT level: FTMS (Indoor Bike Data, Feature, Supported Power Range,
 * Control Point with indications, Machine Status) and/or the Tacx FE-C over BLE service.
 * Commands are validated like a real trainer does (control must be requested first, a value
 * out of range is an invalid parameter, unknown op codes are "not supported").
 */
export class VirtualSmartTrainer {
  readonly device: VirtualDevice;
  readonly physics: TrainerPhysics;
  readonly log: ControlRecord[] = [];
  hasControl = false;
  started = false;

  private readonly options: Required<Omit<VirtualTrainerOptions, 'rider' | 'seed' | 'id' | 'name'>>;
  private bikeData?: VirtualCharacteristic;
  private controlPoint?: VirtualCharacteristic;
  private status?: VirtualCharacteristic;
  private fecRx?: VirtualCharacteristic;
  private timer: ReturnType<typeof setInterval> | null = null;
  private lastStep = 0;
  private fecToggle = false;

  constructor(options: VirtualTrainerOptions = {}) {
    this.options = {
      protocols: ['ftms'],
      notifyMs: 500,
      splitPackets: false,
      supportsErg: true,
      supportsSimulation: true,
      powerRange: [0, 2000],
      ...options,
    };
    this.physics = new TrainerPhysics(options.rider, options.seed);
    this.device = new VirtualDevice(
      options.id ?? 'virtual-trainer',
      options.name ?? 'Koval Virtual Trainer',
    );
    if (this.options.protocols.includes('ftms')) this.addFtms();
    if (this.options.protocols.includes('tacx-fec')) this.addFec();
    this.device.onLinkChange((up) => (up ? this.start() : this.stop()));
  }

  /** Commands the trainer accepted, newest last (op codes or FE-C page numbers). */
  get acceptedOps(): number[] {
    return this.log
      .filter((r) => r.result === undefined || r.result === FtmsResult.Success)
      .map((r) => r.op);
  }

  /** Simulates another app (Zwift, the vendor app) taking over the trainer. */
  takeControlAway(): void {
    this.hasControl = false;
    this.physics.mode = 'free';
    this.status?.notify(new Uint8Array([StatusOp.ControlPermissionLost]));
  }

  dispose(): void {
    this.stop();
    this.device.unreachable = true;
    this.device.dropLink();
  }

  private addFtms(): void {
    const service = this.device.addService(FTMS.service);
    this.bikeData = service.add(FTMS.indoorBikeData);
    service.add(FTMS.feature, { read: () => this.featureBytes() });
    service.add(FTMS.supportedPowerRange, {
      read: () => {
        const v = new DataView(new ArrayBuffer(6));
        v.setInt16(0, this.options.powerRange[0], true);
        v.setInt16(2, this.options.powerRange[1], true);
        v.setUint16(4, 1, true);
        return new Uint8Array(v.buffer);
      },
    });
    this.controlPoint = service.add(FTMS.controlPoint, {
      writeNeedsSubscription: true,
      write: (bytes) => this.onControlPoint(bytes),
    });
    this.status = service.add(FTMS.machineStatus);
  }

  private addFec(): void {
    const service = this.device.addService(TACX_FEC.service);
    this.fecRx = service.add(TACX_FEC.rx);
    service.add(TACX_FEC.tx, { writeWithoutResponse: true, write: (bytes) => this.onFec(bytes) });
  }

  private featureBytes(): Uint8Array {
    const v = new DataView(new ArrayBuffer(8));
    // Machine features: cadence (bit 1), power measurement (bit 14).
    v.setUint32(0, (1 << 1) | (1 << 14), true);
    let target = 0;
    if (this.options.supportsErg) target |= 1 << 3;
    if (this.options.supportsSimulation) target |= 1 << 13;
    v.setUint32(4, target, true);
    return new Uint8Array(v.buffer);
  }

  private onControlPoint(bytes: Uint8Array): void {
    const op = bytes[0];
    const result = this.executeFtms(op, new DataView(bytes.buffer));
    this.log.push({ protocol: 'ftms', op, bytes: [...bytes], result, at: Date.now() });
    // The response is an indication sent after the write completes.
    setTimeout(() => this.controlPoint?.notify(new Uint8Array([FtmsOp.Response, op, result])), 1);
  }

  private executeFtms(op: number, data: DataView): number {
    if (op === FtmsOp.RequestControl) {
      this.hasControl = true;
      return FtmsResult.Success;
    }
    if (!this.hasControl) return FtmsResult.ControlNotPermitted;
    const p = this.physics;
    switch (op) {
      case FtmsOp.Reset:
        this.hasControl = false;
        this.started = false;
        p.mode = 'free';
        this.notifyStatus([StatusOp.Reset]);
        return FtmsResult.Success;
      case FtmsOp.StartOrResume:
        this.started = true;
        return FtmsResult.Success;
      case 0x08: // stop or pause
        this.started = false;
        return FtmsResult.Success;
      case FtmsOp.SetTargetPower: {
        if (!this.options.supportsErg) return FtmsResult.NotSupported;
        if (data.byteLength < 3) return FtmsResult.InvalidParameter;
        const watts = data.getInt16(1, true);
        const [min, max] = this.options.powerRange;
        if (watts < min || watts > max) return FtmsResult.InvalidParameter;
        p.mode = 'erg';
        p.ergTarget = watts;
        this.notifyStatus([StatusOp.TargetPowerChanged, watts & 0xff, (watts >> 8) & 0xff]);
        return FtmsResult.Success;
      }
      case FtmsOp.SetSimulation: {
        if (!this.options.supportsSimulation) return FtmsResult.NotSupported;
        if (data.byteLength < 7) return FtmsResult.InvalidParameter;
        p.mode = 'sim';
        p.sim = {
          windSpeed: data.getInt16(1, true) / 1000,
          grade: data.getInt16(3, true) / 100,
          crr: data.getUint8(5) / 10000,
          cw: data.getUint8(6) / 100,
        };
        this.notifyStatus([StatusOp.SimulationChanged, ...new Uint8Array(data.buffer).slice(1, 7)]);
        return FtmsResult.Success;
      }
      default:
        return FtmsResult.NotSupported;
    }
  }

  private onFec(bytes: Uint8Array): void {
    const page = decodeFecMessage(new DataView(bytes.buffer));
    if (!page) throw new DOMException('Malformed ANT message', 'NotSupportedError');
    this.log.push({ protocol: 'tacx-fec', op: page[0], bytes: [...bytes], at: Date.now() });
    const p = this.physics;
    if (page[0] === FecPage.TargetPower) {
      p.mode = 'erg';
      p.ergTarget = (page[6] | (page[7] << 8)) / 4;
    } else if (page[0] === FecPage.TrackResistance) {
      p.mode = 'sim';
      const grade = page[5] | (page[6] << 8);
      p.sim = {
        ...p.sim,
        grade: grade === 0xffff ? 0 : grade / 100 - 200,
        crr: page[7] === 0xff ? 0.004 : page[7] * 5e-5,
      };
    }
  }

  private notifyStatus(bytes: number[]): void {
    this.status?.notify(new Uint8Array(bytes));
  }

  private start(): void {
    this.stop();
    this.hasControl = false; // a new connection must ask for control again
    this.lastStep = Date.now();
    this.timer = setInterval(() => this.tick(), this.options.notifyMs);
  }

  private stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  private tick(): void {
    const now = Date.now();
    this.physics.step((now - this.lastStep) / 1000);
    this.lastStep = now;
    if (this.bikeData?.subscribed) this.sendIndoorBikeData();
    if (this.fecRx?.subscribed) this.sendFecPage();
  }

  private sendIndoorBikeData(): void {
    const p = this.physics;
    const speed = Math.round(p.speed * 100);
    const cadence = Math.round(p.cadence * 2);
    const power = p.measuredPower();
    if (this.options.splitPackets) {
      // Packet 1: speed (More Data clear) + cadence. Packet 2: More Data set, power only.
      this.bikeData!.notify(
        pack([
          ['u16', 0x0004],
          ['u16', speed],
          ['u16', cadence],
        ]),
      );
      this.bikeData!.notify(
        pack([
          ['u16', 0x0041],
          ['i16', power],
        ]),
      );
      return;
    }
    this.bikeData!.notify(
      pack([
        ['u16', 0x0044],
        ['u16', speed],
        ['u16', cadence],
        ['i16', power],
      ]),
    );
  }

  /** Alternates FE-C page 16 (speed, HR) and page 25 (cadence, power), as Tacx units do. */
  private sendFecPage(): void {
    const p = this.physics;
    this.fecToggle = !this.fecToggle;
    if (this.fecToggle) {
      const speed = Math.round((p.speed / 3.6) * 1000);
      this.fecRx!.notify(
        encodeFecMessage(
          new Uint8Array([FecPage.GeneralFe, 25, 0, 0, speed & 0xff, speed >> 8, 0xff, 0x30]),
        ),
      );
    } else {
      const power = Math.min(0xffe, p.measuredPower());
      this.fecRx!.notify(
        encodeFecMessage(
          new Uint8Array([
            FecPage.SpecificTrainer,
            0,
            Math.round(p.cadence),
            0,
            0,
            power & 0xff,
            (power >> 8) & 0x0f,
            0x30,
          ]),
        ),
      );
    }
  }
}

function pack(fields: ReadonlyArray<['u16' | 'i16', number]>): Uint8Array {
  const v = new DataView(new ArrayBuffer(fields.length * 2));
  fields.forEach(([type, value], i) => {
    if (type === 'u16') v.setUint16(i * 2, value, true);
    else v.setInt16(i * 2, value, true);
  });
  return new Uint8Array(v.buffer);
}
