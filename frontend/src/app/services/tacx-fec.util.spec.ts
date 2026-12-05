import { describe, expect, it } from 'vitest';
import {
  decodeFecMessage,
  encodeFecMessage,
  encodeFecTargetPower,
  encodeFecTrackResistance,
  parseFecData,
} from './tacx-fec.util';

const view = (bytes: Uint8Array | number[]) => new DataView(new Uint8Array(bytes).buffer);

describe('Tacx FE-C over BLE', () => {
  it('frames a page as an ANT broadcast message with an XOR checksum', () => {
    const msg = encodeFecMessage(new Uint8Array([0x31, 0xff, 0xff, 0xff, 0xff, 0xff, 0x20, 0x03]));
    expect([...msg.slice(0, 4)]).toEqual([0xa4, 0x09, 0x4e, 0x05]);
    expect(msg[12]).toBe(msg.slice(0, 12).reduce((a, b) => a ^ b, 0));
    expect(decodeFecMessage(view(msg))).toEqual(msg.slice(4, 12));
  });

  it('rejects a corrupted message', () => {
    const msg = encodeFecTargetPower(200);
    msg[8] ^= 0x01;
    expect(decodeFecMessage(view(msg))).toBeNull();
    expect(decodeFecMessage(view([0xa4, 0x09]))).toBeNull();
  });

  it('encodes target power in quarter watts (page 49)', () => {
    const page = decodeFecMessage(view(encodeFecTargetPower(200)))!;
    expect(page[0]).toBe(0x31);
    expect(page[6] | (page[7] << 8)).toBe(800);
  });

  it('encodes a flat road with Crr 0.004 (page 51)', () => {
    const page = decodeFecMessage(view(encodeFecTrackResistance(0)))!;
    expect(page[0]).toBe(0x33);
    expect(page[5] | (page[6] << 8)).toBe(20000); // (0 % + 200) / 0.01
    expect(page[7]).toBe(80); // 0.004 / 5e-5
    const climb = decodeFecMessage(view(encodeFecTrackResistance(-5.5)))!;
    expect(climb[5] | (climb[6] << 8)).toBe(19450);
  });

  it('reads speed and heart rate from page 16, cadence and power from page 25', () => {
    const speed = 10_000; // 0.001 m/s → 36 km/h
    const general = encodeFecMessage(
      new Uint8Array([0x10, 25, 0, 0, speed & 0xff, speed >> 8, 142, 0x30]),
    );
    expect(parseFecData(view(general))).toEqual({ speed: 36, heartRate: 142 });

    const power = 0x123; // 291 W over 12 bits
    const trainer = encodeFecMessage(new Uint8Array([0x19, 0, 93, 0, 0, 0x23, 0x01 | 0x30, 0x30]));
    expect(parseFecData(view(trainer))).toEqual({ cadence: 93, power });
  });

  it('ignores invalid fields and unrelated pages', () => {
    const noHr = encodeFecMessage(new Uint8Array([0x10, 25, 0, 0, 0xff, 0xff, 0xff, 0]));
    expect(parseFecData(view(noHr))).toEqual({});
    const calibration = encodeFecMessage(new Uint8Array([0x01, 0, 0, 0, 0, 0, 0, 0]));
    expect(parseFecData(view(calibration))).toEqual({});
  });
});
