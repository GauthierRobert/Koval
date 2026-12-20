/**
 * The browser's own store (IndexedDB) for what the renderer bakes before a ride: made once,
 * kept for good, and found again by a hash of what it was made from. A change to the drawings
 * or to the code that bakes them changes the hash, so a stale bake is never shown; the entry it
 * replaces is deleted with it, so the store holds one bake of each kind.
 *
 * Asks the browser to keep the store when space runs short (`navigator.storage.persist`).
 * Every failure (private mode, a full disk, no IndexedDB) only means baking again.
 */

const DB = 'koval-sketch-gl';
const STORE = 'bakes';

export interface CachedBake {
  /** What the bake was made from (the hash part of its key). */
  hash: string;
  meta: unknown;
  blobs: Blob[];
}

function request<T>(r: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}

export class BakeCache {
  private constructor(private readonly db: IDBDatabase) {}

  /** Opens the store, or null where the browser has none. */
  static async open(): Promise<BakeCache | null> {
    try {
      if (typeof indexedDB === 'undefined') return null;
      const open = indexedDB.open(DB, 1);
      open.onupgradeneeded = () => open.result.createObjectStore(STORE);
      const db = await request(open);
      // Not awaited: the answer only decides whether the browser may evict it.
      void navigator.storage?.persist?.().catch(() => false);
      return new BakeCache(db);
    } catch {
      return null;
    }
  }

  /** The bake stored under `name`, if it was made from `hash`. */
  async get(name: string, hash: string): Promise<CachedBake | null> {
    try {
      const tx = this.db.transaction(STORE, 'readonly');
      const found = (await request(tx.objectStore(STORE).get(name))) as CachedBake | undefined;
      return found && found.hash === hash ? found : null;
    } catch {
      return null;
    }
  }

  /** Stores a bake under `name`, replacing the one made from anything else. */
  async put(name: string, bake: CachedBake): Promise<boolean> {
    try {
      const tx = this.db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).put(bake, name);
      await new Promise<void>((resolve, reject) => {
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error);
      });
      return true;
    } catch {
      return false;
    }
  }

  /** Forgets everything (the bench's cold start). */
  static async clear(): Promise<void> {
    if (typeof indexedDB === 'undefined') return;
    await new Promise<void>((resolve) => {
      const r = indexedDB.deleteDatabase(DB);
      r.onsuccess = r.onerror = r.onblocked = () => resolve();
    });
  }
}

/** A 53-bit hash of strings (cyrb53): enough to tell bakes apart, fast on a few MB. */
export function hashOf(...parts: string[]): string {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (const part of parts) {
    for (let i = 0; i < part.length; i++) {
      const c = part.charCodeAt(i);
      h1 = Math.imul(h1 ^ c, 2654435761);
      h2 = Math.imul(h2 ^ c, 1597334677);
    }
    h1 = Math.imul(h1 ^ 0x1f, 2654435761);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}

/** A canvas as a PNG (encoded off the page's thread by the browser). */
export function toPng(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('toBlob failed'))), 'image/png'),
  );
}

/** A stored PNG back as pixels exactly as stored (decoded off the page's thread). */
export function fromPng(blob: Blob): Promise<ImageBitmap> {
  return createImageBitmap(blob, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
}
