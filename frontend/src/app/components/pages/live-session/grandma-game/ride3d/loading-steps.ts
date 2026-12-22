/** What the loading screen tells, in order, and how much of the wait each step takes. */
export const LOADING_STEPS = ['files', 'engine', 'world', 'road', 'light'] as const;

export type LoadingStep = (typeof LOADING_STEPS)[number];

/** Where each step begins and ends on the bar (0..1), from what they take on a laptop. */
const SPAN: Record<LoadingStep, readonly [number, number]> = {
  files: [0, 0.3],
  engine: [0.3, 0.45],
  world: [0.45, 0.72],
  road: [0.72, 0.92],
  light: [0.92, 1],
};

/** How far the whole preparation is when `step` is `done` (0..1). */
export function loadedShare(step: LoadingStep, done: number): number {
  const [from, to] = SPAN[step];
  return from + (to - from) * Math.min(1, Math.max(0, done));
}
