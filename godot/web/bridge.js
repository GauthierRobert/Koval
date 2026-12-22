// Starts the Godot ride in this frame and carries messages between it and the page around it.
// The page talks with postMessage; Godot reads window.koval (see live/live.gd).
(() => {
  const inbox = [];
  const page = window.parent;
  const home = window.location.origin;
  const tell = (message) => page.postMessage({ koval: 'ride3d', ...message }, home);

  window.koval = {
    take: () => inbox.shift() ?? '',
    tell: (text) => tell(JSON.parse(text)),
  };
  window.addEventListener('message', (event) => {
    if (event.source !== page || event.origin !== home || typeof event.data !== 'string') return;
    inbox.push(event.data);
  });

  // The engine and its pack are stored gzipped: small to fetch from any host, unpacked here.
  const plain = window.fetch.bind(window);
  const files = { 'ride.wasm': 'application/wasm', 'ride.pck': 'application/octet-stream' };
  window.fetch = async (input, init) => {
    const url = new URL(typeof input === 'string' ? input : input.url, window.location.href);
    const type = files[url.pathname.split('/').pop()];
    if (!type) return plain(input, init);
    url.pathname += '.gz';
    // The page may have fetched it already (ride3d-files.ts).
    const kept = page.kovalRide3d?.take(url.pathname.split('/').pop());
    const packed = kept ? new Response(kept) : await plain(url, init);
    if (!packed.ok || !packed.body) return packed;
    // A server may already have unpacked it (Content-Encoding: gzip).
    const [peek, whole] = packed.body.tee();
    const reader = peek.getReader();
    const { value } = await reader.read();
    void reader.cancel();
    const zipped = value && value[0] === 0x1f && value[1] === 0x8b;
    const body = zipped ? whole.pipeThrough(new DecompressionStream('gzip')) : whole;
    return new Response(body, { status: 200, headers: { 'Content-Type': type } });
  };

  const engine = new Engine({
    canvas: document.getElementById('canvas'),
    executable: 'ride',
    mainPack: 'ride.pck',
    args: ['--audio-driver', 'Dummy'],
    canvasResizePolicy: 2,
    focusCanvas: false,
    experimentalVK: false,
    fileSizes: window.RIDE_SIZES ?? {},
    onProgress: (done, total) =>
      tell({ type: 'progress', step: 'engine', done: total > 0 ? done / total : 0.1 }),
    onPrintError: (...text) => console.warn('[ride3d]', ...text),
  });
  window.addEventListener('error', (event) => tell({ type: 'failed', why: String(event.message) }));
  engine.startGame().catch((error) => tell({ type: 'failed', why: String(error) }));
})();
