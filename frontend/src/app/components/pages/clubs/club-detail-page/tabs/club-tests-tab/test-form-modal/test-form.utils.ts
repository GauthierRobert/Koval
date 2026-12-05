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
