import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DeviceConnectionState, DeviceRole } from '../models/bluetooth-types.model';
import { BluetoothService } from './bluetooth.service';

type Listener = (e: Event) => void;

/** Minimal fake of a FTMS trainer as Web Bluetooth exposes it. */
function fakeTrainer() {
  const writes: number[][] = [];
  let dataListener: Listener | null = null;
  let cpListener: Listener | null = null;
  let disconnectListener: Listener | null = null;
  const view = (bytes: number[]) => new DataView(new Uint8Array(bytes).buffer);
  const characteristic = (uuid: number) => ({
    uuid: String(uuid),
    startNotifications: vi.fn(async () => undefined),
    readValue: vi.fn(
      async () =>
        uuid === 0x2acc
          ? view([0, 0, 0, 0, 0x08, 0x20, 0, 0]) // power target + simulation
          : view([0, 0, 0xe8, 0x03, 1, 0]), // 0..1000 W
    ),
    addEventListener: (_: string, l: Listener) => {
      if (uuid === 0x2ad2) dataListener = l;
      else cpListener = l;
    },
    removeEventListener: () => undefined,
    writeValueWithResponse: vi.fn(async (buf: ArrayBuffer) => {
      const bytes = [...new Uint8Array(buf)];
      writes.push(bytes);
      queueMicrotask(() =>
        cpListener?.({ target: { value: view([0x80, bytes[0], 0x01]) } } as unknown as Event),
      );
    }),
  });
  const service = { getCharacteristic: vi.fn(async (uuid: number) => characteristic(uuid)) };
  const gatt = {
    connected: false,
    connect: vi.fn(async () => {
      gatt.connected = true;
      return server;
    }),
    disconnect: vi.fn(() => (gatt.connected = false)),
  };
  const server = { ...gatt, getPrimaryService: vi.fn(async () => service) };
  const device = {
    id: 'trainer-1',
    name: 'KICKR',
    gatt,
    addEventListener: (_: string, l: Listener) => (disconnectListener = l),
    removeEventListener: () => (disconnectListener = null),
  };
  return {
    device,
    gatt,
    writes,
    /** Indoor bike data with power only (flags: more data + power). */
    sendPower(watts: number) {
      const v = new DataView(new ArrayBuffer(4));
      v.setUint16(0, 0x41, true);
      v.setInt16(2, watts, true);
      dataListener?.({ target: { value: v } } as unknown as Event);
    },
    drop() {
      gatt.connected = false;
      disconnectListener?.(new Event('gattserverdisconnected'));
    },
  };
}

const flush = () => vi.advanceTimersByTimeAsync(0);

describe('BluetoothService', () => {
  let trainer: ReturnType<typeof fakeTrainer>;

  beforeEach(() => {
    vi.useFakeTimers();
    trainer = fakeTrainer();
    Object.defineProperty(globalThis, 'isSecureContext', { value: true, configurable: true });
    Object.defineProperty(navigator, 'bluetooth', {
      value: { requestDevice: vi.fn(async () => trainer.device) },
      configurable: true,
    });
  });

  afterEach(() => {
    TestBed.resetTestingModule();
    delete (navigator as unknown as Record<string, unknown>)['bluetooth'];
    vi.useRealTimers();
  });

  it('pairs a trainer, streams power and drives ERG targets', async () => {
    const svc = TestBed.inject(BluetoothService);
    expect(svc.isSupported).toBe(true);
    await svc.pair('trainer');
    await flush();

    let devices!: Record<DeviceRole, DeviceConnectionState>;
    svc.devices$.subscribe((d) => (devices = d));
    expect(devices.trainer).toMatchObject({ status: 'connected', deviceName: 'KICKR' });

    trainer.sendPower(215);
    expect(svc.currentMetrics.power).toBe(215);

    svc.setTargetPower(250);
    await flush();
    const ops = trainer.writes.map((w) => w[0]);
    // request control, start, release (flat sim, no target yet), then the target
    expect(ops).toEqual([0x00, 0x07, 0x11, 0x05]);
    expect(new DataView(new Uint8Array(trainer.writes[3]).buffer).getInt16(1, true)).toBe(250);

    svc.setErgEnabled(false);
    await flush();
    expect(trainer.writes.at(-1)?.[0]).toBe(0x11);
  });

  it('reconnects after an unexpected drop and restores the ERG target', async () => {
    const svc = TestBed.inject(BluetoothService);
    await svc.pair('trainer');
    svc.setTargetPower(180);
    await flush();
    const before = trainer.writes.length;

    trainer.drop();
    let status = '';
    svc.devices$.subscribe((d) => (status = d.trainer.status));
    expect(status).toBe('reconnecting');

    await vi.advanceTimersByTimeAsync(1000);
    expect(status).toBe('connected');
    const after = trainer.writes.slice(before).map((w) => w[0]);
    expect(after).toEqual([0x00, 0x07, 0x05]); // control is re-requested, target re-sent
  });

  it('zeroes power once the trainer stops reporting', async () => {
    const svc = TestBed.inject(BluetoothService);
    await svc.pair('trainer');
    trainer.sendPower(200);
    await vi.advanceTimersByTimeAsync(4000);
    expect(svc.currentMetrics.power).toBe(0);
  });

  it('treats a closed chooser as a cancel, not an error', async () => {
    (
      navigator as unknown as { bluetooth: { requestDevice: () => Promise<never> } }
    ).bluetooth.requestDevice = () =>
      Promise.reject(new DOMException('cancelled', 'NotFoundError'));
    const svc = TestBed.inject(BluetoothService);
    await svc.pair('heartRate');
    let state = {} as { status?: string };
    svc.devices$.subscribe((d) => (state = d.heartRate));
    expect(state.status).toBe('disconnected');
  });

  it('forgets a device without reconnecting', async () => {
    const svc = TestBed.inject(BluetoothService);
    await svc.pair('trainer');
    svc.forget('trainer');
    await vi.advanceTimersByTimeAsync(5000);
    expect(trainer.gatt.connect).toHaveBeenCalledTimes(1);
    expect(trainer.gatt.disconnect).toHaveBeenCalled();
  });
});
