import { TestBed } from '@angular/core/testing';
import { firstValueFrom, of, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { NotationService } from '../../../services/notation.service';
import { BuilderStateService } from './builder-state.service';
import { BuilderTextService } from './builder-text.service';

describe('BuilderTextService', () => {
  const parse = vi.fn();
  let state: BuilderStateService;
  let text: BuilderTextService;

  beforeEach(() => {
    vi.useFakeTimers();
    parse.mockReset();
    TestBed.configureTestingModule({
      providers: [
        BuilderStateService,
        BuilderTextService,
        { provide: NotationService, useValue: { parse } },
      ],
    });
    state = TestBed.inject(BuilderStateService);
    text = TestBed.inject(BuilderTextService);
  });

  afterEach(() => vi.useRealTimers());

  const status = async () => (await firstValueFrom(text.text$)).status;

  it('puts a text that was read into the blocks', async () => {
    parse.mockReturnValue(
      of({ blocks: [{ type: 'STEADY', durationSeconds: 600, intensityTarget: 70 }] }),
    );
    text.type('10min 70%');
    expect(text.unread).toBe('10min 70%');
    vi.advanceTimersByTime(300);
    expect(await status()).toEqual({ kind: 'synced' });
    expect(text.unread).toBeNull();
    expect(state.blocks).toHaveLength(1);
  });

  it('keeps a text with a mistake, and the blocks as they were', async () => {
    parse.mockReturnValue(of({ blocks: [], error: { message: 'Missing )', position: 5 } }));
    text.type('3x(10min');
    vi.advanceTimersByTime(300);
    expect(await status()).toEqual({ kind: 'mistake', message: 'Missing )' });
    text.settle();
    expect(text.unread).toBe('3x(10min');
  });

  it('reads the same text again once the server is back', async () => {
    parse.mockReturnValueOnce(throwError(() => ({ status: 0 })));
    text.type('10min 70%');
    vi.advanceTimersByTime(300);
    expect(await status()).toEqual({ kind: 'offline' });

    parse.mockReturnValue(of({ blocks: [] }));
    text.retry();
    vi.advanceTimersByTime(300);
    expect(await status()).toEqual({ kind: 'synced' });
  });
});
