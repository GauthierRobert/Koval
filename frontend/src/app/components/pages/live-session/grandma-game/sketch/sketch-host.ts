/**
 * Where the sketch engine runs: on the page, drawing with WebGPU (its drawings are baked
 * with the page's DOM, so it cannot move to a worker; the road's geometry is built in one
 * by the renderer itself). The scene talks to it through messages all the same.
 */
import { SketchEngine, SketchMessage, SketchReply } from './sketch-engine';

type InitMessage = Extract<SketchMessage, { type: 'init' }>;
export type HostMessage = Exclude<SketchMessage, { type: 'init' }>;
export type HostOptions = Omit<InitMessage, 'type' | 'canvas'>;

export interface SketchHost {
  send(msg: HostMessage): void;
  dispose(): void;
}

/** Starts drawing on `canvas`. Throws when the browser has no WebGPU. */
export function startSketch(
  canvas: HTMLCanvasElement,
  options: HostOptions,
  onReply: (msg: SketchReply) => void,
): SketchHost {
  if (!(navigator as Navigator & { gpu?: unknown }).gpu) throw new Error('WebGPU is not available');
  const engine = new SketchEngine((msg) => onReply(msg));
  engine.handle({ ...options, type: 'init', canvas });
  return {
    send: (msg) => engine.handle(msg),
    dispose: () => engine.handle({ type: 'dispose' }),
  };
}
