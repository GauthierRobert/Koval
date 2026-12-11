/// <reference lib="webworker" />
/**
 * The sketch view's worker: the engine draws on the canvas the page handed over, so a busy
 * page (the ride's own work, Angular, garbage collection) cannot hold a frame back.
 */
import { SketchEngine, SketchMessage } from './sketch-engine';

const engine = new SketchEngine((msg, transfer) => postMessage(msg, { transfer: transfer ?? [] }));
addEventListener('message', (event: MessageEvent<SketchMessage>) => engine.handle(event.data));
