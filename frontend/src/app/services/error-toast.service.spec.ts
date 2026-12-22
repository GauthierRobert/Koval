import { TestBed } from '@angular/core/testing';
import { firstValueFrom } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ErrorToastService } from './error-toast.service';

describe('ErrorToastService', () => {
  let service: ErrorToastService;
  const toasts = () => firstValueFrom(service.toasts$);

  beforeEach(() => {
    vi.useFakeTimers();
    TestBed.configureTestingModule({});
    service = TestBed.inject(ErrorToastService);
  });

  afterEach(() => vi.useRealTimers());

  it('shows a toast with default error severity and unique ids', async () => {
    service.show('one');
    service.show('two', 'warning');

    const list = await toasts();
    expect(list.map((t) => [t.message, t.severity])).toEqual([
      ['one', 'error'],
      ['two', 'warning'],
    ]);
    expect(list[0].id).not.toBe(list[1].id);
  });

  it('keeps only the three most recent toasts', async () => {
    ['a', 'b', 'c', 'd'].forEach((m) => service.show(m));
    expect((await toasts()).map((t) => t.message)).toEqual(['b', 'c', 'd']);
  });

  it('replaces a message already on screen instead of stacking it', async () => {
    ['same', 'other', 'same'].forEach((m) => service.show(m));
    expect((await toasts()).map((t) => t.message)).toEqual(['other', 'same']);
  });

  it('auto-dismisses after the requested duration', async () => {
    service.show('short', 'info', 1000);
    service.show('default');

    vi.advanceTimersByTime(1000);
    expect((await toasts()).map((t) => t.message)).toEqual(['default']);

    vi.advanceTimersByTime(4000);
    expect(await toasts()).toEqual([]);
  });

  it('dismisses a toast by id', async () => {
    service.show('x');
    const [toast] = await toasts();
    service.dismiss(toast.id);
    expect(await toasts()).toEqual([]);
  });

  it('runs an action toast callback once and then dismisses it', async () => {
    const onClick = vi.fn();
    service.showWithAction('Linked', { label: 'Undo', onClick });
    const [toast] = await toasts();
    expect(toast.severity).toBe('success');

    service.runAction(toast.id);

    expect(onClick).toHaveBeenCalledTimes(1);
    expect(await toasts()).toEqual([]);
  });

  it('takes back the last thing that can be undone', async () => {
    const undo = vi.fn();
    const show = vi.fn();
    service.showWithAction('Moved', { label: 'Undo', onClick: undo, undo: true });
    service.showWithAction('Copied', { label: 'Show', onClick: show });

    expect(service.undoLast()).toBe(true);
    expect(service.undoLast()).toBe(false);

    expect(undo).toHaveBeenCalledTimes(1);
    expect(show).not.toHaveBeenCalled();
    expect((await toasts()).map((t) => t.message)).toEqual(['Copied']);
  });

  it('dismisses a toast without an action when runAction is called', async () => {
    service.show('plain');
    const [toast] = await toasts();
    expect(() => service.runAction(toast.id)).not.toThrow();
    expect(await toasts()).toEqual([]);
  });

  it('stays while someone is on it, then leaves', async () => {
    service.show('read me', 'info', 1000);
    service.hold(true);
    vi.advanceTimersByTime(60_000);
    expect(await toasts()).toHaveLength(1);
    service.hold(false);
    expect(await toasts()).toHaveLength(0);
  });
});
