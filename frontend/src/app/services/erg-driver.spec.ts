import { describe, expect, it, vi } from 'vitest';
import { ErgState, TrainerCapabilities } from '../models/bluetooth-types.model';
import { ErgDriver, LowCadenceGuard, MachineStatus, TrainerController } from './erg-driver';

const caps: TrainerCapabilities = {
  controllable: true,
  powerTarget: true,
  simulation: true,
  minPower: 0,
  maxPower: 2000,
};

function fakeTrainer(fail = false) {
  const calls: (number | 'released')[] = [];
  const controller: TrainerController = {
    capabilities: caps,
    setTargetPower: vi.fn(async (w: number) => {
      calls.push(w);
      if (fail) throw new Error('nope');
    }),
    release: vi.fn(async () => void calls.push('released')),
    forgetControl: vi.fn(),
    dispose: vi.fn(),
  };
  return { controller, calls };
}

const settle = () => new Promise((r) => setTimeout(r, 0));

describe('LowCadenceGuard', () => {
  it('suspends after 3 s below 45 rpm and resumes after 2 s above 65 rpm', () => {
    const g = new LowCadenceGuard();
    expect(g.update(40, 0)).toBe(false);
    expect(g.update(40, 2900)).toBe(false);
    expect(g.update(40, 3000)).toBe(true);
    expect(g.suspended).toBe(true);
    expect(g.update(60, 4000)).toBe(false); // not fast enough yet
    expect(g.update(70, 5000)).toBe(false);
    expect(g.update(70, 7000)).toBe(true);
    expect(g.suspended).toBe(false);
  });

  it('restarts the clock when cadence recovers in between', () => {
    const g = new LowCadenceGuard();
    g.update(30, 0);
    g.update(80, 2000);
    expect(g.update(30, 3500)).toBe(false);
    expect(g.suspended).toBe(false);
  });
});

describe('ErgDriver', () => {
  it('releases first, then holds the target, and reports each state', async () => {
    const states: ErgState[] = [];
    const driver = new ErgDriver((s) => states.push(s));
    const { controller, calls } = fakeTrainer();
    driver.attach(controller);
    driver.setTarget(210.4);
    await settle();
    expect(calls).toEqual(['released', 210]);
    expect(states.at(-1)).toMatchObject({ status: 'active', targetWatts: 210 });
  });

  it('re-sends the target after the trainer reports lost control', async () => {
    const driver = new ErgDriver(() => undefined);
    const { controller, calls } = fakeTrainer();
    driver.attach(controller);
    driver.setTarget(200);
    await settle();
    driver.onMachineStatus(MachineStatus.ControlPermissionLost);
    await settle();
    expect(controller.forgetControl).toHaveBeenCalled();
    expect(calls).toEqual(['released', 200, 200]);
  });

  it('does not loop on the reset notification its own release causes', async () => {
    const driver = new ErgDriver(() => undefined);
    const { controller, calls } = fakeTrainer();
    driver.attach(controller);
    await settle();
    driver.onMachineStatus(MachineStatus.Reset);
    await settle();
    expect(calls).toEqual(['released']);
  });

  it('backs off after a failed command, then retries', async () => {
    let now = 0;
    const driver = new ErgDriver(
      () => undefined,
      () => now,
    );
    const { controller, calls } = fakeTrainer(true);
    driver.attach(controller);
    driver.setTarget(250);
    await settle();
    expect(driver.current.status).toBe('error');
    driver.setTarget(250);
    expect(calls).toEqual(['released', 250]);
    now = 6000;
    driver.setTarget(250);
    await settle();
    expect(calls).toEqual(['released', 250, 250]);
  });

  it('suspends the load on low cadence and restores it', async () => {
    let now = 0;
    const driver = new ErgDriver(
      () => undefined,
      () => now,
    );
    const { controller, calls } = fakeTrainer();
    driver.attach(controller);
    driver.setTarget(300);
    await settle();
    for (now = 0; now <= 3000; now += 1000) driver.onCadence(20);
    await settle();
    expect(driver.current.status).toBe('suspended');
    for (; now <= 6000; now += 1000) driver.onCadence(90);
    await settle();
    expect(calls).toEqual(['released', 300, 'released', 300]);
    expect(driver.current.status).toBe('active');
  });
});
