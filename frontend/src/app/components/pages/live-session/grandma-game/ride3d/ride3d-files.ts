/**
 * The 3D ride's engine and world (some 13 MB), fetched ahead of time: they start coming while
 * the rider is still choosing a start, and stay in memory for the frame that draws the ride
 * (its bridge.js asks `window.kovalRide3d` for them), so a second start waits for nothing.
 */
import { signal } from '@angular/core';

const FILES = ['ride.wasm.gz', 'ride.pck.gz'] as const;
/** What they weigh together, bytes: only for the bar, until each answer tells its own. */
const EXPECTED = 13_000_000;

export interface Downloaded {
  /** Bytes here so far, and in all. */
  done: number;
  total: number;
}

export class Ride3dFiles {
  /** What has come so far; null before anything was asked for. */
  readonly progress = signal<Downloaded | null>(null);
  /** Everything is here. */
  ready = false;
  private loading?: Promise<boolean>;
  private readonly kept = new Map<string, Blob>();

  /**
   * Starts (or joins) the download: true once all is here, false when it cannot be had this
   * way; the frame then fetches what is missing by itself. A later call tries again.
   */
  load(): Promise<boolean> {
    return (this.loading ??= this.fetchAll());
  }

  /** The file as it was fetched, for the frame. */
  take(name: string): Blob | undefined {
    return this.kept.get(name);
  }

  private async fetchAll(): Promise<boolean> {
    const done = new Map<string, number>();
    const total = new Map<string, number>();
    const tell = () => {
      const sum = (of: Map<string, number>) => [...of.values()].reduce((a, b) => a + b, 0);
      const all = total.size === FILES.length ? sum(total) : Math.max(EXPECTED, sum(done));
      this.progress.set({ done: Math.min(sum(done), all), total: all });
    };
    tell();
    try {
      await Promise.all(
        FILES.map(async (name) => {
          if (this.kept.has(name)) return;
          const answer = await fetch(new URL(`ride3d/${name}`, document.baseURI));
          if (!answer.ok || !answer.body) throw new Error(`${name}: ${answer.status}`);
          const length = Number(answer.headers.get('content-length'));
          if (length > 0) total.set(name, length);
          const parts: BlobPart[] = [];
          const reader = answer.body.getReader();
          for (let bytes = 0; ;) {
            const { value, done: over } = await reader.read();
            if (over) break;
            parts.push(value as Uint8Array<ArrayBuffer>);
            done.set(name, (bytes += value.length));
            tell();
          }
          this.kept.set(name, new Blob(parts));
        }),
      );
    } catch (error) {
      console.warn('The 3D ride could not be fetched ahead:', error);
      this.loading = undefined;
      return false;
    }
    this.ready = true;
    return true;
  }
}

declare global {
  interface Window {
    /** Read by the frame that draws the ride (godot/web/bridge.js). */
    kovalRide3d?: Ride3dFiles;
  }
}

/** One for the page: a ride left and started again finds everything here. */
export function ride3dFiles(): Ride3dFiles {
  return (window.kovalRide3d ??= new Ride3dFiles());
}
