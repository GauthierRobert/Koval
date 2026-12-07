import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { vi } from 'vitest';
import { DeviceConnectionState, DeviceRole, ErgState } from '../models/bluetooth-types.model';
import { BluetoothService, DataAge } from './bluetooth.service';
import { FtmsOp } from './ftms-control.util';
import { FecPage } from './tacx-fec.util';
import { VirtualBluetooth } from './virtual-trainer/virtual-gatt';
import { VirtualHeartRateStrap } from './virtual-trainer/virtual-heart-rate-strap';
import {
  VirtualSmartTrainer,
  VirtualTrainerOptions,
} from './virtual-trainer/virtual-smart-trainer';

const steady = { noiseW: 0, cadence: 90, freePower: 150 };

describe('BluetoothService (against virtual GATT devices)', () => {
  let bluetooth: VirtualBluetooth;
  let trainer: VirtualSmartTrainer;
  let svc: BluetoothService;

  function install(options: VirtualTrainerOptions = {}, extra: VirtualHeartRateStrap[] = []) {
    trainer = new VirtualSmartTrainer({ name: 'Test Trainer', rider: steady, seed: 7, ...options });
    bluetooth = new VirtualBluetooth([trainer.device, ...extra.map((s) => s.device)]);
    Object.defineProperty(navigator, 'bluetooth', { value: bluetooth, configurable: true });
    svc = TestBed.inject(BluetoothService);
  }

  /** Lets simulated radio latency elapse while a pairing (or toggle) runs. */
  const settle = async (work: Promise<unknown>) => {
    let done = false;
    void work.finally(() => (done = true));
    for (let i = 0; i < 20 && !done; i++) {
      await vi.dynamicImportSettled();
      await vi.advanceTimersByTimeAsync(20);
    }
    await work;
  };
  /** Like a page reload: a fresh service, same browser grants and storage, the device stays on. */
  const reload = () => {
    svc.disconnectAll();
    TestBed.resetTestingModule();
    svc = TestBed.inject(BluetoothService);
  };
  const devices = () => {
    let value!: Record<DeviceRole, DeviceConnectionState>;
    svc.devices$.subscribe((d) => (value = d)).unsubscribe();
    return value;
  };
  const erg = () => {
    let value!: ErgState;
    svc.ergState$.subscribe((s) => (value = s)).unsubscribe();
    return value;
  };

  beforeEach(() => {
    vi.useFakeTimers();
    localStorage.clear();
    Object.defineProperty(globalThis, 'isSecureContext', { value: true, configurable: true });
  });

  afterEach(() => {
    svc?.disconnectAll();
    TestBed.resetTestingModule();
    delete (navigator as unknown as Record<string, unknown>)['bluetooth'];
    vi.useRealTimers();
  });

  it('pairs an FTMS trainer, streams its data and holds ERG targets', async () => {
    install();
    await settle(svc.pair('trainer'));
    await vi.advanceTimersByTimeAsync(100);
    expect(devices().trainer).toMatchObject({
      status: 'connected',
      deviceName: 'Test Trainer',
    });
    // The chooser offers older Tacx units too, and allows every service used later.
    expect(bluetooth.requests[0].filters?.length).toBe(2);

    svc.setTargetPower(250);
    await vi.advanceTimersByTimeAsync(5000);
    expect(trainer.acceptedOps).toEqual([
      FtmsOp.RequestControl,
      FtmsOp.StartOrResume,
      FtmsOp.SetSimulation, // released until the workout asks for power
      FtmsOp.SetTargetPower,
    ]);
    expect(erg()).toMatchObject({ status: 'active', targetWatts: 250 });
    expect(svc.currentMetrics.power).toBeCloseTo(250, -1);
    expect(svc.currentMetrics.cadence).toBe(90);
    expect(svc.currentMetrics.speed).toBeGreaterThan(25); // km/h at 250 W, Cw 0.51

    svc.setErgEnabled(false);
    await vi.advanceTimersByTimeAsync(5000);
    expect(trainer.acceptedOps.at(-1)).toBe(FtmsOp.SetSimulation);
    expect(erg().status).toBe('off');
    expect(svc.currentMetrics.power).toBeCloseTo(150, -1); // back to the rider's own effort
  });

  it('only sends a target when it changes', async () => {
    install();
    await settle(svc.pair('trainer'));
    for (let i = 0; i < 10; i++) {
      svc.setTargetPower(200);
      await vi.advanceTimersByTimeAsync(1000);
    }
    expect(trainer.acceptedOps.filter((op) => op === FtmsOp.SetTargetPower)).toHaveLength(1);
  });

  it('clamps targets to the trainer power range', async () => {
    install({ powerRange: [25, 800] });
    await settle(svc.pair('trainer'));
    svc.setTargetPower(1200);
    await vi.advanceTimersByTimeAsync(500);
    expect(trainer.physics.ergTarget).toBe(800);
  });

  it('reports how fresh each device data is, and traces the link for diagnostics', async () => {
    const dataAge = () => {
      let value!: DataAge;
      svc.dataAge$.subscribe((a) => (value = a)).unsubscribe();
      return value;
    };
    install();
    expect(dataAge().trainer).toBeNull();

    await settle(svc.pair('trainer'));
    await vi.advanceTimersByTimeAsync(2000);
    expect(dataAge().trainer).toBeLessThan(2);
    expect(dataAge().heartRate).toBeNull();

    const report = svc.diagnosticsReport();
    expect(report).toContain('protocol ftms');
    expect(report).toContain('notifications started');
    expect(report).toMatch(/trainer: \d+ packets/);

    svc.forget('trainer');
    await vi.advanceTimersByTimeAsync(1000);
    expect(dataAge().trainer).toBeNull();
  });

  it('copes with Indoor Bike Data split over several notifications', async () => {
    install({ splitPackets: true });
    await settle(svc.pair('trainer'));
    svc.setTargetPower(180);
    await vi.advanceTimersByTimeAsync(5000);
    expect(svc.currentMetrics.power).toBeCloseTo(180, -1);
    expect(svc.currentMetrics.cadence).toBe(90);
    expect(svc.currentMetrics.speed).toBeGreaterThan(20);
  });

  it('reconnects after a drop, asks for control again and restores the target', async () => {
    install();
    await settle(svc.pair('trainer'));
    svc.setTargetPower(180);
    await vi.advanceTimersByTimeAsync(1000);
    const before = trainer.log.length;

    trainer.device.dropLink();
    expect(devices().trainer.status).toBe('reconnecting');
    expect(erg().status).toBe('off');

    await vi.advanceTimersByTimeAsync(1500);
    expect(devices().trainer.status).toBe('connected');
    expect(trainer.log.slice(before).map((r) => r.op)).toEqual([
      FtmsOp.RequestControl,
      FtmsOp.StartOrResume,
      FtmsOp.SetTargetPower,
    ]);
    expect(trainer.physics.ergTarget).toBe(180);
  });

  it('takes control back when another app grabs the trainer', async () => {
    install();
    await settle(svc.pair('trainer'));
    svc.setTargetPower(220);
    await vi.advanceTimersByTimeAsync(1000);

    trainer.takeControlAway();
    expect(trainer.physics.mode).toBe('free');
    await vi.advanceTimersByTimeAsync(1000);
    expect(trainer.hasControl).toBe(true);
    expect(trainer.physics).toMatchObject({ mode: 'erg', ergTarget: 220 });
  });

  it('releases the load when cadence collapses and restores it once the rider spins up', async () => {
    install();
    await settle(svc.pair('trainer'));
    svc.setTargetPower(300);
    await vi.advanceTimersByTimeAsync(3000);
    expect(erg().status).toBe('active');

    trainer.physics.rider.cadence = 20; // grinding to a halt
    await vi.advanceTimersByTimeAsync(8000);
    expect(erg().status).toBe('suspended');
    expect(trainer.physics.mode).toBe('sim');

    trainer.physics.rider.cadence = 92;
    await vi.advanceTimersByTimeAsync(8000);
    expect(erg()).toMatchObject({ status: 'active', targetWatts: 300 });
    expect(trainer.physics).toMatchObject({ mode: 'erg', ergTarget: 300 });
  });

  it('drives older Tacx trainers through ANT+ FE-C over BLE', async () => {
    install({ protocols: ['tacx-fec'], name: 'Tacx Neo (FE-C)' });
    await settle(svc.pair('trainer'));
    svc.setTargetPower(240);
    await vi.advanceTimersByTimeAsync(5000);
    expect(devices().trainer.status).toBe('connected');
    expect(trainer.acceptedOps).toEqual([FecPage.TrackResistance, FecPage.TargetPower]);
    expect(trainer.physics).toMatchObject({ mode: 'erg', ergTarget: 240 });
    expect(svc.currentMetrics.power).toBeCloseTo(240, -1);
    expect(svc.currentMetrics.cadence).toBe(90);
    expect(erg().status).toBe('active');
  });

  it('switches an FTMS trainer to SIM mode at the rider slope and back to ERG', async () => {
    install();
    await settle(svc.pair('trainer'));
    svc.setTargetPower(250);
    await vi.advanceTimersByTimeAsync(2000);
    expect(erg().simulationSupported).toBe(true);

    svc.setResistanceMode('sim');
    svc.setGrade(6);
    await vi.advanceTimersByTimeAsync(3000);
    expect(trainer.physics).toMatchObject({ mode: 'sim' });
    expect(trainer.physics.sim.grade).toBe(6);
    expect(erg()).toMatchObject({ mode: 'sim', gradePercent: 6, status: 'active' });
    // The rider's own effort on a 6 % slope: slower than on the flat.
    expect(svc.currentMetrics.power).toBeCloseTo(150, -1);
    expect(svc.currentMetrics.speed).toBeLessThan(20);

    // A reconnect re-sends the slope, not a target power.
    trainer.device.dropLink();
    await vi.advanceTimersByTimeAsync(2000);
    expect(trainer.physics.sim.grade).toBe(6);
    expect(trainer.log.at(-1)?.op).toBe(FtmsOp.SetSimulation);

    svc.setResistanceMode('erg');
    await vi.advanceTimersByTimeAsync(2000);
    expect(trainer.physics).toMatchObject({ mode: 'erg', ergTarget: 250 });
  });

  it('drives the slope of an FE-C trainer with track resistance (page 51)', async () => {
    install({ protocols: ['tacx-fec'] });
    await settle(svc.pair('trainer'));
    svc.setResistanceMode('sim');
    svc.setGrade(-3.5);
    await vi.advanceTimersByTimeAsync(2000);
    expect(trainer.acceptedOps.at(-1)).toBe(FecPage.TrackResistance);
    expect(trainer.physics.mode).toBe('sim');
    expect(trainer.physics.sim.grade).toBeCloseTo(-3.5, 5);
  });

  it('prefers FTMS when a trainer offers both protocols', async () => {
    install({ protocols: ['ftms', 'tacx-fec'] });
    await settle(svc.pair('trainer'));
    svc.setTargetPower(200);
    await vi.advanceTimersByTimeAsync(2000);
    expect(trainer.log.every((r) => r.protocol === 'ftms')).toBe(true);
  });

  it('shows a read-only trainer as streaming without ERG', async () => {
    install({ supportsErg: false, supportsSimulation: false });
    await settle(svc.pair('trainer'));
    svc.setTargetPower(200);
    await vi.advanceTimersByTimeAsync(3000);
    expect(erg().status).toBe('unavailable');
    expect(trainer.log).toEqual([]);
    expect(svc.currentMetrics.power).toBe(150);
  });

  it('prefers the chest strap heart rate and zeroes data once the trainer goes quiet', async () => {
    const strap = new VirtualHeartRateStrap(() => 141);
    install({}, [strap]);
    await settle(svc.pair('trainer'));
    await settle(svc.pair('heartRate'));
    await vi.advanceTimersByTimeAsync(3000);
    expect(svc.currentMetrics.heartRate).toBe(141);

    trainer.device.unreachable = true;
    trainer.device.dropLink();
    await vi.advanceTimersByTimeAsync(4000);
    expect(svc.currentMetrics.power).toBe(0);
  });

  it('treats a closed chooser as a cancel, not an error', async () => {
    install();
    await settle(svc.pair('heartRate')); // no strap around: the chooser is closed
    expect(devices().heartRate.status).toBe('disconnected');
  });

  it('forgets a device without reconnecting', async () => {
    install();
    await settle(svc.pair('trainer'));
    svc.forget('trainer');
    await vi.advanceTimersByTimeAsync(5000);
    expect(trainer.device.connectCount.value).toBe(1);
    expect(trainer.device.isConnected).toBe(false);
  });

  it('simulation pairs virtual devices through the real Bluetooth stack', async () => {
    install();
    await settle(svc.toggleSimulation(true));
    await vi.advanceTimersByTimeAsync(100);
    expect(devices().trainer).toMatchObject({ status: 'connected' });
    expect(devices().heartRate).toMatchObject({ status: 'connected' });

    svc.setTargetPower(210);
    await vi.advanceTimersByTimeAsync(6000);
    expect(Math.abs(svc.currentMetrics.power - 210)).toBeLessThanOrEqual(10);
    expect(svc.currentMetrics.heartRate).toBeGreaterThan(60);

    await settle(svc.toggleSimulation(false));
    expect(devices().trainer.status).toBe('disconnected');
    expect(devices().heartRate.status).toBe('disconnected');
  });

  it('keeps a real trainer when simulation is switched on', async () => {
    install();
    await settle(svc.pair('trainer'));
    await settle(svc.toggleSimulation(true));
    await vi.advanceTimersByTimeAsync(100);
    expect(devices().trainer.deviceName).toBe('Test Trainer'); // the real one stays
    expect(trainer.device.isConnected).toBe(true);
    expect(devices().heartRate.deviceName).toBe('Koval Virtual HRM');

    await settle(svc.toggleSimulation(false));
    expect(devices().trainer.status).toBe('connected');
    expect(devices().heartRate.status).toBe('disconnected');
  });
  it('reconnects a trainer paired on an earlier visit without opening the chooser', async () => {
    install();
    await settle(svc.pair('trainer'));
    reload();
    expect(devices().trainer.status).toBe('disconnected');

    svc.toggleDeviceManager(true);
    await settle(svc.restoreKnownDevices());
    await vi.advanceTimersByTimeAsync(100);
    expect(devices().trainer).toMatchObject({ status: 'connected', deviceName: 'Test Trainer' });
    expect(bluetooth.requests.length).toBe(1); // only the first pairing used the chooser

    svc.setTargetPower(230);
    await vi.advanceTimersByTimeAsync(3000);
    expect(trainer.acceptedOps).toContain(FtmsOp.SetTargetPower);
  });

  it('reconnects last time trainer through a name-filtered chooser when getDevices is missing', async () => {
    install();
    await settle(svc.pair('trainer'));
    reload();
    // Chrome's default: no getDevices(), so no silent reconnection.
    Object.defineProperty(bluetooth, 'getDevices', { value: undefined, configurable: true });

    expect(svc.reconnectLastTrainer()).toBe(true);
    expect(svc.hasLiveSource).toBe(true); // a ride starting now does not open the device manager
    await settle(Promise.resolve());
    await vi.advanceTimersByTimeAsync(500);

    expect(devices().trainer).toMatchObject({ status: 'connected', deviceName: 'Test Trainer' });
    // The chooser lists only that trainer, and every trainer service stays allowed.
    expect(bluetooth.requests.at(-1)?.filters).toEqual([{ name: 'Test Trainer' }]);
    expect(bluetooth.requests.at(-1)?.optionalServices).toEqual(
      bluetooth.requests[0].optionalServices,
    );
    // Already connected: nothing more to do.
    expect(svc.reconnectLastTrainer()).toBe(false);
  });

  it('leaves reconnection to the device manager where getDevices exists, or when nothing is known', async () => {
    install();
    expect(svc.reconnectLastTrainer()).toBe(false); // nothing paired before
    await settle(svc.pair('trainer'));
    reload();
    expect(svc.reconnectLastTrainer()).toBe(false); // silent restore handles it
    expect(bluetooth.requests.length).toBe(1);
  });

  it('stays quietly disconnected when a remembered trainer is switched off', async () => {
    install();
    await settle(svc.pair('trainer'));
    reload();
    trainer.device.unreachable = true;

    const restoring = svc.restoreKnownDevices();
    await vi.advanceTimersByTimeAsync(100);
    expect(devices().trainer.status).toBe('connecting');
    await vi.advanceTimersByTimeAsync(11_000);
    await restoring;
    expect(devices().trainer.status).toBe('disconnected'); // no error: the user can just pair
  });

  it('does not reconnect a device the user forgot', async () => {
    install();
    await settle(svc.pair('trainer'));
    svc.forget('trainer');
    reload();
    await settle(svc.restoreKnownDevices());
    expect(devices().trainer.status).toBe('disconnected');
    expect(trainer.device.connectCount.value).toBe(1);
  });

  it('does not remember simulated devices', async () => {
    install();
    await settle(svc.toggleSimulation(true));
    await vi.advanceTimersByTimeAsync(100);
    expect(localStorage.getItem('koval.bluetooth.knownDevices')).toBeNull();
  });
});
