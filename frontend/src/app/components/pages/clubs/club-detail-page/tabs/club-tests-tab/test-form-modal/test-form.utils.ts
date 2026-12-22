import { TestSegment } from '../../../../../../../services/club-test.service';

/** SpEL-safe short ID — `<prefix><8 hex chars>`. Retries on the rare collision with existing IDs. */
export function newTestItemId(prefix: 's' | 'r', existing: string[]): string {
  const taken = new Set(existing);
  for (let i = 0; i < 8; i++) {
    const candidate = prefix + Math.random().toString(16).slice(2, 10).padEnd(8, '0');
    if (!taken.has(candidate)) return candidate;
  }
  return prefix + Date.now().toString(16);
}

/** Formula variable that stands for a segment's result. */
export function segmentVariable(seg: TestSegment): string {
  return seg.id ? `#seg_${seg.id}` : '';
}

/** Formula as a person reads it: `#seg_ab12 * 0.95` becomes `20 min all-out × 0.95`. */
export function readableFormula(expression: string, segments: TestSegment[]): string {
  const named = segments
    .filter((seg) => seg.id && seg.label)
    .sort((a, b) => b.id.length - a.id.length)
    .reduce((text, seg) => text.replaceAll(segmentVariable(seg), seg.label), expression);
  return named.replaceAll(' * ', ' × ').replaceAll(' / ', ' ÷ ');
}
