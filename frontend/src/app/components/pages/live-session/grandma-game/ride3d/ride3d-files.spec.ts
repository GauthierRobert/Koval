import { afterEach, describe, expect, it, vi } from 'vitest';
import { Ride3dFiles } from './ride3d-files';

const answer = (bytes: number) =>
  new Response(new Uint8Array(bytes), { headers: { 'content-length': String(bytes) } });

describe('Ride3dFiles', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('fetches the engine and the world once, and keeps them', async () => {
    const fetched = vi.fn(async (url: URL) => answer(url.href.includes('wasm') ? 30 : 10));
    vi.stubGlobal('fetch', fetched);
    const files = new Ride3dFiles();
    expect(files.progress()).toBeNull();
    const [first, second] = await Promise.all([files.load(), files.load()]);
    expect([first, second, files.ready]).toEqual([true, true, true]);
    expect(fetched).toHaveBeenCalledTimes(2);
    expect(files.progress()).toEqual({ done: 40, total: 40 });
    expect(files.take('ride.wasm.gz')?.size).toBe(30);
  });

  it('says so when it cannot, and a later try only fetches what is missing', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    let down = true;
    const fetched = vi.fn(async (url: URL) =>
      url.href.includes('pck') && down ? new Response(null, { status: 503 }) : answer(5),
    );
    vi.stubGlobal('fetch', fetched);
    const files = new Ride3dFiles();
    expect(await files.load()).toBe(false);
    await vi.waitFor(() => expect(files.take('ride.wasm.gz')).toBeDefined());
    down = false;
    fetched.mockClear();
    expect(await files.load()).toBe(true);
    expect(fetched).toHaveBeenCalledTimes(1);
  });
});
