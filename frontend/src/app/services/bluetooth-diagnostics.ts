/**
 * A short, copyable trace of what the Bluetooth stack did: which services a device exposes, which
 * protocol was picked, the first raw packets and how many arrived. Users paste it when a trainer
 * connects but shows no data; nothing here leaves the browser on its own.
 */

const MAX_LINES = 300;
/** Raw packets logged per connection: enough to read the flags without flooding the trace. */
const RAW_PACKETS_LOGGED = 8;

export class BluetoothDiagnostics {
  private readonly lines: string[] = [];
  private readonly packets = new Map<string, { count: number; last: string; lastAt: number }>();
  private readonly loggedRaw = new Map<string, number>();
  private readonly startedAt = Date.now();

  log(role: string, message: string): void {
    const t = ((Date.now() - this.startedAt) / 1000).toFixed(1).padStart(7);
    this.lines.push(`${t}s [${role}] ${message}`);
    if (this.lines.length > MAX_LINES) this.lines.splice(0, this.lines.length - MAX_LINES);
  }

  /** A new connection: the next packets are logged in full again. */
  resetPackets(role: string): void {
    this.loggedRaw.set(role, 0);
  }

  packet(role: string, data: DataView, decoded: unknown): void {
    const hex = toHex(data);
    const entry = this.packets.get(role) ?? { count: 0, last: '', lastAt: 0 };
    entry.count++;
    entry.last = hex;
    entry.lastAt = Date.now();
    this.packets.set(role, entry);
    const logged = this.loggedRaw.get(role) ?? 0;
    if (logged < RAW_PACKETS_LOGGED) {
      this.loggedRaw.set(role, logged + 1);
      this.log(role, `packet #${entry.count} ${hex} → ${JSON.stringify(decoded)}`);
    }
  }

  report(): string {
    const now = Date.now();
    const counts = [...this.packets.entries()].map(
      ([role, p]) =>
        `  ${role}: ${p.count} packets, last ${((now - p.lastAt) / 1000).toFixed(1)}s ago: ${p.last}`,
    );
    return [
      'Koval Bluetooth diagnostic',
      `date: ${new Date(now).toISOString()}`,
      `browser: ${globalThis.navigator?.userAgent ?? 'unknown'}`,
      'packets:',
      ...(counts.length ? counts : ['  none']),
      'trace:',
      ...this.lines,
    ].join('\n');
  }
}

export function toHex(data: DataView): string {
  const bytes: string[] = [];
  for (let i = 0; i < data.byteLength; i++)
    bytes.push(data.getUint8(i).toString(16).padStart(2, '0'));
  return bytes.join(' ');
}

export function describeError(err: unknown): string {
  if (typeof err === 'object' && err !== null) {
    const e = err as { name?: unknown; message?: unknown };
    return `${String(e.name ?? 'Error')}: ${String(e.message ?? '')}`;
  }
  return String(err);
}
