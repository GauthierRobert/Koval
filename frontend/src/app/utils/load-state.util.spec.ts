import { Subject, throwError, of } from 'rxjs';
import { describe, expect, it } from 'vitest';
import { loadState } from './load-state.util';

describe('loadState', () => {
  it('goes from loading to the answer, empty or not', () => {
    const seen: unknown[] = [];
    loadState(() => of([])).subscribe((s) => seen.push(s));
    expect(seen).toEqual([
      { status: 'loading', data: null },
      { status: 'ready', data: [] },
    ]);
  });

  it('says a load failed, and loads again when asked', () => {
    const retry$ = new Subject<void>();
    let down = true;
    const seen: string[] = [];
    loadState(() => (down ? throwError(() => new Error('down')) : of(1)), retry$).subscribe((s) =>
      seen.push(s.status),
    );
    down = false;
    retry$.next();
    expect(seen).toEqual(['loading', 'failed', 'loading', 'ready']);
  });

  it('drops the answer of a load that was started again', () => {
    const retry$ = new Subject<void>();
    const answers = [new Subject<string>(), new Subject<string>()];
    let calls = 0;
    const seen: unknown[] = [];
    loadState(() => answers[calls++], retry$).subscribe((s) => seen.push(s.data));
    retry$.next();
    answers[0].next('old');
    answers[1].next('new');
    expect(seen).toEqual([null, null, 'new']);
  });
});
