/**
 * The worker that builds stages (gl-stage.ts) off the page's thread. One request at a time;
 * the renderer only ever asks for the newest course.
 */
import { StageReply, StageRequest, buildStage, stageTransfers } from './gl-stage';

const scope = self as unknown as {
  onmessage: ((e: MessageEvent<StageRequest>) => void) | null;
  postMessage(message: StageReply, transfer: Transferable[]): void;
};

scope.onmessage = (e) => {
  const { id, input } = e.data;
  try {
    const data = buildStage(input);
    scope.postMessage({ id, data }, stageTransfers(data));
  } catch (err) {
    scope.postMessage({ id, error: String((err as Error)?.stack ?? err) }, []);
  }
};
