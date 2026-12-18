/**
 * Where the sketch engine runs: in a worker with the canvas handed over to it when the
 * browser can (OffscreenCanvas), else on the page. The scene talks to either the same way.
 */
import { FontSource, SketchEngine, SketchMessage, SketchReply } from './sketch-engine';

type InitMessage = Extract<SketchMessage, { type: 'init' }>;
export type HostMessage = Exclude<SketchMessage, { type: 'init' }>;
export type HostOptions = Omit<InitMessage, 'type' | 'canvas' | 'fonts'>;

export interface SketchHost {
  send(msg: HostMessage): void;
  dispose(): void;
  /** True when the drawing runs on its own thread. */
  readonly threaded: boolean;
}

/**
 * Starts drawing on `canvas`. If the worker cannot start, the canvas (which then belongs to
 * it for good) is replaced in the page by a copy drawn from the page. Throws when the
 * browser has no 2D canvas at all.
 */
export function startSketch(
  canvas: HTMLCanvasElement,
  options: HostOptions,
  onReply: (msg: SketchReply) => void,
): SketchHost {
  const canWork =
    typeof Worker !== 'undefined' &&
    typeof OffscreenCanvas !== 'undefined' &&
    typeof canvas.transferControlToOffscreen === 'function';
  if (!canWork) return onPage(canvas, options, onReply);

  let worker: Worker | null = null;
  let fallback: SketchHost | null = null;
  /** Kept so a host that falls back to the page starts from the latest of everything. */
  const latest = new Map<string, HostMessage>();
  const toPage = () => {
    if (fallback) return;
    worker?.terminate();
    worker = null;
    // The first canvas now belongs to the dead worker: draw on a copy of it.
    const copy = canvas.cloneNode(false) as HTMLCanvasElement;
    canvas.replaceWith(copy);
    try {
      fallback = onPage(copy, options, onReply);
      latest.forEach((msg) => fallback?.send(msg));
    } catch {
      // No canvas either: the scene reports it through its own timeout.
    }
  };
  try {
    worker = new Worker(new URL('./sketch.worker', import.meta.url), { type: 'module' });
    worker.addEventListener('error', toPage);
    worker.addEventListener('message', (event: MessageEvent<SketchReply>) => onReply(event.data));
    const offscreen = canvas.transferControlToOffscreen();
    const init: SketchMessage = {
      ...options,
      type: 'init',
      canvas: offscreen,
      fonts: fontSources('Inter'),
    };
    worker.postMessage(init, [offscreen]);
  } catch {
    toPage();
  }
  return {
    get threaded() {
      return worker !== null;
    },
    send: (msg) => {
      if (msg.type !== 'capture') latest.set(msg.type, msg);
      // What an engine started later (the fallback) must start from.
      if (msg.type === 'resize') {
        options.width = msg.width;
        options.height = msg.height;
        options.dpr = msg.dpr;
      }
      if (msg.type === 'settings') options.settings = msg.settings;
      if (msg.type === 'motion') options.reducedMotion = msg.reduced;
      if (fallback) fallback.send(msg);
      else worker?.postMessage(msg);
    },
    dispose: () => {
      fallback?.dispose();
      worker?.postMessage({ type: 'dispose' } satisfies SketchMessage);
      worker?.terminate();
    },
  };
}

function onPage(
  canvas: HTMLCanvasElement,
  options: HostOptions,
  onReply: (msg: SketchReply) => void,
): SketchHost {
  const engine = new SketchEngine((msg) => onReply(msg));
  engine.handle({ ...options, type: 'init', canvas, fonts: [] });
  return {
    threaded: false,
    send: (msg) => engine.handle(msg),
    dispose: () => engine.handle({ type: 'dispose' }),
  };
}

/** Latin subsets cover the game's languages; the others would only cost downloads. */
const LATIN = /U\+0000|U\+0100/i;

/**
 * The page's @font-face files for `family`, so a worker can load the same font: it shares
 * the HTTP cache with the page but not its loaded fonts.
 */
export function fontSources(family: string): FontSource[] {
  const out: FontSource[] = [];
  for (const sheet of Array.from(document.styleSheets)) {
    let rules: CSSRuleList;
    try {
      rules = sheet.cssRules;
    } catch {
      continue; // a stylesheet from another origin
    }
    for (const rule of Array.from(rules)) {
      if (!(rule instanceof CSSFontFaceRule)) continue;
      const style = rule.style;
      const name = style.getPropertyValue('font-family').replace(/['"]/g, '').trim();
      const range = style.getPropertyValue('unicode-range');
      if (name !== family || (range && !LATIN.test(range))) continue;
      const base = sheet.href ?? document.baseURI;
      const src = style
        .getPropertyValue('src')
        .replace(/url\((['"]?)([^'")]+)\1\)/g, (_, _q, url) => `url("${new URL(url, base).href}")`);
      if (!src) continue;
      out.push({
        family,
        src,
        descriptors: {
          weight: style.getPropertyValue('font-weight') || 'normal',
          style: style.getPropertyValue('font-style') || 'normal',
          ...(range ? { unicodeRange: range } : {}),
        },
      });
    }
  }
  return out;
}
