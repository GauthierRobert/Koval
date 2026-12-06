import { describe, expect, it, vi } from 'vitest';
import { BluetoothRemoteGATTCharacteristic } from '../models/bluetooth-types.model';
import {
  encodeSimulation,
  encodeTargetPower,
  FtmsController,
  FtmsResult,
  parseCapabilities,
  parseControlPointResponse,
} from './ftms-control.util';

function view(bytes: number[]): DataView {
  return new DataView(new Uint8Array(bytes).buffer);
}

/** A fake control point that answers each write with a programmable result code. */
function fakeControlPoint(answer: (op: number) => number = () => FtmsResult.Success) {
  let listener: ((e: Event) => void) | null = null;
  const writes: number[][] = [];
  const cp = {
    uuid: 'cp',
    startNotifications: vi.fn(async () => cp),
    readValue: vi.fn(),
    addEventListener: (_: string, l: (e: Event) => void) => (listener = l),
    removeEventListener: () => (listener = null),
    writeValueWithResponse: vi.fn(async (buf: ArrayBuffer) => {
      const bytes = [...new Uint8Array(buf)];
      writes.push(bytes);
      queueMicrotask(() =>
        listener?.({
          target: { value: view([0x80, bytes[0], answer(bytes[0])]) },
        } as unknown as Event),
      );
    }),
  };
  return { cp: cp as unknown as BluetoothRemoteGATTCharacteristic, writes };
}

const CAPS = {
  controllable: true,
  powerTarget: true,
  simulation: true,
  minPower: 0,
  maxPower: 1000,
};

describe('FTMS encoding', () => {
  it('encodes a target power as op 0x05 + sint16 LE', () => {
    expect([...encodeTargetPower(260)]).toEqual([0x05, 0x04, 0x01]);
  });

  it('parses control point responses', () => {
    expect(parseControlPointResponse(view([0x80, 0x05, 0x01]))).toEqual({
      requestOp: 5,
      result: 1,
    });
    expect(parseControlPointResponse(view([0x05, 0x01]))).toBeNull();
  });

  it('reads target-setting features and the supported power range', () => {
    const feature = view([0, 0, 0, 0, 0x08, 0x20, 0, 0]); // bit 3 power, bit 13 simulation
    const range = view([25, 0, 0xd0, 0x07, 1, 0]); // 25..2000 W
    expect(parseCapabilities(feature, range)).toEqual({
      controllable: true,
      powerTarget: true,
      simulation: true,
      minPower: 25,
      maxPower: 2000,
    });
    expect(parseCapabilities(null, null).controllable).toBe(false);
  });
});

describe('FtmsController', () => {
  it('requests control once, then sends clamped targets in order', async () => {
    const { cp, writes } = fakeControlPoint();
    const c = new FtmsController(cp, { ...CAPS, maxPower: 400 });
    await c.init();
    await Promise.all([c.setTargetPower(200), c.setTargetPower(900)]);
    expect(writes.map((w) => w[0])).toEqual([0x00, 0x07, 0x05, 0x05]);
    expect(new DataView(new Uint8Array(writes[3]).buffer).getInt16(1, true)).toBe(400);
  });

  it('re-requests control when the trainer says control is not permitted', async () => {
    let refusals = 1;
    const { cp, writes } = fakeControlPoint((op) =>
      op === 0x05 && refusals-- > 0 ? FtmsResult.ControlNotPermitted : FtmsResult.Success,
    );
    const c = new FtmsController(cp, CAPS);
    await c.init();
    await c.setTargetPower(150);
    expect(writes.map((w) => w[0])).toEqual([0x00, 0x07, 0x05, 0x00, 0x07, 0x05]);
  });

  it('rejects when the trainer refuses a command', async () => {
    const { cp } = fakeControlPoint((op) => (op === 0x05 ? FtmsResult.InvalidParameter : 1));
    const c = new FtmsController(cp, CAPS);
    await c.init();
    await expect(c.setTargetPower(150)).rejects.toThrow(/failed/);
  });

  it('releases resistance with a flat simulation when supported', async () => {
    const { cp, writes } = fakeControlPoint();
    const c = new FtmsController(cp, CAPS);
    await c.init();
    await c.release();
    expect(writes.at(-1)?.[0]).toBe(0x11);
  });

  it('sends the rider slope as an Indoor Bike Simulation (op 0x11, grade in 0.01 %)', async () => {
    expect([...encodeSimulation(-2.5)]).toEqual([0x11, 0, 0, 0x06, 0xff, 40, 51]); // -250
    const { cp, writes } = fakeControlPoint();
    const c = new FtmsController(cp, CAPS);
    await c.init();
    await c.setSimulation(4.5);
    expect(new DataView(new Uint8Array(writes.at(-1)!).buffer).getInt16(3, true)).toBe(450);
    const ergOnly = new FtmsController(fakeControlPoint().cp, { ...CAPS, simulation: false });
    await expect(ergOnly.setSimulation(3)).rejects.toThrow(/failed/);
  });
});
