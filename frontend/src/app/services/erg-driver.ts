import { ErgState, ResistanceMode, TrainerCapabilities } from '../models/bluetooth-types.model';

/** What the ERG driver needs from a trainer protocol (FTMS or Tacx FE-C over BLE). */
export interface TrainerController {
  readonly capabilities: TrainerCapabilities;
  setTargetPower(watts: number): Promise<void>;
  /** Road simulation at this slope (%), for SIM mode. Needs `capabilities.simulation`. */
  setSimulation(gradePercent: number): Promise<void>;
  /** Removes the ERG load: flat-road simulation, or a reset when that is not supported. */
  release(): Promise<void>;
  /** The trainer no longer considers us its controller (reconnect, another app took over). */
  forgetControl(): void;
  dispose(): void;
}

/** FTMS Fitness Machine Status op codes (0x2ADA) the driver reacts to. */
export const MachineStatus = {
  Reset: 0x01,
  ControlPermissionLost: 0xff,
} as const;

/** After a failed command, wait this long before trying again. */
export const ERG_RETRY_MS = 5000;

/** Slope range offered in SIM mode, in %. */
export const MIN_GRADE = -10;
export const MAX_GRADE = 20;

/** Clamps a slope to the SIM range, in 0.5 % steps. */
export function clampGrade(percent: number): number {
  const rounded = Math.round(percent * 2) / 2;
  return Math.min(MAX_GRADE, Math.max(MIN_GRADE, rounded)) || 0; // `|| 0` drops -0
}

/**
 * Low-cadence protection ("ERG death spiral"): at a fixed wattage, resistance rises as cadence
 * falls, until the rider cannot turn the pedals. Below `lowRpm` for `holdMs` the load is released;
 * it comes back once the rider has spun above `resumeRpm` for `resumeMs`.
 */
export class LowCadenceGuard {
  suspended = false;
  private since: number | null = null;

  constructor(
    private readonly lowRpm = 45,
    private readonly resumeRpm = 65,
    private readonly holdMs = 3000,
    private readonly resumeMs = 2000,
  ) {}

  /** Feeds one cadence reading; returns true when `suspended` changed. */
  update(cadence: number, now: number): boolean {
    const crossing = this.suspended ? cadence >= this.resumeRpm : cadence < this.lowRpm;
    if (!crossing) {
      this.since = null;
      return false;
    }
    this.since ??= now;
    if (now - this.since < (this.suspended ? this.resumeMs : this.holdMs)) return false;
    this.suspended = !this.suspended;
    this.since = null;
    return true;
  }

  reset(): void {
    this.suspended = false;
    this.since = null;
  }
}

/** A power in watts, released resistance, or a simulated slope (`grade:<percent>`). */
type Applied = number | 'released' | `grade:${number}`;

/**
 * Keeps the trainer's resistance in line with what the ride wants (the target power in ERG
 * mode, the rider's slope in SIM mode): one command in flight at a time, only sent when the
 * wanted state changes (ramps move at most once a second), re-sent after a reconnect or a lost
 * control, and retried after a failure.
 */
export class ErgDriver {
  private control: TrainerController | null = null;
  private desired: number | null = null;
  /** What the trainer was last told; null when unknown (fresh connection, lost control). */
  private applied: Applied | null = null;
  private busy = false;
  private retryAt = 0;
  private readonly guard = new LowCadenceGuard();
  private state: ErgState = {
    enabled: true,
    status: 'off',
    targetWatts: null,
    mode: 'erg',
    gradePercent: 0,
    simulationSupported: false,
  };

  constructor(
    private readonly publish: (state: ErgState) => void,
    private readonly now: () => number = Date.now,
  ) {}

  get current(): ErgState {
    return this.state;
  }

  attach(control: TrainerController): void {
    this.detach();
    this.control = control;
    const { controllable, simulation } = control.capabilities;
    this.patch({ simulationSupported: controllable && simulation });
    if (!controllable) {
      this.patch({ status: 'unavailable' });
      return;
    }
    this.apply();
  }

  detach(): void {
    this.control?.dispose();
    this.control = null;
    this.applied = null;
    this.busy = false;
    this.retryAt = 0;
    this.guard.reset();
    this.patch({ status: 'off', targetWatts: null, simulationSupported: false });
  }

  setEnabled(enabled: boolean): void {
    this.patch({ enabled });
    this.applied = null;
    this.apply();
  }

  /** ERG (hold the target power) or SIM (the rider sets a slope). Picking a mode turns control on. */
  setMode(mode: ResistanceMode): void {
    if (mode === this.state.mode && this.state.enabled) return;
    this.patch({ mode, enabled: true });
    this.apply();
  }

  /** Slope for SIM mode, in % (see `clampGrade`). */
  setGrade(percent: number): void {
    this.patch({ gradePercent: clampGrade(percent) });
    this.apply();
  }

  setTarget(watts: number | null): void {
    this.desired = watts === null ? null : Math.round(watts);
    this.apply();
  }

  /** FTMS machine status: another app took control, or the trainer reset itself. */
  onMachineStatus(op: number): void {
    if (!this.control) return;
    if (op === MachineStatus.ControlPermissionLost) {
      this.control.forgetControl();
      this.applied = null;
      this.apply();
    } else if (op === MachineStatus.Reset && this.applied !== null && this.applied !== 'released') {
      // A reset we did not ask for dropped the load: put it back.
      this.control.forgetControl();
      this.applied = null;
      this.apply();
    }
  }

  onCadence(rpm: number): void {
    if (this.guard.update(rpm, this.now())) this.apply();
  }

  private wanted(control: TrainerController): Applied {
    const { enabled, mode, gradePercent } = this.state;
    if (!enabled) return 'released';
    if (mode === 'sim') {
      return control.capabilities.simulation ? `grade:${gradePercent}` : 'released';
    }
    const erg = control.capabilities.powerTarget && this.desired !== null;
    return erg && !this.guard.suspended ? (this.desired as number) : 'released';
  }

  private statusFor(control: TrainerController, applied: Applied): ErgState['status'] {
    const { enabled, mode } = this.state;
    const supported =
      mode === 'sim' ? control.capabilities.simulation : control.capabilities.powerTarget;
    if (!supported) return 'unavailable';
    if (!enabled) return 'off';
    if (mode === 'erg' && applied === 'released' && this.desired !== null && this.guard.suspended) {
      return 'suspended';
    }
    return 'active';
  }

  private command(control: TrainerController, wanted: Applied): Promise<void> {
    if (wanted === 'released') return control.release();
    if (typeof wanted === 'number') return control.setTargetPower(wanted);
    return control.setSimulation(Number(wanted.slice('grade:'.length)));
  }

  private apply(): void {
    const control = this.control;
    if (!control || !control.capabilities.controllable) return;
    if (this.busy || this.now() < this.retryAt) return;
    const wanted = this.wanted(control);
    if (wanted === this.applied) {
      // Status can change without a command (e.g. suspended while already released).
      this.patch({ status: this.statusFor(control, wanted) });
      return;
    }

    this.busy = true;
    if (this.applied === null) this.patch({ status: 'starting' });
    this.command(control, wanted)
      .then(() => {
        if (this.control !== control) return;
        this.applied = wanted;
        this.patch({
          status: this.statusFor(control, wanted),
          targetWatts: typeof wanted === 'number' ? wanted : null,
        });
      })
      .catch((err) => {
        if (this.control !== control) return;
        console.warn('[bluetooth] trainer command failed', err);
        this.applied = null;
        this.retryAt = this.now() + ERG_RETRY_MS;
        this.patch({ status: 'error' });
      })
      .finally(() => {
        if (this.control !== control) return;
        this.busy = false;
        // The target may have moved while we waited (ramps change every second).
        this.apply();
      });
  }

  private patch(patch: Partial<ErgState>): void {
    const next = { ...this.state, ...patch };
    const keys = Object.keys(next) as (keyof ErgState)[];
    if (keys.every((k) => next[k] === this.state[k])) return;
    this.state = next;
    this.publish(next);
  }
}
